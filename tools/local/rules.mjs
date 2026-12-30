/* Runs firestore.rules without the Firebase emulator (which needs Java), for the local test backend and
   tools/test_rules.mjs.

   IMPORTANT: this is our own reading of the rules language, covering what firestore.rules uses. It catches
   mistakes in our logic; it does not prove Google's engine agrees. It is deliberately strict: an error inside
   an expression denies the request (set lenient to let `error || true` pass, as a second opinion), and a list
   query must be allowed by its own filters, not by what happens to be stored. */

import { Timestamp, equal } from './model.mjs';

class RuleError extends Error {}
const fail = msg => { throw new RuleError(msg); };

/* ---------- parsing ---------- */
const TOKEN = /\s+|\/\/[^\n]*|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|(==|!=|<=|>=|&&|\|\||=\*\*|\$\(|[-+*/%<>!?:.,;()[\]{}=$])/y;
function tokenise(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(src);
    if (!m) throw new Error(`firestore.rules: unexpected character at line ${src.slice(0, at).split('\n').length}`);
    const line = src.slice(0, at).split('\n').length;
    if (m[1]) out.push({ t: 'str', v: m[1].slice(1, -1).replace(/\\(.)/g, '$1'), line });
    else if (m[2]) out.push({ t: 'num', v: Number(m[2]), line });
    else if (m[3]) out.push({ t: 'id', v: m[3], line });
    else if (m[4]) out.push({ t: 'op', v: m[4], line });
  }
  return out;
}

export function parseRules(src) {
  const toks = tokenise(src);
  let p = 0;
  const peek = v => toks[p] && toks[p].t !== 'str' && toks[p].v === v;
  const take = v => (peek(v) ? toks[p++] : null);
  const need = v => take(v) || bad(`expected "${v}"`);
  const bad = msg => { throw new Error(`firestore.rules line ${toks[p]?.line}: ${msg}, found "${toks[p]?.v}"`); };
  const ident = () => (toks[p]?.t === 'id' ? toks[p++].v : bad('expected a name'));

  function ternary() {
    const c = binary(0);
    if (!take('?')) return c;
    const a = ternary(); need(':');
    return { k: '?', c, a, b: ternary() };
  }
  const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>=', 'in', 'is'], ['+', '-'], ['*', '/', '%']];
  function binary(level) {
    if (level === LEVELS.length) return unary();
    let left = binary(level + 1);
    for (let op; (op = LEVELS[level].find(peek));) {
      p++;
      left = op === 'is' ? { k: 'is', a: left, type: ident() } : { k: 'bin', op, a: left, b: binary(level + 1) };
    }
    return left;
  }
  function unary() {
    if (take('!')) return { k: '!', a: unary() };
    if (take('-')) return { k: 'neg', a: unary() };
    let e = primary();
    for (;;) {
      if (take('.')) { const name = ident(); e = peek('(') ? { k: 'method', on: e, name, args: args() } : { k: 'prop', on: e, name }; }
      else if (take('[')) { e = { k: 'index', on: e, i: ternary() }; need(']'); }
      else return e;
    }
  }
  function list(end) { const out = []; while (!take(end)) { out.push(ternary()); if (!peek(end)) need(','); } return out; }
  const args = () => { need('('); return list(')'); };
  function primary() {
    const tok = toks[p];
    if (tok?.t === 'str' || tok?.t === 'num') { p++; return { k: 'lit', v: tok.v }; }
    if (take('(')) { const e = ternary(); need(')'); return e; }
    if (take('[')) return { k: 'list', items: list(']') };
    if (peek('/')) return pathLiteral();
    const name = ident();
    if (name === 'true' || name === 'false') return { k: 'lit', v: name === 'true' };
    if (name === 'null') return { k: 'lit', v: null };
    return peek('(') ? { k: 'call', name, args: args() } : { k: 'var', name };
  }
  function pathLiteral() {
    const parts = [];
    while (take('/')) {
      if (take('$(')) { parts.push(ternary()); need(')'); } else parts.push({ k: 'lit', v: ident() });
    }
    return { k: 'path', parts };
  }
  function matchBlock() {
    const segs = [];
    while (take('/')) {
      if (take('{')) { const name = ident(); segs.push({ name, rest: !!take('=**') }); need('}'); } else segs.push({ lit: ident() });
    }
    const node = { segs, fns: {}, allows: [], kids: [] };
    need('{');
    while (!take('}')) {
      if (take('match')) node.kids.push(matchBlock());
      else if (take('function')) {
        const name = ident(), params = []; need('(');
        while (!take(')')) { params.push(ident()); take(','); }
        need('{'); const lets = [];
        while (take('let')) { const n = ident(); need('='); lets.push([n, ternary()]); need(';'); }
        need('return'); node.fns[name] = { params, lets, body: ternary() }; take(';'); need('}');
      } else if (take('allow')) {
        const line = toks[p].line, ops = [ident()]; while (take(',')) ops.push(ident());
        need(':'); need('if'); node.allows.push({ ops, cond: ternary(), line }); need(';');
      } else bad('expected match, function or allow');
    }
    return node;
  }
  need('rules_version'); need('='); p++; need(';');
  need('service'); ident(); need('.'); ident(); need('{'); need('match');
  const root = matchBlock();
  need('}');
  if (p !== toks.length) bad('unexpected text after the end');
  return root;
}

