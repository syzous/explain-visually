/*
 * debugger-kit.js — a step-by-step debugger for explaining code, built from a real run.
 *
 * Load acorn first (UMD build, global `acorn`), then this file. The code is
 * parsed, a recorder call is added after every statement and around every
 * condition, and the code really runs. Every line that runs becomes one stop,
 * in real order, so no step can be skipped or shown with a wrong value.
 *
 *   WBDebug.mount(el, {
 *     programs: [{ key, label, code, fn, notes }],
 *       code   the source shown, e.g. "Array.prototype.myReduce = function (…) {…};"
 *       fn     an expression that gives the function once `code` has run,
 *              e.g. 'Array.prototype.myReduce'. Only that function is traced.
 *       notes  { lineNumber: (ev, generic) => string } to replace a stop's
 *              sentence (1-based lines; `backticks` become code). ev: kind,
 *              cur, prev (locals as text), value, count (earlier visits).
 *     inputs: [{ label, call, make }],
 *       call   the call as text, e.g. '[1, 2, 3].myReduce(add)'
 *       make   () => ({ self, args }) — `this` and the arguments for the call
 *     watch:  { 'this[i]': 'i < this.length ? (i in this ? this[i] : __HOLE) : __NONE' },
 *     defs:   'add = (acc, n) => acc + n',          // shown next to the call
 *     compare: (input) => [['built-in reduce', () => input.self.reduce(...input.args)]],
 *     program: 'yours', input: 1                     // starting choices
 *   });
 *
 *   WBDebug.trace(program, input, watch) → { stops, meta, keys, result, logs }
 *   WBDebug.explain(traceResult, k, program) → the sentence for stop k (HTML)
 *   URL #dbg=N opens every debugger at stop N (for screenshots).
 */
