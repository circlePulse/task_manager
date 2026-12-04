// Task-page attachments: cloud storage when signed in, IndexedDB on this device otherwise.
import { newId, store } from './app';
import { currentUserId } from './auth';
import { BUCKET, supabase } from './supabase';

export async function uploadAttachment(taskId: string, file: File): Promise<string> {
  const id = newId();
  const uid = currentUserId();
  let path: string;
  if (supabase && uid) {
    path = `${uid}/${id}/${file.name}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
    if (error) throw error;
  } else {
    path = `local/${id}`;
    await store.putBlob(path, file);
  }
  store.write('attachments', id, { taskId, name: file.name, size: file.size, mime: file.type, path });
  return id;
}

export async function openAttachment(id: string) {
  const a = store.get('attachments', id);
  if (!a) throw new Error('This file is no longer available.');
  if (a.path.startsWith('local/')) {
    const blob = await store.getBlob(a.path);
    if (!blob) throw new Error('This file was added on another device before sign-in, so it is only stored there.');
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  if (!supabase) throw new Error('Sign in to open cloud files.');
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(a.path, 300);
  if (error) throw error;
  window.open(data.signedUrl, '_blank');
}

export function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Files attached while signed out are kept on this device only. After sign-in, upload them so
 * they open on every device. Each is moved once; failures are retried at the next sign-in.
 */
export async function uploadLocalAttachments(uid: string) {
  if (!supabase) return 0;
  let moved = 0;
  for (const a of store.all('attachments')) {
    if (!a.path.startsWith('local/')) continue;
    const blob = await store.getBlob(a.path);
    if (!blob) continue; // added on another device: only that device has the file
    const path = `${uid}/${a.id}/${a.name}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: a.mime || undefined, upsert: true });
    if (error) continue;
    store.write('attachments', a.id, { path });
    moved++;
  }
  return moved;
}
