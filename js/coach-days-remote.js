import { supabase } from './supabase-client.js';

/**
 * @param {string} userId
 * @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout
 */
export function createSupabaseCheckinRemote(userId, withTimeout) {
  return {
    /** @param {import('./coach-days.js').CoachCheckin} row */
    async upsert(row) {
      const { error } = await withTimeout(
        supabase.from('coach_checkins').upsert(
          {
            id: row.id,
            user_id: userId,
            substance: row.substance,
            local_date: row.localDate,
            level: row.level,
            note: row.note ?? null,
            updated_at: row.updatedAt,
          },
          { onConflict: 'user_id,substance,local_date' },
        ),
        8000,
      );
      if (error) throw error;
    },
    async remove(id) {
      const { error } = await withTimeout(
        supabase.from('coach_checkins').delete().eq('id', id).eq('user_id', userId),
        8000,
      );
      if (error) throw error;
    },
    async list() {
      const { data, error } = await withTimeout(
        supabase
          .from('coach_checkins')
          .select('id, substance, local_date, level, note, updated_at')
          .eq('user_id', userId),
        8000,
      );
      if (error) throw error;
      return (data || []).map((r) => ({
        id: r.id,
        substance: r.substance === 'verre' ? 'verre' : 'cigarette',
        localDate: r.local_date,
        level: r.level,
        ...(r.note ? { note: r.note } : {}),
        updatedAt: Number(r.updated_at),
      }));
    },
  };
}

/**
 * @param {string} userId
 * @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout
 */
export function createSupabaseZeroRemote(userId, withTimeout) {
  return {
    /** @param {import('./coach-days.js').CoachZeroDay} row */
    async upsert(row) {
      const { error } = await withTimeout(
        supabase.from('coach_zero_days').upsert(
          {
            id: row.id,
            user_id: userId,
            substance: row.substance,
            local_date: row.localDate,
            updated_at: row.updatedAt,
          },
          { onConflict: 'user_id,substance,local_date' },
        ),
        8000,
      );
      if (error) throw error;
    },
    async remove(id) {
      const { error } = await withTimeout(
        supabase.from('coach_zero_days').delete().eq('id', id).eq('user_id', userId),
        8000,
      );
      if (error) throw error;
    },
    async list() {
      const { data, error } = await withTimeout(
        supabase
          .from('coach_zero_days')
          .select('id, substance, local_date, updated_at')
          .eq('user_id', userId),
        8000,
      );
      if (error) throw error;
      return (data || []).map((r) => ({
        id: r.id,
        substance: r.substance === 'verre' ? 'verre' : 'cigarette',
        localDate: r.local_date,
        updatedAt: Number(r.updated_at),
      }));
    },
  };
}
