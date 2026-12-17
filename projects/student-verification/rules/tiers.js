// Early-warning tiers (universal / early / intensive) from the attendance signals, and the watchlist.
import { round, findStudent, weekStart, addDays, DAY } from './core.js';
import { codeOf, classify, isUnexcusedAbsence } from './codes.js';
import { sectionsOfStudent } from './calendar.js';

export const TIER_LABEL = { 1: 'Tier 1 · universal', 2: 'Tier 2 · early', 3: 'Tier 3 · intensive' };
export const TIER_SHORT = { 1: 'Tier 1', 2: 'Tier 2', 3: 'Tier 3' };

/** Attendance signals for one student across all their sections. weekly: rate per term week for the last 8 weeks (null = no data). */
export function studentSignals(state, sid, now, weeks = 8) {
  const sid_ = Number(sid);
  const secIds = sectionsOfStudent(state, sid_).map(s => s.id);
  const rows = [];
  for (const m of state.meetings) {
    if (!secIds.includes(m.sectionId) || m.cancelled || !m.takenAt || m.start > now) continue;
    const k = m.marks[sid_]; if (!k) continue;
    const def = codeOf(state, k.c);
    rows.push({ m, def, kind: classify(def) });
  }
  rows.sort((a, b) => a.m.start - b.m.start);
  let attended = 0, held = 0, unexcused = 0, recent14 = 0;
  const since = now - 14 * DAY;
  rows.forEach(r => {
    if (r.kind === 'ATTENDED') { attended++; held++; } else if (r.kind === 'MISSED') held++;
    if (isUnexcusedAbsence(r.def)) { unexcused++; if (r.m.start >= since) recent14++; }
  });
  // trailing run of unexcused absences in any one section
  let consecutive = 0;
  secIds.forEach(id => {
    const list = rows.filter(r => r.m.sectionId === id);
    let run = 0;
    for (let i = list.length - 1; i >= 0; i--) { if (isUnexcusedAbsence(list[i].def)) run++; else if (list[i].kind !== 'EXCLUDED') break; }
    consecutive = Math.max(consecutive, run);
  });
  const w0 = weekStart(now);
  const weekly = Array.from({ length: weeks }, (_, i) => {
    const a = addDays(w0, -7 * (weeks - 1 - i)), b = addDays(a, 7);
    const wk = rows.filter(r => r.m.start >= a && r.m.start < b);
    const h = wk.filter(r => r.kind !== 'EXCLUDED').length;
    return h ? round(wk.filter(r => r.kind === 'ATTENDED').length / h, 3) : null;
  });
  return { attended, held, pct: held ? round(attended / held, 4) : null, unexcused, recent14, consecutive, weekly };
}

/** Tier 3 below tier3Pct or tier3Unexcused+ absences; Tier 2 below tier2Pct, tier2Recent+ in 14 days, or tier2Consecutive in a row; else Tier 1. */
export function tierFor(sig, settings) {
  const pctTxt = sig.pct == null ? '' : `${(sig.pct * 100).toFixed(1)}%`;
  const t3 = [], t2 = [];
  if (sig.pct != null && sig.pct * 100 < settings.tier3Pct) t3.push(`${pctTxt} overall (below ${settings.tier3Pct}%)`);
  if (sig.unexcused >= settings.tier3Unexcused) t3.push(`${sig.unexcused} unexcused absences`);
  if (t3.length) return { tier: 3, reasons: t3 };
  if (sig.pct != null && sig.pct * 100 < settings.tier2Pct) t2.push(`${pctTxt} overall (below ${settings.tier2Pct}%)`);
  if (sig.recent14 >= settings.tier2Recent) t2.push(`${sig.recent14} unexcused in 14 days`);
  if (sig.consecutive >= settings.tier2Consecutive) t2.push(`${sig.consecutive} absences in a row`);
  if (t2.length) return { tier: 2, reasons: t2 };
  return { tier: 1, reasons: [] };
}

export const studentTier = (state, sid, now) => { const sig = studentSignals(state, sid, now); return { ...tierFor(sig, state.settings), signals: sig }; };

/** Watchlist rows: active students (optionally limited), with tier, reasons, signals and the last contact. */
export function watchlist(state, now, { studentIds = null } = {}) {
  const ids = studentIds || state.students.map(s => s.id);
  return ids.map(id => findStudent(state, id)).filter(s => s && s.status === 'ACTIVE').map(student => {
    const t = studentTier(state, student.id, now);
    const contacts = state.interventions.filter(i => i.studentId === student.id).sort((a, b) => b.at - a.at);
    const prev = state.alertState?.tiers?.[student.id];
    return { student, tier: t.tier, reasons: t.reasons, signals: t.signals, lastContact: contacts[0] || null, newTier: prev != null && prev !== t.tier ? prev : null };
  });
}