(function (global) {
  'use strict';
  var HOLE = { hole: true }, NONE = { none: true }, NOTDECL = { notdecl: true };
  var HIDDEN = ['this.length'];

  /* ---------- values as text ---------- */
  function fmt(v, d) {
    d = d || 0;
    if (v === HOLE) return 'empty slot';
    if (v === NONE) return 'past the end';
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'function') return v.name || 'function';
    if (typeof v === 'string') return "'" + v + "'";
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (v instanceof Error) return v.name + ': ' + v.message;
    if (Array.isArray(v)) {
      if (d > 3) return '[…]';
      var parts = [];
      for (var i = 0; i < v.length; i++) parts.push(i in v ? fmt(v[i], d + 1) : 'empty');
      return '[' + parts.join(', ') + ']';
    }
    if (typeof v === 'object') {
      if (d > 3) return '{…}';
      var ks = Object.keys(v);
      return ks.length ? '{ ' + ks.map(function (k) { return k + ': ' + fmt(v[k], d + 1); }).join(', ') + ' }' : '{}';
    }
    return String(v);
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function c(s) { return '<code>' + esc(s) + '</code>'; }
  function ticks(s) { return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }

  /* ---------- instrument ---------- */
  function kids(n, fn) {
    for (var key in n) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue;
      var v = n[key];
      if (Array.isArray(v)) v.forEach(function (x) { if (x && typeof x.type === 'string') fn(x, key, n); });
      else if (v && typeof v.type === 'string') fn(v, key, n);
    }
  }
  function isFn(n) { return /Function/.test(n.type); }
  function findFn(n) {
    var hit = null;
    (function w(x) { if (hit) return; if (isFn(x)) { hit = x; return; } kids(x, w); })(n);
    return hit;
  }
  function instrument(code, watch) {
    var ast = acorn.parse(code, { ecmaVersion: 2020, locations: true });
    var target = findFn(ast);
    if (!target || target.body.type !== 'BlockStatement') throw new Error('debugger-kit: no function with a block body in the code');
    var params = target.params.filter(function (p) { return p.type === 'Identifier'; }).map(function (p) { return p.name; });
    var declared = [];
    (function w(x) {
      if (isFn(x) && x !== target) return;
      if (x.type === 'VariableDeclarator' && x.id.type === 'Identifier' && declared.indexOf(x.id.name) < 0) declared.push(x.id.name);
      kids(x, w);
    })(target.body);
    var keys = ['this', 'arguments.length'].concat(params, declared, Object.keys(watch || {}));
    var all = keys.concat(HIDDEN);
    var snap = '()=>({' + all.map(function (k) {
      return JSON.stringify(k) + ':__g(()=>(' + ((watch && watch[k]) || k) + '))';
    }).join(',') + '})';
    var meta = [], edits = [], seq = 0;
    function add(kind, node) { meta.push({ kind: kind, node: node, line: node.loc.start.line }); return meta.length - 1; }
    function ins(pos, text) { edits.push({ pos: pos, text: text, seq: seq++ }); }
    function rec(id) { return '__s(' + id + ',' + snap + ');'; }
    function wrap(expr, fn, id) { ins(expr.start, fn + '(' + id + ',' + snap + ',('); ins(expr.end, '))'); }
    function after(node, id, inBlock) {
      if (inBlock) ins(node.end, ';' + rec(id));
      else { ins(node.start, '{'); ins(node.end, ';' + rec(id) + '}'); }
    }
    function before(node, id, inBlock) {
      if (inBlock) ins(node.start, rec(id));
      else { ins(node.start, '{' + rec(id)); ins(node.end, '}'); }
    }
    function body(n) { visit(n, n.type === 'BlockStatement'); }
    function visit(n, inBlock) {
      switch (n.type) {
        case 'BlockStatement': n.body.forEach(function (s) { visit(s, true); }); return;
        case 'ExpressionStatement': case 'VariableDeclaration': after(n, add('stmt', n), inBlock); return;
        case 'ContinueStatement': case 'BreakStatement': before(n, add('jump', n), inBlock); return;
        case 'ReturnStatement':
          if (n.argument) wrap(n.argument, '__r', add('return', n)); else before(n, add('return', n), inBlock);
          return;
        case 'ThrowStatement': wrap(n.argument, '__t', add('throw', n)); return;
        case 'IfStatement': wrap(n.test, '__c', add('if', n)); body(n.consequent); if (n.alternate) body(n.alternate); return;
        case 'ForStatement': if (n.test) wrap(n.test, '__c', add('for', n)); body(n.body); return;
        case 'WhileStatement': wrap(n.test, '__c', add('while', n)); body(n.body); return;
        default: return;
      }
    }
    var enter = add('enter', target);
    ins(target.body.start + 1, rec(enter));
    body(target.body);
    edits.sort(function (a, b) { return b.pos - a.pos || b.seq - a.seq; });
    var out = code;
    edits.forEach(function (e) { out = out.slice(0, e.pos) + e.text + out.slice(e.pos); });
    return { code: out, meta: meta, keys: keys, params: params, src: code };
  }

  /* ---------- run ---------- */
  function trace(prog, input, watch) {
    var inst = prog._inst || (prog._inst = instrument(prog.code, watch));
    var stops = [], logs = [];
    function g(f) { try { return f(); } catch (e) { return NOTDECL; } }
    function snap(f) {
      var o = f(), r = {};
      Object.keys(o).forEach(function (k) { r[k] = o[k] === NOTDECL ? null : fmt(o[k]); });
      return r;
    }
    function rec(id, f, v, has) {
      if (stops.length >= 3000) throw new Error('Stopped after 3000 steps');
      stops.push({ id: id, locals: snap(f), value: has ? v : undefined, valueText: has ? fmt(v) : null, logs: logs.length });
    }
    var con = { log: function () { logs.push([].map.call(arguments, function (a) { return fmt(a); }).join(' ')); } };
    var make = new Function('__s', '__c', '__r', '__t', '__g', '__HOLE', '__NONE', 'console',
      inst.code + '\n;return (' + prog.fn + ');');
    var fn = make(
      function (id, f) { rec(id, f); },
      function (id, f, v) { rec(id, f, v, true); return v; },
      function (id, f, v) { rec(id, f, v, true); return v; },
      function (id, f, v) { rec(id, f, v, true); return v; },
      g, HOLE, NONE, con);
    var inp = input.make(), result;
    try { result = { ok: true, text: fmt(fn.apply(inp.self, inp.args)) }; }
    catch (e) { result = { ok: false, text: e && e.name ? e.name + ': ' + e.message : String(e) }; }
    return { stops: stops, meta: inst.meta, keys: inst.keys, params: inst.params, src: inst.src, result: result, logs: logs };
  }

  /* ---------- sentences ---------- */
  function norm(s) { return s.replace(/\s+/g, ''); }
  // The source of `node` with every name that has a value replaced by that value.
  function fill(node, locals, src) {
    var reps = [];
    (function w(n, key, parent) {
      if (isFn(n)) return;
      if (parent && parent.type === 'MemberExpression' && key === 'property' && !parent.computed) return;
      if (parent && parent.type === 'Property' && key === 'key' && !parent.computed) return;
      var k = norm(src.slice(n.start, n.end));
      if ((n.type === 'Identifier' || n.type === 'ThisExpression' || n.type === 'MemberExpression') && locals[k] != null) {
        reps.push([n.start, n.end, locals[k]]);
        return;
      }
      kids(n, w);
    })(node);
    var s = src.slice(node.start, node.end);
    reps.sort(function (a, b) { return b[0] - a[0]; }).forEach(function (r) {
      s = s.slice(0, r[0] - node.start) + r[2] + s.slice(r[1] - node.start);
    });
    return s;
  }
  function lines(n) {
    if (n.type !== 'BlockStatement') return null;
    if (!n.body.length) return null;
    var a = n.body[0].loc.start.line, b = n.body[n.body.length - 1].loc.end.line;
    return a === b ? 'line ' + a : 'lines ' + a + '–' + b;
  }
  function generic(tr, k) {
    var st = tr.stops[k], m = tr.meta[st.id], n = m.node, src = tr.src;
    var cur = st.locals, prev = k ? tr.stops[k - 1].locals : cur;
    var text = function (x) { return src.slice(x.start, x.end); };
    var count = 0;
    for (var j = 0; j < k; j++) if (tr.stops[j].id === st.id) count++;
    switch (m.kind) {
      case 'enter': {
        var bits = ['this = ' + cur['this']].concat(tr.params.map(function (p) { return p + ' = ' + cur[p]; }));
        return 'The call starts with ' + bits.map(c).join(', ') + ', and ' + c('arguments.length = ' + cur['arguments.length']) +
          '. No line has run yet.';
      }
      case 'stmt': {
        if (n.type === 'VariableDeclaration') {
          return n.declarations.map(function (d) {
            var name = d.id.name;
            if (!d.init) return 'Creates ' + c(name) + '. It has no value yet, so it is ' + c('undefined') + '.';
            var f = fill(d.init, prev, src);
            return 'Creates ' + c(name) + ': ' + c(name + ' = ' + text(d.init)) +
              (f !== text(d.init) ? ' → ' + c(f) : '') + (f !== cur[name] ? ' → ' + c(cur[name]) : '') + '.';
          }).join(' ');
        }
        var e = n.expression;
        if (e.type === 'AssignmentExpression' && e.left.type === 'Identifier') {
          var nm = e.left.name, rhs = fill(e.right, prev, src);
          return c(text(e)) + (rhs !== text(e.right) && rhs !== cur[nm] ? ' → ' + c(nm + ' = ' + rhs) : '') + '. Now ' + c(nm + ' = ' + cur[nm]) +
            (prev[nm] != null && prev[nm] !== cur[nm] ? ' (it was ' + c(prev[nm]) + ').' : '.');
        }
        if (e.type === 'UpdateExpression' && e.argument.type === 'Identifier') {
          var u = e.argument.name;
          return c(text(e)) + ' changes ' + c(u) + ' from ' + c(prev[u]) + ' to ' + c(cur[u]) + '.';
        }
        if (e.type === 'CallExpression' && /^console\./.test(text(e.callee))) {
          return 'Prints to the console: ' + c(tr.logs[st.logs - 1] || '') + '.';
        }
        return 'Runs ' + c(text(n)) + '.';
      }
      case 'if': case 'for': case 'while': {
        var t = text(n.test), f2 = fill(n.test, cur, src), v = st.valueText, out = '';
        if (m.kind === 'for' && count === 0 && n.init) out += c(text(n.init)) + ' runs once first. ';
        if (m.kind === 'for' && count > 0 && n.update) {
          var up = n.update.argument && n.update.argument.name;
          out += 'Back to the loop line: ' + c(text(n.update)) + ' runs first' + (up ? ', so now ' + c(up + ' = ' + cur[up]) : '') + '. ';
        }
        out += 'Is ' + c(t) + ' true? ' + (f2 !== t ? c(f2) + ' → ' : '') + c(v) + '. ';
        var yes = st.value ? true : false;
        if (m.kind === 'if') {
          var cons = lines(n.consequent), alt = n.alternate && (lines(n.alternate) || 'line ' + n.alternate.loc.start.line);
          if (yes) out += 'So it runs ' + (cons || c(text(n.consequent).replace(/;$/, ''))) + (alt ? ' and skips the else part (' + alt + ').' : '.');
          else out += alt ? 'So it skips to the else part (' + alt + ').' : 'So it skips ' + (cons || c(text(n.consequent).replace(/;$/, ''))) + '.';
        } else {
          var bl = lines(n.body);
          out += yes ? 'So the loop body runs' + (bl ? ' (' + bl + ').' : ': ' + c(text(n.body).replace(/;$/, '')) + '.') : 'So the loop ends.';
        }
        return out;
      }
      case 'return': {
        if (!n.argument) return 'Returns ' + c('undefined') + '. The function is done.';
        var ra = text(n.argument), rf = fill(n.argument, cur, src);
        return c('return ' + ra) + (rf !== ra ? ' → ' + c(rf) : '') + '. The function is done and gives back ' + c(st.valueText) + '.';
      }
      case 'throw': return 'Throws ' + c(st.valueText) + '. The function stops here; the caller gets this error.';
      case 'jump': return c(text(n).replace(/;$/, '')) + ' skips the rest of this pass and goes back to the loop line.';
    }
    return '';
  }
  function explain(tr, k, prog) {
    var st = tr.stops[k], m = tr.meta[st.id];
    var g = generic(tr, k), note = prog && prog.notes && prog.notes[m.line], count = 0;
    for (var j = 0; j < k; j++) if (tr.stops[j].id === st.id) count++;
    if (note) {
      var r = note({ kind: m.kind, cur: st.locals, prev: k ? tr.stops[k - 1].locals : st.locals, value: st.valueText, count: count }, g);
      if (r != null) g = r.indexOf('<code>') >= 0 ? r : ticks(r);
    }
    return (m.kind === 'enter' ? '<b>Start:</b> ' : '<b>Line ' + m.line + ':</b> ') + g;
  }

  /* ---------- UI ---------- */
  var CSS =
    '.dbg{display:grid;gap:12px;background:var(--wb-paper,#fbfaf6);border:2px solid var(--frame-edge,#cfcabd);border-radius:14px;padding:16px;min-width:0}' +
    '.dbg-top,.dbg-ctrl{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}' +
    '.dbg button,.dbg select{font:inherit;font-size:1rem;color:var(--wb-ink,#1f2430);background:var(--wb-paper,#fff);border:1.5px solid var(--wb-muted,#5d6573);border-radius:999px;padding:4px 14px;cursor:pointer}' +
    '.dbg button:hover{border-color:var(--wb-blue,#1f5fbf)}.dbg button:focus-visible,.dbg select:focus-visible{outline:2px solid var(--wb-blue,#1f5fbf);outline-offset:2px}' +
    '.dbg button:disabled{opacity:.4;cursor:default}' +
    '.dbg-seg{display:flex;gap:4px}.dbg-seg button[aria-pressed="true"]{background:var(--wb-ink,#1f2430);color:var(--wb-paper,#fff);border-color:var(--wb-ink,#1f2430)}' +
    '.dbg-step{font-weight:700;border-color:var(--wb-blue,#1f5fbf)!important;color:var(--wb-blue,#1f5fbf)!important}' +
    '.dbg-count{color:var(--wb-muted,#5d6573);font-size:.95rem;font-variant-numeric:tabular-nums}' +
    '.dbg-call{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:baseline}.dbg-call code{font-family:var(--wb-mono,monospace);font-size:1.05rem}' +
    '.dbg-call .dbg-defs{color:var(--wb-muted,#5d6573);font-size:.9rem}' +
    '.dbg-say{margin:0;padding:10px 14px;border-radius:10px;background:var(--wb-blue-soft,#dce8fb);font-size:1.12rem;line-height:1.5;min-height:3.1em}' +
    '.dbg-say code,.dbg-locals code,.dbg-result code{font-family:var(--wb-mono,monospace);font-size:.85em;background:var(--wb-paper,#fff);padding:1px 5px;border-radius:4px;font-variant-ligatures:none}' +
    '.dbg-main{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(220px,1fr);gap:14px;align-items:start}' +
    '@media (max-width:760px){.dbg-main{grid-template-columns:minmax(0,1fr)}}' +
    '.dbg-code{margin:0;overflow-x:auto;background:var(--wb-paper-2,#f0eee6);border-radius:10px;padding:8px 0;font-family:var(--wb-mono,monospace);font-size:.86rem;line-height:1.75;font-variant-ligatures:none}' +
    '.dbg-ln{display:grid;grid-template-columns:2.6em 1.4em max-content;align-items:center;white-space:pre;padding-right:12px;border-left:4px solid transparent}' +
    '.dbg-ln button.dbg-bp{all:unset;cursor:pointer;text-align:right;color:var(--wb-muted,#5d6573);padding-right:6px;font-size:.85em;position:relative}' +
    '.dbg-ln button.dbg-bp:focus-visible{outline:2px solid var(--wb-blue,#1f5fbf)}' +
    '.dbg-ln.is-bp button.dbg-bp{color:var(--wb-red,#cf2e2e);font-weight:700}.dbg-ln.is-bp button.dbg-bp::before{content:"●";position:absolute;left:-2px}' +
    '.dbg-ln .dbg-mark{color:var(--wb-blue,#1f5fbf);font-weight:700;text-align:center}' +
    '.dbg-ln.is-cur{background:var(--wb-yellow-soft,#fff3b0);border-left-color:var(--wb-yellow,#b58a00)}' +
    '.dbg-ln.is-skip code{opacity:.4}' +
    '.dbg-ln code{background:none;padding:0;font:inherit}' +
    '.dbg-side{display:grid;gap:12px;min-width:0}' +
    '.dbg-side h4{margin:0 0 4px;font-family:var(--wb-title,inherit);font-size:1.05rem}' +
    '.dbg-locals table{border-collapse:collapse;width:100%;font-size:.95rem}' +
    '.dbg-locals td{padding:4px 6px;border-top:1.5px dashed var(--frame-edge,#cfcabd);vertical-align:top}' +
    '.dbg-locals td:first-child{font-family:var(--wb-mono,monospace);font-size:.82rem;color:var(--wb-muted,#5d6573);white-space:nowrap}' +
    '.dbg-locals td:last-child{font-family:var(--wb-mono,monospace);font-size:.86rem;overflow-wrap:anywhere}' +
    '.dbg-locals tr.is-new td:last-child{background:var(--wb-yellow-soft,#fff3b0);font-weight:700}' +
    '.dbg-locals .dbg-was{display:block;font-weight:400;color:var(--wb-muted,#5d6573);font-size:.8rem}' +
    '.dbg-locals .dbg-none{color:var(--wb-muted,#5d6573);font-family:var(--wb-hand,inherit);font-style:italic}' +
    '.dbg-console div{font-family:var(--wb-mono,monospace);font-size:.8rem;padding:3px 8px;border-left:3px solid var(--wb-muted,#5d6573);background:var(--wb-paper-2,#f0eee6);margin-top:3px;overflow-wrap:anywhere}' +
    '.dbg-result{margin:0;font-size:1rem;color:var(--wb-muted,#5d6573)}.dbg-result b{color:var(--wb-ink,#1f2430)}' +
    '.dbg-done{margin:0;padding:8px 14px;border-radius:10px;font-weight:700}.dbg-done.ok{background:var(--wb-green-soft,#daf2e3)}.dbg-done.err{background:var(--wb-red-soft,#fbe0e0)}';
  function injectCss() {
    if (document.getElementById('wb-dbg-css')) return;
    var s = document.createElement('style');
    s.id = 'wb-dbg-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  function h(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  var START = +((String(global.location && global.location.hash).match(/dbg=(\d+)/) || [])[1] || 0);

  function mount(el, o) {
    injectCss();
    el.classList.add('dbg');
    var progIdx = Math.max(0, o.programs.findIndex(function (p) { return p.key === o.program; }));
    var inIdx = o.input || 0, tr = null, k = 0, bps = {};

    var seg = h('div', { 'class': 'dbg-seg', role: 'group', 'aria-label': 'Which code' });
    o.programs.forEach(function (p, i) {
      var b = h('button', { type: 'button', 'aria-pressed': String(i === progIdx) }, esc(p.label));
      b.addEventListener('click', function () { if (progIdx !== i) bps = {}; progIdx = i; load(0); });
      seg.appendChild(b);
    });
    var sel = h('select', { 'aria-label': 'Input' });
    o.inputs.forEach(function (inp, i) { var op = h('option', { value: i }, esc(inp.label)); sel.appendChild(op); });
    sel.value = inIdx;
    sel.addEventListener('change', function () { inIdx = +sel.value; load(0); });
    var lab = h('label', { 'class': 'dbg-count' }, 'Input ');
    lab.appendChild(sel);
    var top = h('div', { 'class': 'dbg-top' });
    top.appendChild(seg); top.appendChild(lab);

    var call = h('div', { 'class': 'dbg-call' });
    var ctrl = h('div', { 'class': 'dbg-ctrl' });
    var bRestart = h('button', { type: 'button' }, '⟲ Restart');
    var bBack = h('button', { type: 'button' }, '◀ Back');
    var bStep = h('button', { type: 'button', 'class': 'dbg-step' }, 'Step ▶');
    var bCont = h('button', { type: 'button', title: 'Run to the next breakpoint, or to the end' }, 'Continue ⏭');
    var count = h('span', { 'class': 'dbg-count', 'aria-live': 'polite' });
    [bRestart, bBack, bStep, bCont, count].forEach(function (x) { ctrl.appendChild(x); });
    bRestart.addEventListener('click', function () { go(0); });
    bBack.addEventListener('click', function () { go(k - 1); });
    bStep.addEventListener('click', function () { go(k + 1); });
    bCont.addEventListener('click', function () {
      for (var j = k + 1; j < tr.stops.length; j++) if (bps[tr.meta[tr.stops[j].id].line]) return go(j);
      go(tr.stops.length - 1);
    });

    var say = h('p', { 'class': 'dbg-say', 'aria-live': 'polite' });
    var codeBox = h('div', { 'class': 'dbg-code', role: 'list', 'aria-label': 'Code' });
    var locals = h('div', { 'class': 'dbg-locals' });
    var cons = h('div', { 'class': 'dbg-console' });
    var side = h('div', { 'class': 'dbg-side' });
    side.appendChild(locals); side.appendChild(cons);
    var main = h('div', { 'class': 'dbg-main' });
    main.appendChild(codeBox); main.appendChild(side);
    var done = h('p', { 'class': 'dbg-done', hidden: '' });
    var result = h('p', { 'class': 'dbg-result' });
    [top, call, ctrl, say, main, done, result].forEach(function (x) { el.appendChild(x); });
    el.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'SELECT') return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(k + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(k - 1); }
    });

    var rows = [];
    function load(at) {
      var prog = o.programs[progIdx], inp = o.inputs[inIdx];
      [].forEach.call(seg.children, function (b, i) { b.setAttribute('aria-pressed', String(i === progIdx)); });
      tr = trace(prog, inp, o.watch);
      call.innerHTML = '<code>' + esc(inp.call.replace(/\.\w+\(/, '.' + (prog.method || 'myReduce') + '(')) + '</code>' +
        (o.defs ? '<span class="dbg-defs">' + esc(o.defs) + '</span>' : '');
      codeBox.innerHTML = '';
      rows = prog.code.split('\n').map(function (ln, i) {
        var r = h('div', { 'class': 'dbg-ln' + (bps[i + 1] ? ' is-bp' : ''), role: 'listitem' });
        var bp = h('button', { type: 'button', 'class': 'dbg-bp', 'aria-label': 'Breakpoint on line ' + (i + 1), title: 'Click to set a breakpoint' }, String(i + 1));
        bp.addEventListener('click', function () { bps[i + 1] = !bps[i + 1]; r.classList.toggle('is-bp', !!bps[i + 1]); });
        r.appendChild(bp);
        r.appendChild(h('span', { 'class': 'dbg-mark' }));
        r.appendChild(h('code', null, esc(ln) || ' '));
        codeBox.appendChild(r);
        return r;
      });
      var others = (o.compare ? o.compare(inp) : []).map(function (pair) {
        var t; try { t = fmt(pair[1]()); } catch (e) { t = e.name + ': ' + e.message; }
        return esc(pair[0]) + ' → ' + c(t);
      });
      var mine = o.programs.map(function (p) { var r = trace(p, inp, o.watch).result; return esc(p.label) + ' → ' + c(r.text); });
      result.innerHTML = '<b>This input gives:</b> ' + mine.concat(others).join(' · ');
      go(at);
    }
    function go(n) {
      k = Math.max(0, Math.min(n, tr.stops.length - 1));
      var st = tr.stops[k], m = tr.meta[st.id], prev = k ? tr.stops[k - 1].locals : null;
      var next = tr.stops[k + 1] ? tr.meta[tr.stops[k + 1].id].line : null;
      // Lines a false `if` skipped, until something runs them later.
      var skip = {};
      for (var j = 0; j <= k; j++) {
        var mj = tr.meta[tr.stops[j].id];
        delete skip[mj.line];
        if (mj.kind === 'if') {
          var branch = tr.stops[j].value ? mj.node.alternate : mj.node.consequent;
          if (branch) for (var L = branch.loc.start.line; L <= branch.loc.end.line; L++) if (L !== mj.line) skip[L] = true;
        }
      }
      rows.forEach(function (r, i) {
        var line = i + 1;
        r.classList.toggle('is-cur', line === m.line);
        r.classList.toggle('is-skip', !!skip[line] && line !== m.line);
        r.children[1].textContent = line === m.line ? '▶' : (line === next && k < tr.stops.length - 1 ? '→' : '');
        r.title = skip[line] ? 'Skipped: the condition above chose the other branch' : '';
      });
      say.innerHTML = explain(tr, k, o.programs[progIdx]);
      count.textContent = 'Step ' + (k + 1) + ' of ' + tr.stops.length;
      var t = '<h4>Variables</h4><table>';
      tr.keys.forEach(function (key) {
        var v = st.locals[key], was = prev ? prev[key] : undefined, changed = prev && v !== was;
        t += '<tr' + (changed ? ' class="is-new"' : '') + '><td>' + esc(key) + '</td><td>' +
          (v == null ? '<span class="dbg-none">not created yet</span>' : esc(v)) +
          (changed && was != null ? '<span class="dbg-was">was ' + esc(was) + '</span>' : '') + '</td></tr>';
      });
      locals.innerHTML = t + '</table>';
      var logs = tr.logs.slice(0, st.logs);
      cons.innerHTML = logs.length ? '<h4>Console</h4>' + logs.map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('') : '';
      var last = k === tr.stops.length - 1;
      done.hidden = !last;
      if (last) {
        done.className = 'dbg-done ' + (tr.result.ok ? 'ok' : 'err');
        done.innerHTML = tr.result.ok ? 'Done. It returned ' + c(tr.result.text) + '.' : 'Done. It threw ' + c(tr.result.text) + '.';
      }
      bBack.disabled = bRestart.disabled = k === 0;
      bStep.disabled = bCont.disabled = last;
    }
    load(START);
    return { go: go, state: function () { return { k: k, total: tr.stops.length, program: o.programs[progIdx].key, input: inIdx }; } };
  }

  global.WBDebug = { mount: mount, trace: trace, explain: explain, instrument: instrument, fmt: fmt };
})(typeof window !== 'undefined' ? window : globalThis);
