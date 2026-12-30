/* Shared by the local test server and its browser client: document values, writes and queries.
   A small imitation of Firestore covering only what IronLog uses. No Node or browser APIs in here. */

export class Timestamp {
  constructor(ms) { this.ms = ms; }
  toMillis() { return this.ms; }
  toDate() { return new Date(this.ms); }
}

/** Special values in writes, like Firestore's own: { op, ... } */
export class Sentinel { constructor(op, value) { this.op = op; this.value = value; } }

const TAG = '$local';
/** Values <-> JSON (timestamps and special values survive the trip). */
export const encode = v => {
  if (v instanceof Timestamp) return { [TAG]: 'ts', ms: v.ms };
  if (v instanceof Date) return { [TAG]: 'ts', ms: v.getTime() };
  if (v instanceof Sentinel) return { [TAG]: v.op, value: encode(v.value ?? null) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    if (x === undefined) throw new Error(`Unsupported field value: undefined (in field ${k})`); // as Firestore does
    return [k, encode(x)];
  }));
  return v;
};
export const decode = v => {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (v[TAG] === 'ts') return new Timestamp(v.ms);
    if (v[TAG]) return new Sentinel(v[TAG], decode(v.value));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]));
  }
  return v;
};

export function equal(a, b) {
  if (a === b) return true;
  if (a instanceof Timestamp || b instanceof Timestamp) return a instanceof Timestamp && b instanceof Timestamp && a.ms === b.ms;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]));
}

const resolve = (v, old, now) => {
  if (v instanceof Date) return new Timestamp(v.getTime());
  if (v instanceof Sentinel) {
    const list = Array.isArray(old) ? old : [];
    if (v.op === 'now') return new Timestamp(now);
    if (v.op === 'inc') return (typeof old === 'number' ? old : 0) + v.value;
    if (v.op === 'union') return [...list, ...v.value.filter(x => !list.some(y => equal(x, y)))];
    if (v.op === 'remove') return list.filter(x => !v.value.some(y => equal(x, y)));
  }
  if (Array.isArray(v)) return v.map(x => resolve(x, undefined, now));
  if (v && typeof v === 'object' && !(v instanceof Timestamp)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, undefined, now)]));
  return v;
};

/** The document after one write { type: 'set'|'update'|'delete', path, data }. Updating a missing document throws. */
export function applyWrite(old, w, now) {
  if (w.type === 'delete') return null;
  if (w.type === 'set') return resolve(w.data, undefined, now);
  if (!old) throw Object.assign(new Error('No document to update: ' + w.path), { code: 'not-found' });
  const next = { ...old };
  for (const [k, v] of Object.entries(w.data)) next[k] = resolve(v, old[k], now);
  return next;
}

/** q: { path | group, where: [[field, op, value]], order: [field, 'asc'|'desc'] | null, limit } */
export const inQuery = (q, path) => {
  const parts = path.split('/');
  return q.group ? parts.at(-2) === q.group : parts.slice(0, -1).join('/') === q.path;
};
const rank = v => (v instanceof Timestamp ? v.ms : v);
const TESTS = {
  '==': (a, b) => equal(a, b), 'array-contains': (a, b) => Array.isArray(a) && a.some(x => equal(x, b)),
  '>=': (a, b) => rank(a) >= rank(b), '<=': (a, b) => rank(a) <= rank(b), '>': (a, b) => rank(a) > rank(b), '<': (a, b) => rank(a) < rank(b),
};
/** docs: Map(path -> data). Returns [[path, data]] in order. */
export function runQuery(docs, q) {
  let out = [...docs].filter(([path, d]) => inQuery(q, path) && q.where.every(([f, op, v]) => f in d && TESTS[op](d[f], v instanceof Date ? new Timestamp(v.getTime()) : v)));
  const byId = (a, b) => (a[0] < b[0] ? -1 : 1);
  if (q.order) {
    const [f, dir] = q.order, sign = dir === 'desc' ? -1 : 1;
    out = out.filter(([, d]) => f in d).sort((a, b) => (rank(a[1][f]) - rank(b[1][f])) * sign || byId(a, b) * sign);
  } else out.sort(byId);
  return q.limit ? out.slice(0, q.limit) : out;
}