/* ---------- running ---------- */
const isMap = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
class RSet { constructor(items) { this.items = items.filter((x, i) => items.findIndex(y => equal(x, y)) === i); } has(v) { return this.items.some(x => equal(x, v)); } }
class RPath { constructor(path) { this.path = path; } }
class RDiff { constructor(a, b) { this.a = a; this.b = b; } }

const same = (a, b) => (a instanceof RSet && b instanceof RSet ? a.items.length === b.items.length && a.items.every(x => b.has(x)) : equal(a, b));
const bool = v => (typeof v === 'boolean' ? v : fail('not a boolean'));
const TYPES = {
  string: v => typeof v === 'string', bool: v => typeof v === 'boolean', number: v => typeof v === 'number', int: v => Number.isInteger(v),
  float: v => typeof v === 'number' && !Number.isInteger(v), list: Array.isArray, map: isMap, timestamp: v => v instanceof Timestamp,
};

const METHODS = {
  size: (o, []) => (typeof o === 'string' ? [...o].length : Array.isArray(o) ? o.length : o instanceof RSet ? o.items.length : isMap(o) ? Object.keys(o).length : fail('size()')),
  matches: (o, [re]) => (typeof o === 'string' ? new RegExp(`^(?:${re})$`).test(o) : fail('matches()')),
  split: (o, [re]) => (typeof o === 'string' ? o.split(new RegExp(re)) : fail('split()')),
  toSet: o => (Array.isArray(o) ? new RSet(o) : fail('toSet()')),
  keys: o => (isMap(o) ? new RSet(Object.keys(o)) : fail('keys()')),
  hasOnly: (o, [l]) => (o instanceof RSet || Array.isArray(o) ? (o.items || o).every(x => l.includes(x)) : fail('hasOnly()')),
  difference: (o, [b]) => (o instanceof RSet && b instanceof RSet ? new RSet(o.items.filter(x => !b.has(x))) : fail('difference()')),
  union: (o, [b]) => (o instanceof RSet && b instanceof RSet ? new RSet([...o.items, ...b.items]) : fail('union()')),
  diff: (o, [b]) => (isMap(o) && isMap(b) ? new RDiff(b, o) : fail('diff()')),
  affectedKeys: o => (o instanceof RDiff ? new RSet([...new Set([...Object.keys(o.a), ...Object.keys(o.b)])].filter(k => !(k in o.a && k in o.b && equal(o.a[k], o.b[k])))) : fail('affectedKeys()')),
};

/** Ways a match path can bind to the real path: [{vars, rest}] */
function bind(segs, parts) {
  if (!segs.length) return [{ vars: {}, rest: parts }];
  const [s, ...more] = segs, out = [];
  if (s.rest) {
    for (let n = 0; n <= parts.length; n++) for (const b of bind(more, parts.slice(n))) out.push({ vars: { [s.name]: new RPath(parts.slice(0, n).join('/')), ...b.vars }, rest: b.rest });
    return out;
  }
  if (!parts.length || (s.lit && s.lit !== parts[0])) return [];
  return bind(more, parts.slice(1)).map(b => ({ vars: s.name ? { [s.name]: parts[0], ...b.vars } : b.vars, rest: b.rest }));
}

const COVERS = { read: ['get', 'list'], write: ['create', 'update', 'delete'] };

/** Decide one request.
    req: { op: 'get'|'list'|'create'|'update'|'delete', path, uid, time, before, after, docBefore(path), docAfter(path) }
    before/after are document data or null. Returns { allowed, errors, accesses, steps }. */
