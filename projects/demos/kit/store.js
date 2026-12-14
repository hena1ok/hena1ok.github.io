// State store with localStorage persistence, schema versioning and reset.
//
//   const store = createStore({ key: 'bank', version: 3, seed: () => ({ ... }) });
//   store.state                 // current state object (treat as read-only outside update)
//   store.update(s => { ... })  // mutate a draft inside the callback; saves and notifies subscribers
//   store.subscribe(fn)         // fn(state) after every update/reset; returns an unsubscribe function
//   store.reset()               // back to seed()
//   store.nextId('txn')         // incrementing integer per counter name, kept in state.__ids
//
// Saved data from an older version, that fails to parse, or whose top-level shape differs from the seed is discarded and replaced by the seed,
// so stale data from a previous build can never break the app.

const PREFIX = 'hy-demo:';

export function createStore({ key, version, seed, legacyKeys = [] }) {
  const storageKey = `${PREFIX}${key}:v${version}`;
  purge(key, storageKey, legacyKeys);
  let state = matchesShape(load(storageKey, version), seed()) || fresh();
  const subs = new Set();

  function fresh() { const s = seed(); s.__v = version; s.__ids = s.__ids || {}; return s; }
  function save() { try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* storage full or disabled: keep working in memory */ } }
  function emit() { subs.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } }); }

  const api = {
    get state() { return state; },
    update(fn) { const r = fn(state); save(); emit(); return r; },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    reset() { state = fresh(); save(); emit(); },
    nextId(name) {
      const ids = state.__ids;
      if (!ids[name]) ids[name] = 1;
      return ids[name]++;
    }
  };
  save();
  return api;
}

function load(storageKey, version) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && typeof s === 'object' && s.__v === version ? s : null;
  } catch { return null; }
}

// Saved data must have every top-level field the seed has, with the same kind (array, object, number...).
function matchesShape(saved, ref) {
  if (!saved) return null;
  const kind = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  for (const k of Object.keys(ref)) {
    if (k === '__v' || k === '__ids') continue;
    if (kind(saved[k]) !== kind(ref[k])) return null;
  }
  return saved;
}

// Remove this demo's keys from earlier builds: "hy-demo:<key>", "hy-demo:<key>-v2", older ":vN" versions, plus any listed.
function purge(key, keep, legacyKeys) {
  try {
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k === keep) continue;
      if (k === PREFIX + key || k.startsWith(PREFIX + key + '-') || k.startsWith(PREFIX + key + ':') || legacyKeys.includes(k)) drop.push(k);
    }
    drop.forEach(k => localStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}

/** Session (who is signed in) kept apart from the data so a reset can keep or clear it. */
export function createSession(key) {
  const k = `${PREFIX}${key}:session`;
  return {
    get() { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
    set(v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
    clear() { try { sessionStorage.removeItem(k); } catch { /* ignore */ } }
  };
}
