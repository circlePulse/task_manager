// Called every minute by pg_cron (migration 0004_push.sql). Two jobs:
//  1. Browsers: sends Web Push reminders that are due, by each browser's own choices (its
//     push_subscriptions row's prefs), with the same rules as the app (_shared/reminders.ts).
//  2. iPhones: they schedule their own reminders, so they only need a nudge. When an account's
//     records change, each of its phones gets a silent push (APNs) and syncs and schedules again.
// Deploy with:  supabase functions deploy notify --no-verify-jwt
// Secrets (docs/NOTIFICATIONS.md): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET,
// and for iPhones APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY (the .p8 file's text).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import rrule from 'npm:rrule@2.8.1';
// rrule is CommonJS: under Deno its classes come on the default export.
const { RRule } = rrule as unknown as typeof import('npm:rrule@2.8.1');
import { dueReminders, withDefaults, type Meeting, type ReminderData } from '../_shared/reminders.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
if (env('VAPID_PUBLIC_KEY')) webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

interface Sub { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string; prefs: Record<string, unknown> | null }
interface Device { token: string; user_id: string; env: string; bundle_id: string; nudged_seq: number; nudged_at: string | null }
interface Row { kind: string; id: string; data: Record<string, unknown> }

/** Local date (YYYY-MM-DD) and minutes since midnight in a time zone. */
function localNow(tz: string, at: Date) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  } catch {
    return localNow('UTC', at);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: +get('hour') * 60 + +get('minute') };
}

const strip = (d: Record<string, unknown>, id: string) => {
  const out: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(d)) if (v !== null) out[k] = v;
  return out;
};

// ---------- events: meetings on a date and the next (as the app's src/lib/recur.ts) ----------

const pad = (n: number) => String(n).padStart(2, '0');
const floating = (s: string) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13) || 0, +s.slice(14, 16) || 0));
const fromFloating = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
type Ev = { id: string; title: string; start: string; end: string; location?: string; kind: Meeting['kind']; spaceId?: string; remind?: string; rrule?: string; exdates?: string[]; within?: { from: string; to: string }[] };

function meetings(events: Ev[], date: string): Meeting[] {
  const from = floating(date), to = new Date(from.getTime() + 2 * 86400000);
  const out: Meeting[] = [];
  for (const e of events) {
    if (!e.start || !e.end) continue;
    const len = floating(e.end).getTime() - floating(e.start).getTime();
    const push = (start: Date) => {
      const s = fromFloating(start), d = s.slice(0, 10);
      if (e.exdates?.includes(d)) return;
      if (e.within && !e.within.some((r) => d >= r.from && d <= r.to)) return;
      out.push({ id: e.id, title: e.title, start: s, end: fromFloating(new Date(start.getTime() + len)), location: e.location, kind: e.kind, spaceId: e.spaceId, remind: e.remind });
    };
    try {
      if (!e.rrule) { const s = floating(e.start); if (s >= from && s < to) push(s); continue; }
      const rule = new RRule({ ...RRule.parseString(e.rrule.replace(/^RRULE:/, '')), dtstart: floating(e.start) });
      for (const d of rule.between(from, to, true)) if (d < to) push(d);
    } catch { /* a malformed rule: skip it */ }
  }
  return out;
}

async function userData(userId: string) {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('records').select('kind,id,data')
      .eq('user_id', userId).in('kind', ['tasks', 'blocks', 'events', 'focus', 'overrides', 'timer', 'settings'])
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  const of = (kind: string) => rows.filter((r) => r.kind === kind && !r.data.deletedAt).map((r) => strip(r.data, r.id));
  const one = (kind: string) => of(kind).find((r) => r.id === 'singleton') as Record<string, any> | undefined;
  const settings = one('settings') ?? {};
  return {
    data: {
      tasks: of('tasks') as ReminderData['tasks'],
      blocks: of('blocks') as ReminderData['blocks'],
      focus: one('focus')?.ranges,
      overrides: of('overrides') as ReminderData['overrides'],
      timer: one('timer') as ReminderData['timer'],
      pomodoro: { work: 25, short: 5, long: 15, ...settings.pomodoro },
    },
    events: of('events') as unknown as Ev[],
    legacy: settings.notify,
  };
}

// ---------- APNs (token auth: an ES256 JWT made from the .p8 key) ----------

