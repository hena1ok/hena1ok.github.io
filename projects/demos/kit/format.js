// Formatting helpers. Pure functions, no DOM, safe to import in Node for tests.

const pad = n => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 1234.5 -> "1,234.50"; with a currency code -> "ETB 1,234.50"; symbol '$' -> "$1,234.50". */
export function money(n, currency) {
  const v = Number(n) || 0;
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = v < 0 ? '−' : '';
  if (!currency) return sign + s;
  if (currency.length === 1) return `${sign}${currency}${s}`;
  return `${sign}${currency} ${s}`;
}
/** Whole numbers with thousands separators. */
export const num = n => (Number(n) || 0).toLocaleString('en-US');
/** 0.4567 -> "45.7%". */
export const pct = (x, digits = 1) => `${(Number(x) * 100 || 0).toFixed(digits)}%`;

/** "14 Dec 2026" */
export function date(d) { d = new Date(d); if (isNaN(d)) return '—'; return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
/** "14 Dec 2026, 09:05" */
export function dateTime(d) { d = new Date(d); if (isNaN(d)) return '—'; return `${date(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
/** "09:05" */
export function time(d) { d = new Date(d); if (isNaN(d)) return '—'; return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
/** "2026-12-14" (for inputs, CSV and file names) */
export function isoDay(d) { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
/** "2026-12-14T09:05" (for datetime-local inputs) */
export function isoMinute(d) { d = new Date(d); return `${isoDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
/** "3 min ago", "in 2 h", "yesterday" */
export function relative(d, now = Date.now()) {
  const diff = (new Date(d).getTime() - now) / 1000;
  const a = Math.abs(diff), fut = diff > 0;
  const say = (n, u) => fut ? `in ${n} ${u}` : `${n} ${u} ago`;
  if (a < 45) return fut ? 'in a moment' : 'just now';
  if (a < 3600) return say(Math.round(a / 60), 'min');
  if (a < 86400) return say(Math.round(a / 3600), 'h');
  if (a < 172800) return fut ? 'tomorrow' : 'yesterday';
  return say(Math.round(a / 86400), 'days');
}

/** Readable reference: ref('TXN', 42) -> "TXN-000042" */
export const ref = (prefix, n, width = 6) => `${prefix}-${String(n).padStart(width, '0')}`;
/** "Abebe Kebede" -> "AK" */
export const initials = s => String(s || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
/** plural(1,'seat') -> "1 seat"; plural(3,'seat') -> "3 seats" */
export const plural = (n, word, many = word + 's') => `${num(n)} ${n === 1 ? word : many}`;
/** Mask all but the last 4 characters: "•••• 7832" */
export const mask = s => '•••• ' + String(s).slice(-4);
/** Title case for enum-like values: "FIXED_DEPOSIT" -> "Fixed deposit" */
export const label = s => { const t = String(s || '').replace(/_/g, ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

/** Build CSV text from rows (array of arrays). Values are quoted when needed. */
export function csv(rows) {
  return rows.map(r => r.map(v => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
}
