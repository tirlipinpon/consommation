import { supabase } from './supabase-client.js';

/**
 * @param {string} table
 * @param {string} userId
 * @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout
 * @param {(row: any) => object} toDb
 * @param {(row: any) => object} fromDb
 * @param {string} [select]
 */
function makeRemote(table, userId, withTimeout, toDb, fromDb, select = '*') {
  return {
    async upsert(row) {
      const { error } = await withTimeout(
        supabase.from(table).upsert(toDb(row)),
        8000,
      );
      if (error) throw error;
    },
    async remove(id) {
      const { error } = await withTimeout(
        supabase.from(table).delete().eq('id', id).eq('user_id', userId),
        8000,
      );
      if (error) throw error;
    },
    async list() {
      const { data, error } = await withTimeout(
        supabase.from(table).select(select).eq('user_id', userId),
        8000,
      );
      if (error) throw error;
      return (data || []).map(fromDb);
    },
  };
}

/** @param {string} userId @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout */
export function createSupabaseEnvieRemote(userId, withTimeout) {
  return makeRemote(
    'coach_envies',
    userId,
    withTimeout,
    (row) => ({
      id: row.id,
      user_id: userId,
      status: row.status,
      texte_valide: row.texteValide ?? null,
      opened_at: row.openedAt,
      updated_at: row.updatedAt,
    }),
    (r) => ({
      id: r.id,
      status: r.status,
      ...(r.texte_valide ? { texteValide: r.texte_valide } : {}),
      openedAt: Number(r.opened_at),
      updatedAt: Number(r.updated_at),
    }),
    'id, status, texte_valide, opened_at, updated_at',
  );
}

/** @param {string} userId @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout */
export function createSupabasePropRemote(userId, withTimeout) {
  return makeRemote(
    'coach_propositions',
    userId,
    withTimeout,
    (row) => ({
      id: row.id,
      user_id: userId,
      envie_id: row.envieId,
      catalogue_ids: row.catalogueIds,
      perso_ids: row.persoIds,
      updated_at: row.updatedAt,
      ...(row.source ? { source: row.source } : {}),
      ...(row.localDate ? { local_date: row.localDate } : {}),
      ...(row.substance ? { substance: row.substance } : {}),
    }),
    (r) => ({
      id: r.id,
      envieId: r.envie_id,
      catalogueIds: r.catalogue_ids || [],
      persoIds: r.perso_ids || [],
      updatedAt: Number(r.updated_at),
      ...(r.source ? { source: r.source } : {}),
      ...(r.local_date ? { localDate: r.local_date } : {}),
      ...(r.substance ? { substance: r.substance } : {}),
    }),
    'id, envie_id, catalogue_ids, perso_ids, updated_at, source, local_date, substance',
  );
}

/** @param {string} userId @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout */
export function createSupabasePlanRemote(userId, withTimeout) {
  return makeRemote(
    'coach_plans',
    userId,
    withTimeout,
    (row) => ({
      id: row.id,
      user_id: userId,
      envie_id: row.envieId ?? null,
      proposition_id: row.propositionId ?? null,
      action_id: row.actionId,
      libelle: row.libelle,
      rappel_at: row.rappelAt ?? null,
      duree_jours: row.dureeJours,
      updated_at: row.updatedAt,
    }),
    (r) => ({
      id: r.id,
      ...(r.envie_id ? { envieId: r.envie_id } : {}),
      ...(r.proposition_id ? { propositionId: r.proposition_id } : {}),
      actionId: r.action_id,
      libelle: r.libelle,
      ...(r.rappel_at != null ? { rappelAt: Number(r.rappel_at) } : {}),
      dureeJours: Number(r.duree_jours),
      updatedAt: Number(r.updated_at),
    }),
    'id, envie_id, proposition_id, action_id, libelle, rappel_at, duree_jours, updated_at',
  );
}

/** @param {string} userId @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout */
export function createSupabaseRetourRemote(userId, withTimeout) {
  return makeRemote(
    'coach_retours',
    userId,
    withTimeout,
    (row) => ({
      id: row.id,
      user_id: userId,
      plan_id: row.planId ?? null,
      envie_id: row.envieId ?? null,
      action_id: row.actionId ?? null,
      verdict: row.verdict ?? null,
      texte: row.texte,
      updated_at: row.updatedAt,
    }),
    (r) => ({
      id: r.id,
      texte: r.texte,
      ...(r.plan_id ? { planId: r.plan_id } : {}),
      ...(r.envie_id ? { envieId: r.envie_id } : {}),
      ...(r.action_id ? { actionId: r.action_id } : {}),
      ...(r.verdict ? { verdict: r.verdict } : {}),
      updatedAt: Number(r.updated_at),
    }),
    'id, plan_id, envie_id, action_id, verdict, texte, updated_at',
  );
}

/** @param {string} userId @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout */
export function createSupabaseRappelRemote(userId, withTimeout) {
  return makeRemote(
    'coach_rappels',
    userId,
    withTimeout,
    (row) => ({
      id: row.id,
      user_id: userId,
      label: row.label,
      kind: row.kind || 'checkin',
      minute_of_day: row.minuteOfDay,
      enabled: row.enabled,
      last_ack_local_date: row.lastAckLocalDate ?? null,
      updated_at: row.updatedAt,
    }),
    (r) => ({
      id: r.id,
      label: r.label,
      kind: r.kind || 'checkin',
      minuteOfDay: Number(r.minute_of_day),
      enabled: Boolean(r.enabled),
      ...(r.last_ack_local_date
        ? { lastAckLocalDate: String(r.last_ack_local_date) }
        : {}),
      updatedAt: Number(r.updated_at),
    }),
    'id, label, kind, minute_of_day, enabled, last_ack_local_date, updated_at',
  );
}

/** @param {string} userId @param {(p: Promise<unknown>, ms: number) => Promise<any>} withTimeout */
export function createSupabaseEssaiFinRemote(userId, withTimeout) {
  return makeRemote(
    'coach_essai_fin_rappels',
    userId,
    withTimeout,
    (row) => ({
      id: row.id,
      user_id: userId,
      action_id: row.actionId,
      envie_id: row.envieId ?? null,
      ends_at: row.endsAt,
      status: row.status || 'active',
      push_requested: Boolean(row.pushRequested),
      push_sent_at: row.pushSentAt ?? null,
      updated_at: row.updatedAt,
    }),
    (r) => ({
      id: r.id,
      actionId: String(r.action_id),
      ...(r.envie_id ? { envieId: String(r.envie_id) } : {}),
      endsAt: Number(r.ends_at),
      status: r.status || 'active',
      ...(r.push_requested ? { pushRequested: true } : {}),
      ...(r.push_sent_at != null ? { pushSentAt: Number(r.push_sent_at) } : {}),
      updatedAt: Number(r.updated_at),
    }),
    'id, action_id, envie_id, ends_at, status, push_requested, push_sent_at, updated_at',
  );
}
