// Notifications: reminders while the app is open (checked here), and push subscriptions so the
// Supabase "notify" function can send the same reminders when it's closed.
import { dueReminders, withDefaults, type DevicePrefs, type Meeting, type Reminder, type ReminderData } from '../lib/reminders';
import { addDays, ymd } from '../lib/dates';
import { expandEvents } from '../lib/recur';
import { isRepeating } from '../lib/repeat';
import { nextOpenDay } from '../lib/occur';
import { getFocus, getSettings, getTimer, now, store } from './app';
import { currentUserId } from './auth';
import { supabase } from './supabase';

export const VAPID_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
const PUSH_FLAG = 'planner:push';
const SENT_KEY = 'planner:notified';
const PREFS_KEY = 'planner:notify-device';

// ---------- this device's choices (kept here, not synced) ----------

let prefsCache: DevicePrefs | undefined;
const prefsSubs = new Set<() => void>();
/** This device's notification choices. A device that never chose starts from the old synced ones. */
export function devicePrefs(): DevicePrefs {
  if (prefsCache) return prefsCache;
  let saved: Partial<DevicePrefs> | null = null;
  try { saved = JSON.parse(readFlag(PREFS_KEY) ?? 'null'); } catch { /* a bad copy: start again */ }
  prefsCache = withDefaults(saved, getSettings().notify);
  return prefsCache;
}
export function saveDevicePrefs(patch: Partial<DevicePrefs>) {
  prefsCache = withDefaults({ ...devicePrefs(), ...patch });
  writeFlag(PREFS_KEY, JSON.stringify(prefsCache));
  for (const f of prefsSubs) f();
  // The server sends this device's push reminders by these choices.
  if (pushOnHere()) void refreshPush();
}
export const onDevicePrefs = (f: () => void) => { prefsSubs.add(f); return () => { prefsSubs.delete(f); }; };
export const notificationsSupported = () => typeof Notification !== 'undefined';

/** The Mac app (Planner Native): macOS's own notifications, asked for and checked through it. */
interface MacNotifyBridge { notify?: (t: string, b: string, id?: string, silent?: boolean) => void; notifyPermission?: () => Promise<string>; requestNotify?: () => Promise<string>; openNotifySettings?: () => void }
const macApp = (): MacNotifyBridge | undefined => (typeof window === 'undefined' ? undefined : (window as Window & { plannerApp?: MacNotifyBridge }).plannerApp);
export const isMacApp = () => !!macApp()?.notifyPermission;
let macPerm: NotificationPermission | undefined;
const asPerm = (s: string): NotificationPermission => (s === 'granted' || s === 'denied' ? s : 'default');

/** Notification permission here: the Mac app's from macOS (see refreshPermission), else the browser's. */
export const permission = (): NotificationPermission | 'unsupported' =>
  isMacApp() ? macPerm ?? 'default' : notificationsSupported() ? Notification.permission : 'unsupported';
/** Ask the Mac app what macOS allows now (it can change in System Settings). */
export async function refreshPermission(): Promise<NotificationPermission | 'unsupported'> {
  const m = macApp();
  if (m?.notifyPermission) macPerm = asPerm(await m.notifyPermission());
  return permission();
}
/** Ask for permission: macOS in the Mac app (which then lists Planner in its settings), else the browser. */
export async function requestPermission(): Promise<NotificationPermission | 'unsupported'> {
  const m = macApp();
  if (m?.requestNotify) { macPerm = asPerm(await m.requestNotify()); return macPerm; }
  return notificationsSupported() ? Notification.requestPermission() : 'unsupported';
}
export const openSystemNotificationSettings = () => macApp()?.openNotifySettings?.();
if (typeof window !== 'undefined') void refreshPermission();
export const pushSupported = () => !!VAPID_KEY && !!supabase && 'serviceWorker' in navigator && 'PushManager' in window;

