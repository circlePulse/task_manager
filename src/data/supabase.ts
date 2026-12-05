// Supabase backend: auth (magic link / Google), the records table, realtime and storage.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Remote } from './store';
import { setServerSkew, type WireRecord } from './merge';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;
export const cloudConfigured = !!supabase;

export const BUCKET = 'attachments';

interface Row {
  kind: WireRecord['kind'];
  id: string;
  data: WireRecord['data'];
  clock: WireRecord['clock'];
  seq: number;
}
const toWire = (r: Row): WireRecord => ({ kind: r.kind, id: r.id, data: r.data, clock: r.clock, seq: Number(r.seq) });

export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  return {
    async push(items) {
      const t0 = Date.now();
      const { data, error } = await client.rpc('push_records', { items });
      if (error) throw new Error(error.message);
      const rows = data as (Row & { updated_at?: string })[];
      // The server stamps updated_at with its own clock: estimate this device's offset from it.
      const server = rows[0]?.updated_at ? Date.parse(rows[0].updated_at) : NaN;
      if (Number.isFinite(server)) setServerSkew(server - (t0 + Date.now()) / 2);
      return rows.map(toWire);
    },
    async pull(since) {
      const out: WireRecord[] = [];
      let from = since;
      for (;;) {
        const { data, error } = await client
          .from('records')
          .select('kind,id,data,clock,seq')
          .gt('seq', from)
          .order('seq', { ascending: true })
          .limit(1000);
        if (error) throw new Error(error.message);
        const rows = (data as Row[]).map(toWire);
        out.push(...rows);
        if (rows.length < 1000) return out;
        from = rows[rows.length - 1].seq!;
      }
    },
    subscribe(onRow, onReady) {
      const ch = client
        .channel(`records:${userId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${userId}` },
          (payload) => {
            const r = payload.new as Partial<Row> | undefined;
            // A live row can arrive without its data (Realtime leaves out large values): pull the
            // whole row instead of merging a part of it.
            if (r?.kind && r.data && r.clock) onRow(toWire(r as Row));
            else onReady();
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') onReady();
        });
      return () => void client.removeChannel(ch);
    },
  };
}
