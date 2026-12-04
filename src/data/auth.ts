// Sign-in (magic link or Google) and attaching the sync remote to the store.
import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseRemote } from './supabase';
import { store } from './app';
import { uploadLocalAttachments } from './files';

let session: Session | null = null;
let ready = !supabase;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const useSession = () =>
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => session);
export const useAuthReady = () =>
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => ready);
export const currentUserId = () => session?.user.id;

async function onSession(s: Session | null) {
  const prevUser = await store.getMeta<string>('userId');
  session = s;
  if (s && supabase) {
    // Another account on this device: start clean rather than mixing data.
    if (prevUser && prevUser !== s.user.id) await store.wipe();
    await store.setMeta('userId', s.user.id);
    store.attach(supabaseRemote(supabase, s.user.id));
    void uploadLocalAttachments(s.user.id);
  } else {
    store.detach();
  }
  ready = true;
  emit();
}

export async function initAuth() {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  await onSession(data.session);
  supabase.auth.onAuthStateChange((event, s) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && s?.user.id !== session?.user.id)) void onSession(s);
    else session = s;
  });
  window.addEventListener('online', () => void store.sync());
  window.addEventListener('offline', () => void store.sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void store.sync(); });
}

export async function sendMagicLink(email: string) {
  if (!supabase) throw new Error('Sync is not set up');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } });
  if (error) throw error;
}

/**
 * Sign in with the 6-digit code from the same email. On iPhone a home-screen app doesn't share
 * its login with Safari, so tapping the link would sign Safari in, not the app; the code works anywhere.
 */
export async function verifyCode(email: string, code: string) {
  if (!supabase) throw new Error('Sync is not set up');
  const { error } = await supabase.auth.verifyOtp({ email, token: code.replace(/\D/g, ''), type: 'email' });
  if (error) throw new Error(/expired|invalid/i.test(error.message) ? "That code didn't work or has expired. Check it, or send a new one." : error.message);
}

/** Email and password: the account is created once in the Supabase dashboard, so no emails are needed. */
export async function signInWithPassword(email: string, password: string) {
  if (!supabase) throw new Error('Sync is not set up');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'That email and password don\'t match an account.' : error.message);
}

/** Google sign-in needs a Google OAuth client set up in Supabase, so it is off unless enabled. */
export const googleEnabled = import.meta.env.VITE_GOOGLE_SIGNIN === '1';

export async function signInWithGoogle() {
  if (!supabase) throw new Error('Sync is not set up');
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
  if (error) throw error;
}

export async function signOut(wipeLocal: boolean) {
  await supabase?.auth.signOut();
  if (wipeLocal) {
    await store.wipe();
    await store.setMeta('userId', undefined);
  }
}

/** "Use on this device only" — remembered so the sign-in screen doesn't come back. */
export const LOCAL_ONLY_KEY = 'local-only';

/** Change the signed-in user's password. */
export async function changePassword(password: string) {
  if (!supabase) throw new Error('Sync is not set up');
  if (password.length < 8) throw new Error('Use at least 8 characters.');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}
