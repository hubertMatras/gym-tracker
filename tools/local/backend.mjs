/* An in-memory stand-in for Firebase Auth + Firestore, used by the local test server and tools/test_rules.mjs.
   Every read and write goes through the real firestore.rules (see rules.mjs), and queries that would need an
   index must have one in firestore.indexes.json. */

import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseRules, check } from './rules.mjs';
import { applyWrite, runQuery, decode, encode, Timestamp } from './model.mjs';

const file = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const err = (code, message) => Object.assign(new Error(message), { code });

/* Firestore's documented limits on get()/exists() calls in rules */
const MAX_LOOKUPS_PER_WRITE = 10, MAX_LOOKUPS_PER_BATCH = 20;

export class Backend {
  constructor({ lenient = false } = {}) {
    this.rules = parseRules(file('firestore.rules'));
    this.indexes = JSON.parse(file('firestore.indexes.json'));
    this.lenient = lenient;
    this.maxSteps = 0;
    this.reset();
  }
  reset() { this.docs = new Map(); this.users = new Map(); this.sessions = new Map(); }

  /* ---------- auth ---------- */
  session(user) { const token = randomBytes(16).toString('hex'); this.sessions.set(token, user.uid); return { uid: user.uid, email: user.email, token }; }
  signUp(email, password, uid = randomBytes(14).toString('base64url')) {
    email = email.toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw err('auth/invalid-email', 'Invalid email');
    if (password.length < 6) throw err('auth/weak-password', 'Weak password');
    if (this.users.has(email)) throw err('auth/email-already-in-use', 'Email in use');
    const user = { uid, email, password };
    this.users.set(email, user);
    return this.session(user);
  }
  signIn(email, password) {
    const user = this.users.get(email.toLowerCase());
    if (!user || user.password !== password) throw err('auth/invalid-credential', 'Wrong email or password');
    return this.session(user);
  }
  deleteUser(uid) {
    for (const [email, u] of this.users) if (u.uid === uid) this.users.delete(email);
    for (const [token, id] of this.sessions) if (id === uid) this.sessions.delete(token);
  }
  uidOf(token) { return this.sessions.get(token) || null; }

  /* ---------- rules ---------- */
  allow(req) {
    const result = check(this.rules, { docBefore: p => this.docs.get(p), docAfter: p => this.docs.get(p), before: null, after: null, ...req }, { lenient: this.lenient });
    this.maxSteps = Math.max(this.maxSteps, result.steps);
    if (!result.allowed) throw Object.assign(err('permission-denied', `Missing or insufficient permissions (${req.op} ${req.path})`), { details: result.errors });
    if (result.accesses > MAX_LOOKUPS_PER_WRITE) throw err('permission-denied', `${req.op} ${req.path}: ${result.accesses} lookups in rules, the limit is ${MAX_LOOKUPS_PER_WRITE}`);
    return result;
  }

  /* ---------- reads ---------- */
  get(uid, path) {
    const data = this.docs.get(path) || null;
    this.allow({ op: 'get', path, uid, time: new Timestamp(Date.now()), before: data });
    return data;
  }
  query(uid, q) {
    this.needIndex(q);
    // Rules are not filters: the query's own conditions must be enough to satisfy them, whatever is stored
    const known = {};
    for (const [f, op, v] of q.where) { if (op === '==') known[f] = v; if (op === 'array-contains') known[f] = [v]; }
    // A collection-group query isn't about one place, so only {path=**} rules may allow it
    this.allow({ op: 'list', path: q.group ? `any/any/${q.group}/any` : `${q.path}/any`, uid, time: new Timestamp(Date.now()), before: known });
    return runQuery(this.docs, q);
  }
  needIndex(q) {
    const equals = q.where.filter(([, op]) => op === '==').map(([f]) => f);
    if (q.group) {
      const ok = q.where.every(([f]) => this.indexes.fieldOverrides.some(o => o.collectionGroup === q.group && o.fieldPath === f && o.indexes.some(i => i.queryScope === 'COLLECTION_GROUP')));
      if (!ok || q.order) throw err('failed-precondition', `No collection-group index for ${q.group}`);
    } else if (equals.length && q.order && !equals.includes(q.order[0])) {
      const col = q.path.split('/').at(-1), want = JSON.stringify([...equals.map(f => [f, 'ASCENDING']), [q.order[0], q.order[1] === 'desc' ? 'DESCENDING' : 'ASCENDING']]);
      if (!this.indexes.indexes.some(i => i.collectionGroup === col && JSON.stringify(i.fields.map(f => [f.fieldPath, f.order])) === want)) throw err('failed-precondition', `No index on ${col} for ${want}`);
    }
  }

  /* ---------- writes: all or nothing ---------- */
  commit(uid, writes, { admin = false } = {}) {
    if (writes.length > 500) throw err('invalid-argument', 'Too many writes in one batch');
    const now = Date.now(), next = new Map(this.docs), ops = [];
    for (const w of writes) {
      const before = next.get(w.path) || null;
      if (!before && w.type === 'update') { // Firestore evaluates rules first and answers either way with an error
        throw err('not-found', 'No document to update: ' + w.path);
      }
      const after = applyWrite(before, w, now);
      ops.push({ op: w.type === 'delete' ? 'delete' : before ? 'update' : 'create', path: w.path, before, after });
      if (after) next.set(w.path, after); else next.delete(w.path);
    }
    if (!admin) {
      let lookups = 0;
      for (const o of ops) lookups += this.allow({ ...o, uid, time: new Timestamp(now), docBefore: p => this.docs.get(p), docAfter: p => next.get(p) }).accesses;
      if (ops.length > 1 && lookups > MAX_LOOKUPS_PER_BATCH) throw err('permission-denied', `${lookups} lookups in rules for one batch, the limit is ${MAX_LOOKUPS_PER_BATCH}`);
    }
    this.docs = next;
    return writes.map(w => [w.path, next.get(w.path) || null]);
  }

  /** One request from the browser client. */
  handle(uid, body) {
    const m = decode(body);
    switch (m.do) {
      case 'signUp': return this.signUp(m.email, m.password);
      case 'signIn': return this.signIn(m.email, m.password);
      case 'deleteUser': this.deleteUser(uid); return true;
      case 'get': return encode(this.get(uid, m.path));
      case 'query': return encode(this.query(uid, m.q));
      case 'commit': return encode(this.commit(uid, m.writes));
    }
    throw err('invalid-argument', 'Unknown request');
  }
}
