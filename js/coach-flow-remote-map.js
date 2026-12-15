/**
 * Mappers purs local ↔ colonnes Supabase (coach essais / retours / fin).
 * Pas d’import supabase : testables en Node.
 */

/** @param {object} row @param {string} userId */
export function mapEssaiToDb(row, userId) {
  return {
    id: row.id,
    user_id: userId,
    envie_id: row.envieId,
    action_id: row.actionId,
    proposition_id: row.propositionId ?? null,
    substance: row.substance ?? null,
    local_date: row.localDate ?? null,
    updated_at: row.updatedAt,
  };
}

/** @param {object} r */
export function mapEssaiFromDb(r) {
  return {
    id: r.id,
    envieId: String(r.envie_id),
    actionId: String(r.action_id),
    ...(r.proposition_id ? { propositionId: String(r.proposition_id) } : {}),
    ...(r.substance ? { substance: String(r.substance) } : {}),
    ...(r.local_date ? { localDate: String(r.local_date) } : {}),
    updatedAt: Number(r.updated_at),
  };
}

/** @param {object} row @param {string} userId */
export function mapRetourToDb(row, userId) {
  return {
    id: row.id,
    user_id: userId,
    plan_id: row.planId ?? null,
    envie_id: row.envieId ?? null,
    action_id: row.actionId ?? null,
    verdict: row.verdict ?? null,
    texte: row.texte,
    essai_id: row.essaiId ?? null,
    proposition_id: row.propositionId ?? null,
    substance: row.substance ?? null,
    local_date: row.localDate ?? null,
    updated_at: row.updatedAt,
  };
}

/** @param {object} r */
export function mapRetourFromDb(r) {
  return {
    id: r.id,
    texte: r.texte,
    ...(r.plan_id ? { planId: r.plan_id } : {}),
    ...(r.envie_id ? { envieId: r.envie_id } : {}),
    ...(r.action_id ? { actionId: r.action_id } : {}),
    ...(r.verdict ? { verdict: r.verdict } : {}),
    ...(r.essai_id ? { essaiId: String(r.essai_id) } : {}),
    ...(r.proposition_id ? { propositionId: String(r.proposition_id) } : {}),
    ...(r.substance ? { substance: String(r.substance) } : {}),
    ...(r.local_date ? { localDate: String(r.local_date) } : {}),
    updatedAt: Number(r.updated_at),
  };
}

/** @param {object} row @param {string} userId */
export function mapEssaiFinToDb(row, userId) {
  return {
    id: row.id,
    user_id: userId,
    action_id: row.actionId,
    envie_id: row.envieId ?? null,
    essai_id: row.essaiId ?? null,
    ends_at: row.endsAt,
    status: row.status || 'active',
    push_requested: Boolean(row.pushRequested),
    push_sent_at: row.pushSentAt ?? null,
    updated_at: row.updatedAt,
  };
}

/** @param {object} r */
export function mapEssaiFinFromDb(r) {
  return {
    id: r.id,
    actionId: String(r.action_id),
    ...(r.envie_id ? { envieId: String(r.envie_id) } : {}),
    ...(r.essai_id ? { essaiId: String(r.essai_id) } : {}),
    endsAt: Number(r.ends_at),
    status: r.status || 'active',
    ...(r.push_requested ? { pushRequested: true } : {}),
    ...(r.push_sent_at != null ? { pushSentAt: Number(r.push_sent_at) } : {}),
    updatedAt: Number(r.updated_at),
  };
}