function readFlag(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function writeFlag(key: string, v: string | null) { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch { /* private mode */ } }
/** This device gets push notifications, so the server sends the reminders instead of the app. */
export const pushOnHere = () => readFlag(PUSH_FLAG) === '1';

/** Every meeting of every event today and tomorrow (for reminders a day ahead too). */
export function meetingsAround(date: string): Meeting[] {
  return expandEvents(store.all('events'), date, addDays(date, 1)).map((o) => ({
    id: o.event.id, title: o.event.title, start: o.start, end: o.end, location: o.event.location,
    kind: o.event.kind, spaceId: o.event.spaceId, remind: o.event.remind,
  }));
}

export function reminderData(date = ymd(now())): ReminderData {
  const s = getSettings();
  return {
    // A repeating task's doDate is its series' start: the reminder rules see its next day instead.
    tasks: store.all('tasks').map((t) => (isRepeating(t) ? { ...t, doDate: nextOpenDay(t, date, date) } : t)),
    blocks: store.all('blocks'),
    meetings: meetingsAround(date),
    focus: getFocus(),
    overrides: store.all('overrides'),
    timer: getTimer(),
    pomodoro: s.pomodoro,
    prefs: devicePrefs(),
  };
}

export async function show(r: Reminder) {
  // The Mac app: macOS shows it (a service worker can't there).
  const mac = macApp();
  // (A phase ending has its own sound there already, unless that's turned off.)
  if (mac?.notify) { mac.notify(r.title, r.body, r.taskId, r.kind === 'timer' && getSettings().pomodoro.sound); return; }
  if (permission() !== 'granted') return;
  const opts: NotificationOptions = { body: r.body, tag: r.key, icon: '/icon-192.png', data: { url: r.url ?? '/' } };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) return reg.showNotification(r.title, opts);
  const n = new Notification(r.title, opts);
  n.onclick = () => { window.focus(); if (r.url) openUrl(r.url); n.close(); };
}

/** Open what a notification points at (a task, for now). */
export function openUrl(url: string, open: (taskId: string) => void = openHandler) {
  const id = new URL(url, location.origin).searchParams.get('task');
  if (id && store.get('tasks', id)) open(id);
}
let openHandler: (taskId: string) => void = () => {};
export const onOpenTask = (f: (taskId: string) => void) => {
  openHandler = f;
  (window as Window & { plannerApp?: { onOpenTask?: (fn: (id: string) => void) => void } }).plannerApp?.onOpenTask?.(f);
};

function sentKeys(): Record<string, number> {
  try { return JSON.parse(readFlag(SENT_KEY) ?? '{}'); } catch { return {}; }
}

let last: { date: string; minutes: number } | undefined;
/** Fire reminders due since the last check. Called every 20 seconds while the app is open. */
export function checkReminders() {
  const at = now();
  const date = ymd(at);
  const minutes = at.getHours() * 60 + at.getMinutes();
  // Cover the minutes since the last check (a throttled background tab), but never more than 10.
  const from = last && last.date === date && last.minutes <= minutes && minutes - last.minutes <= 10 ? last.minutes : minutes;
  last = { date, minutes: minutes + 1 };
  if (permission() !== 'granted' || pushOnHere()) return;
  const data = reminderData(date);
  data.prefs = { ...data.prefs, timer: false }; // the timer announces its own phase changes while the app is open
  const due = dueReminders(data, date, from, at.getTime(), minutes + 1 - from);
  if (!due.length) return;
  const sent = sentKeys();
  const cutoff = Date.now() - 2 * 86400000;
  for (const k of Object.keys(sent)) if (sent[k] < cutoff) delete sent[k];
  for (const r of due) {
    if (sent[r.key]) continue;
    sent[r.key] = Date.now();
    void show(r);
  }
  writeFlag(SENT_KEY, JSON.stringify(sent));
}

// ---------- push ----------

function keyBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function saveSubscription(sub: PushSubscription) {
  const j = sub.toJSON();
  const { error } = await supabase!.from('push_subscriptions').upsert({
    endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone, user_agent: navigator.userAgent.slice(0, 200), prefs: devicePrefs(),
  }, { onConflict: 'endpoint' });
  if (error) throw new Error(error.message);
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('Push notifications aren’t set up for this app yet.');
  if (!currentUserId()) throw new Error('Sign in first: reminders are sent from your account.');
  if (permission() !== 'granted' && (await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in your browser or system settings.');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY!) }));
  await saveSubscription(sub);
  writeFlag(PUSH_FLAG, '1');
}

export async function disablePush() {
  writeFlag(PUSH_FLAG, null);
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

/** On launch: keep the server's copy current (time zone after travel), or notice a lost subscription. */
export async function refreshPush() {
  if (!pushOnHere() || !pushSupported() || !currentUserId()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub || permission() !== 'granted') { writeFlag(PUSH_FLAG, null); return; }
  await saveSubscription(sub).catch(() => {});
}
