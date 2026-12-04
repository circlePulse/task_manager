// Sends push notifications for reminders that are due. Called every minute by pg_cron
// (migration 0004_push.sql). Deploy with:  supabase functions deploy notify --no-verify-jwt
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET (see docs/NOTIFICATIONS.md).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { DEFAULT_NOTIFY, dueReminders, type ReminderData } from '../_shared/reminders.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

interface Sub { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string }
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

async function userData(userId: string): Promise<ReminderData> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('records').select('kind,id,data')
      .eq('user_id', userId).in('kind', ['tasks', 'blocks', 'focus', 'overrides', 'timer', 'settings'])
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  const of = (kind: string) => rows.filter((r) => r.kind === kind).map((r) => strip(r.data, r.id));
  const one = (kind: string) => of(kind).find((r) => r.id === 'singleton') as Record<string, any> | undefined;
  const settings = one('settings') ?? {};
  return {
    tasks: of('tasks') as ReminderData['tasks'],
    blocks: of('blocks') as ReminderData['blocks'],
    focus: one('focus')?.ranges,
    overrides: of('overrides') as ReminderData['overrides'],
    timer: one('timer') as ReminderData['timer'],
    pomodoro: { work: 25, short: 5, long: 15, ...settings.pomodoro },
    notify: { ...DEFAULT_NOTIFY, ...settings.notify },
  };
}

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('forbidden', { status: 403 });
  const at = new Date();
  const { data: subs, error } = await db.from('push_subscriptions').select('endpoint,user_id,p256dh,auth,tz');
  if (error) return new Response(error.message, { status: 500 });
  const byUser = new Map<string, Sub[]>();
  for (const s of subs as Sub[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  let sent = 0;
  for (const [userId, list] of byUser) {
    try {
      const data = await userData(userId);
      // Devices in different zones (say, a trip) each get the reminders for their own clock.
      for (const tz of new Set(list.map((s) => s.tz))) {
        const { date, minutes } = localNow(tz, at);
        const due = dueReminders(data, date, minutes, at.getTime(), 1);
        if (!due.length) continue;
        const { data: fresh } = await db.from('notify_sent')
          .upsert(due.map((r) => ({ user_id: userId, key: r.key })), { onConflict: 'user_id,key', ignoreDuplicates: true })
          .select('key');
        const keys = new Set((fresh ?? []).map((r: { key: string }) => r.key));
        for (const r of due.filter((r) => keys.has(r.key))) {
          for (const s of list.filter((s) => s.tz === tz)) {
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
      }
    } catch (e) {
      console.error('user failed', userId, (e as Error).message);
    }
  }
  return Response.json({ users: byUser.size, sent });
});