let apnsJwt: { token: string; at: number } | undefined;
async function apnsToken(): Promise<string | undefined> {
  if (!env('APNS_KEY') || !env('APNS_KEY_ID') || !env('APNS_TEAM_ID')) return undefined;
  if (apnsJwt && Date.now() - apnsJwt.at < 45 * 60000) return apnsJwt.token;
  const pem = env('APNS_KEY').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const enc = new TextEncoder();
  const head = b64(enc.encode(JSON.stringify({ alg: 'ES256', kid: env('APNS_KEY_ID') })));
  const body = b64(enc.encode(JSON.stringify({ iss: env('APNS_TEAM_ID'), iat: Math.floor(Date.now() / 1000) })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  apnsJwt = { token: `${head}.${body}.${b64(sig)}`, at: Date.now() };
  return apnsJwt.token;
}

/** A silent push: the app wakes in the background, syncs, and schedules its reminders again. */
async function nudge(d: Device, jwt: string): Promise<'ok' | 'gone' | 'failed'> {
  const host = d.env === 'development' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  const res = await fetch(`https://${host}/3/device/${d.token}`, {
    method: 'POST',
    headers: { authorization: `bearer ${jwt}`, 'apns-topic': d.bundle_id, 'apns-push-type': 'background', 'apns-priority': '5', 'apns-expiration': '0' },
    body: JSON.stringify({ aps: { 'content-available': 1 } }),
  });
  if (res.ok) return 'ok';
  const why = await res.text();
  if (res.status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(why)) return 'gone';
  console.error('apns', res.status, why);
  return 'failed';
}

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('forbidden', { status: 403 });
  const at = new Date();
  const [{ data: subs, error }, { data: devices, error: dErr }] = await Promise.all([
    db.from('push_subscriptions').select('endpoint,user_id,p256dh,auth,tz,prefs'),
    db.from('push_devices').select('token,user_id,env,bundle_id,nudged_seq,nudged_at'),
  ]);
  if (error) return new Response(error.message, { status: 500 });

  // 1. Browsers
  let sent = 0;
  const byUser = new Map<string, Sub[]>();
  for (const s of (subs ?? []) as Sub[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  if (env('VAPID_PUBLIC_KEY')) {
    for (const [userId, list] of byUser) {
      try {
        const u = await userData(userId);
        for (const s of list) {
          const { date, minutes } = localNow(s.tz, at);
          const data: ReminderData = { ...u.data, meetings: meetings(u.events, date), prefs: withDefaults(s.prefs as never, u.legacy) };
          const due = dueReminders(data, date, minutes, at.getTime(), 1);
          if (!due.length) continue;
          // Once per browser: its own choices decide what it gets.
          const tag = s.endpoint.slice(-24);
          const { data: fresh } = await db.from('notify_sent')
            .upsert(due.map((r) => ({ user_id: userId, key: `${tag}|${r.key}` })), { onConflict: 'user_id,key', ignoreDuplicates: true })
            .select('key');
          const keys = new Set((fresh ?? []).map((r: { key: string }) => r.key));
          for (const r of due.filter((r) => keys.has(`${tag}|${r.key}`))) {
            try {
              await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(r), { TTL: 600, urgency: 'high' });
              sent++;
            } catch (e) {
              const code = (e as { statusCode?: number }).statusCode;
              // The browser dropped this subscription (app removed, permission revoked).
              if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
              else console.error('push failed', code, (e as Error).message);
            }
          }
        }
      } catch (e) {
        console.error('user failed', userId, (e as Error).message);
      }
    }
  }

  // 2. iPhones: a nudge when the account's records changed (at most every 2 minutes per phone).
  let nudged = 0;
  const jwt = dErr ? undefined : await apnsToken();
  if (jwt) {
    for (const d of (devices ?? []) as Device[]) {
      if (d.nudged_at && at.getTime() - Date.parse(d.nudged_at) < 2 * 60000) continue;
      const { data: last } = await db.from('records').select('seq').eq('user_id', d.user_id).order('seq', { ascending: false }).limit(1);
      const seq = Number(last?.[0]?.seq ?? 0);
      if (seq <= d.nudged_seq) continue;
      const r = await nudge(d, jwt);
      if (r === 'gone') await db.from('push_devices').delete().eq('token', d.token);
      else if (r === 'ok') { nudged++; await db.from('push_devices').update({ nudged_seq: seq, nudged_at: at.toISOString() }).eq('token', d.token); }
    }
  }
  return Response.json({ browsers: byUser.size, sent, phones: devices?.length ?? 0, nudged });
});
