/**
 * Adaptateur Supabase pour le Profil coach.
 */
import { supabase } from './supabase-client.js';

/**
 * @param {string} userId
 * @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout
 */
export function createSupabaseProfileRemote(userId, withTimeout) {
  return {
    /**
     * @param {import('./coach-profile.js').CoachProfile} row
     */
    async upsert(row) {
      const { error } = await withTimeout(
        supabase.from('coach_profiles').upsert(
          {
            id: row.id,
            user_id: userId,
            substance: row.substance,
            mode: row.mode,
            conso_habituelle_jour: row.consoHabituelleJour,
            prix_unitaire: row.prixUnitaire,
            pourquoi: row.pourquoi,
            timezone: row.timezone,
            debut_abstinence: row.debutAbstinence ?? null,
            pending: row.pending ?? null,
            pending_since: row.pendingSince ?? null,
            pending_scheduled_for: row.pendingScheduledFor ?? null,
            objectif_plafond_semaine: row.objectifPlafondSemaine ?? null,
            pending_objectif_plafond: row.pendingObjectifPlafond ?? null,
            pending_objectif_since: row.pendingObjectifSince ?? null,
            pending_objectif_scheduled_for: row.pendingObjectifScheduledFor ?? null,
            updated_at: row.updatedAt,
          },
          { onConflict: 'user_id' },
        ),
        8000,
      );
      if (error) throw error;
    },
    /** @param {string} id */
    async remove(id) {
      const { error } = await withTimeout(
        supabase.from('coach_profiles').delete().eq('id', id).eq('user_id', userId),
        8000,
      );
      if (error) throw error;
    },
    async list() {
      const { data, error } = await withTimeout(
        supabase
          .from('coach_profiles')
          .select(
            'id, substance, mode, conso_habituelle_jour, prix_unitaire, pourquoi, timezone, debut_abstinence, pending, pending_since, pending_scheduled_for, objectif_plafond_semaine, pending_objectif_plafond, pending_objectif_since, pending_objectif_scheduled_for, updated_at',
          )
          .eq('user_id', userId),
        8000,
      );
      if (error) throw error;
      return (data || []).map((r) => {
        /** @type {import('./coach-profile.js').CoachProfile} */
        const row = {
          id: r.id,
          substance: r.substance === 'verre' ? 'verre' : 'cigarette',
          mode: r.mode === 'arret' ? 'arret' : 'reduction',
          consoHabituelleJour: Number(r.conso_habituelle_jour),
          prixUnitaire: Number(r.prix_unitaire),
          pourquoi: String(r.pourquoi || ''),
          timezone: String(r.timezone || 'UTC'),
          updatedAt: Number(r.updated_at),
        };
        if (r.debut_abstinence != null) row.debutAbstinence = Number(r.debut_abstinence);
        if (r.pending && typeof r.pending === 'object') {
          row.pending = /** @type {import('./coach-profile.js').CoachPendingSettings} */ (
            r.pending
          );
        }
        if (r.pending_since != null) row.pendingSince = Number(r.pending_since);
        if (r.pending_scheduled_for) {
          row.pendingScheduledFor = String(r.pending_scheduled_for);
        }
        if (r.objectif_plafond_semaine != null) {
          row.objectifPlafondSemaine = Number(r.objectif_plafond_semaine);
        }
        if (r.pending_objectif_plafond != null) {
          row.pendingObjectifPlafond = Number(r.pending_objectif_plafond);
        }
        if (r.pending_objectif_since != null) {
          row.pendingObjectifSince = Number(r.pending_objectif_since);
        }
        if (r.pending_objectif_scheduled_for) {
          row.pendingObjectifScheduledFor = String(r.pending_objectif_scheduled_for);
        }
        return row;
      });
    },
  };
}