export function check(root, req, { lenient = false } = {}) {
  const stats = { accesses: 0, seen: new Set(), steps: 0, errors: [] };
  const wrap = data => (data ? { data } : null);
  const globals = {
    request: { auth: req.uid ? { uid: req.uid } : null, time: req.time, resource: wrap(req.after), path: new RPath(req.path) },
    resource: wrap(req.before),
  };

  function lookup(kind, arg) {
    if (!(arg instanceof RPath)) fail(`${kind}() needs a path`);
    const path = arg.path.replace(/^databases\/[^/]+\/documents\//, '');
    stats.accesses++; stats.seen.add(kind.endsWith('After') + path);
    const data = kind.endsWith('After') ? req.docAfter(path) : req.docBefore(path);
    return kind.startsWith('exists') ? !!data : wrap(data);
  }
  function run(e, scope) {
    stats.steps++;
    switch (e.k) {
      case 'lit': return e.v;
      case 'list': return e.items.map(x => run(x, scope));
      case 'path': return new RPath(e.parts.map(x => { const v = run(x, scope); return typeof v === 'string' ? v : fail('path part is not text'); }).join('/'));
      case 'var': { for (let s = scope; s; s = s.up) if (Object.hasOwn(s.vars, e.name)) return s.vars[e.name]; return e.name in globals ? globals[e.name] : fail(`unknown name ${e.name}`); }
      case '!': return !bool(run(e.a, scope));
      case 'neg': return -run(e.a, scope);
      case '?': return bool(run(e.c, scope)) ? run(e.a, scope) : run(e.b, scope);
      case 'is': return (TYPES[e.type] || fail(`unknown type ${e.type}`))(run(e.a, scope));
      case 'prop': case 'index': {
        const on = run(e.on, scope), key = e.k === 'prop' ? e.name : run(e.i, scope);
        if (Array.isArray(on)) return Number.isInteger(key) && key >= 0 && key < on.length ? on[key] : fail('index out of range');
        return isMap(on) && Object.hasOwn(on, key) ? on[key] : fail(`no property ${key}`);
      }
      case 'method': return Object.hasOwn(METHODS, e.name) ? METHODS[e.name](run(e.on, scope), e.args.map(a => run(a, scope))) : fail(`unknown method ${e.name}`);
      case 'call': {
        const args = e.args.map(a => run(a, scope));
        if (['get', 'getAfter', 'exists', 'existsAfter'].includes(e.name)) return lookup(e.name, args[0]);
        let s = scope; while (s && !Object.hasOwn(s.fns, e.name)) s = s.up;
        if (!s) throw new Error(`firestore.rules: unknown function ${e.name}`);
        const fn = s.fns[e.name];
        if (fn.params.length !== args.length) throw new Error(`firestore.rules: ${e.name} takes ${fn.params.length} arguments`);
        const inner = { up: s, fns: {}, vars: Object.fromEntries(fn.params.map((n, i) => [n, args[i]])) };
        for (const [n, x] of fn.lets) inner.vars[n] = run(x, inner);
        return run(fn.body, inner);
      }
      case 'bin': return binary(e, scope);
    }
    throw new Error(`unhandled ${e.k}`);
  }
  function binary({ op, a, b }, scope) {
    if (op === '||' || op === '&&') {
      const settles = op === '||';
      let left;
      try { left = bool(run(a, scope)); } catch (err) {
        if (!lenient || !(err instanceof RuleError)) throw err;
        if (bool(run(b, scope)) === settles) return settles;
        throw err;
      }
      return left === settles ? settles : bool(run(b, scope));
    }
    const x = run(a, scope), y = run(b, scope);
    if (op === '==') return same(x, y);
    if (op === '!=') return !same(x, y);
    if (op === 'in') return Array.isArray(y) ? y.some(v => equal(v, x)) : y instanceof RSet ? y.has(x) : isMap(y) ? Object.hasOwn(y, x) : fail('in');
    if (op === '+' && typeof x === 'string' && typeof y === 'string') return x + y;
    if (typeof x !== 'number' || typeof y !== 'number') fail(`${op} needs numbers`);
    return { '<': x < y, '<=': x <= y, '>': x > y, '>=': x >= y, '+': x + y, '-': x - y, '*': x * y, '/': x / y, '%': x % y }[op];
  }

  let allowed = false;
  (function visit(node, parts, up) {
    for (const { vars, rest } of bind(node.segs, parts)) {
      const scope = { up, vars, fns: node.fns };
      if (!rest.length) for (const rule of node.allows) {
        if (allowed || !rule.ops.some(o => o === req.op || COVERS[o]?.includes(req.op))) continue;
        try { if (run(rule.cond, scope) === true) allowed = true; } catch (err) {
          if (!(err instanceof RuleError)) throw err;
          stats.errors.push(`line ${rule.line}: ${err.message}`);
        }
      }
      if (!allowed) node.kids.forEach(k => visit(k, rest, scope));
    }
  })(root, ['databases', '(default)', 'documents', ...req.path.split('/')], null);
  return { allowed, errors: stats.errors, accesses: stats.accesses, distinct: stats.seen.size, steps: stats.steps };
}
