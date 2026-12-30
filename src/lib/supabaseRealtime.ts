import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { REALTIME_TABLES, type SupabaseTableName } from './supabaseSchema';

export type RealtimePayload = RealtimePostgresChangesPayload<Record<string, unknown>>;

export interface RealtimeHandlers {
  onChange?: (table: SupabaseTableName, payload: RealtimePayload) => void;
  onStatus?: (status: string, table?: SupabaseTableName) => void;
}

/**
 * Subscribes to Supabase Realtime postgres_changes on chat, appointments, and notifications.
 * Only subscribes when the Supabase client is configured. Always returns a cleanup function.
 */
export function subscribeToSalonRealtime(handlers: RealtimeHandlers): () => void {
  if (!supabase) {
    handlers.onStatus?.('DISCONNECTED');
    return () => undefined;
  }

  const channels: RealtimeChannel[] = REALTIME_TABLES.map((table) => {
    const channel = supabase!
      .channel(`salon:${table}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => handlers.onChange?.(table, payload as RealtimePayload)
      )
      .subscribe((status) => {
        handlers.onStatus?.(status, table);
      });
    return channel;
  });

  return () => {
    channels.forEach((ch) => {
      void supabase?.removeChannel(ch);
    });
  };
}
