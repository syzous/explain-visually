/*
 * whiteboard-kit.js — hand-drawn whiteboard primitives on SVG, built on rough.js.
 *
 * Load rough.js first (global `rough`), then this file, then call:
 *   WB.board(svgElement, (b) => { b.box(...); b.arrow(...); ... }, { seed: 3 });
 * Boards redraw themselves when the page theme changes, so colours always come
 * from the CSS tokens below (--wb-*), never from literals.
 *
 * Required CSS tokens (define light values on :root, redefine for dark):
 *   --wb-paper --wb-paper-2 --wb-ink --wb-muted
 *   --wb-blue --wb-green --wb-orange --wb-purple --wb-red --wb-teal --wb-yellow
 *   and a "-soft" fill for each colour (e.g. --wb-blue-soft).
 * Fonts: --wb-hand (labels), --wb-title (headings), --wb-mono (code).
 *
 * Animation (all optional):
 *   b.step(n, 'caption')      everything drawn after this belongs to step n and
 *                             appears (drawn stroke by stroke) when the board
 *                             reaches step n. Drawing before the first step()
 *                             is the always-visible base layer.
 *   b.step(n, 'cap', {until: m})  shown from step n, removed at step m — use a
 *                             pair of these to show a value or part changing.
 *   b.base()                  go back to drawing on the base layer.
 *   b.token(arrowOrPath, o)   a dot or labelled pill that travels along an arrow
 *                             (arrow() returns the path) while its step is the
 *                             current one. o: label, icon, color, dur, delay,
 *                             always (keep looping after its step). Tokens are
 *                             hidden in static mode, so never put information
 *                             only on a token.
 *   b.pulse(cx, cy, d, o)     a ring that breathes around the thing the current
 *                             step is about.
 *   WB.board(svg, fn, {seed, dim}) adds a player under the board (‹ › play and
 *                             numbered step dots with the step caption) when the
 *                             board has steps, and autoplays once when the
 *                             board scrolls into view. dim (default true) fades
 *                             earlier steps while building; the last step shows
 *                             everything at full strength.
 *   WB.revealFrames('.frame') slides frames in as they scroll into view.
 *
 * Code that runs (pair with step(n, cap, {until: n + 1}) for the moving parts):
 *   b.codeStep(x, y, w, lines, {sayAt}) → h; h.mark(k, {say}) highlight line k
 *                                         and rewrite it with values in a box.
 *   b.watch(x, y, w, cols) → h; h.set({i: '1', acc: '3'})  variables panel.
 *   b.trace(x, y, cols, o) → h; h.row(cells)               next loop pass row.
 *   b.cells(x, y, vals, o) → h; h.point(k, 'i = 1')        pointer over cell k.
 *   WB.HOLE                                                an empty array slot.
 *   URL #static  → every board at its last step, no motion (for screenshots).
 *   URL #step=N  → every board frozen at step N.
 *   prefers-reduced-motion → boards start complete; steps change instantly.
 */
(function (global) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var boards = [];
  var HOLE = {};

  function token(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  function col(c) {
    if (!c) return token('--wb-ink');
    if (c.charAt(0) === '#' || c.indexOf('rgb') === 0) return c;
    return token('--wb-' + c) || c;
  }
  function soft(c) {
    return token('--wb-' + (c || 'ink') + '-soft') || token('--wb-paper-2');
  }

  function Board(svg, seed, entry) {
    this.svg = svg;
    this.root = svg;
    this.rc = rough.svg(svg);
    this.seed = seed || 7;
    this.entry = entry;
    this.curStep = 0;
  }
  var P = Board.prototype;

  P.next = function () {
    this.seed = (this.seed * 9301 + 49297) % 233280 || 1;
    return this.seed;
  };
  P.opts = function (o) {
    o = o || {};
    var r = {
      roughness: o.roughness != null ? o.roughness : 1.2,
      bowing: o.bowing != null ? o.bowing : 1,
      strokeWidth: o.strokeWidth != null ? o.strokeWidth : 2,
      stroke: col(o.color || 'ink'),
      seed: this.next()
    };
    if (o.dashed) r.strokeLineDash = [9, 7];
    if (o.fill) {
      r.fill = o.fill === 'soft' ? soft(o.color) : col(o.fill);
      r.fillStyle = o.fillStyle || 'solid';
      r.hachureGap = o.hachureGap || 7;
      r.fillWeight = 1.3;
    }
    return r;
  };
  P.add = function (node, parent) {
    (parent || this.svg).appendChild(node);
    return node;
  };
  P.el = function (tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    return n;
  };

  /* ---------- text ---------- */
  // o: size, color, anchor ('middle'|'start'|'end'), weight, font ('hand'|'title'|'mono'), bg (true → paper backing)
  P.text = function (x, y, str, o) {
    o = o || {};
    var size = o.size || 20;
    var font = o.font || 'hand';
    var t = this.el('text', {
      x: x, y: y,
      'text-anchor': o.anchor || 'middle',
      'font-size': size,
      'font-weight': o.weight || (font === 'title' ? 700 : 400),
      fill: col(o.color || 'ink'),
      'class': 'wb-' + font
    });
    String(str).split('\n').forEach(function (line, i) {
      var ts = document.createElementNS(NS, 'tspan');
      ts.setAttribute('x', x);
      ts.setAttribute('dy', i ? size * 1.18 : 0);
      ts.textContent = line;
      t.appendChild(ts);
    });
    this.add(t);
    if (o.bg) {
      var bb = t.getBBox();
      var pad = 4;
      var r = this.el('rect', {
        x: bb.x - pad, y: bb.y - pad / 2, width: bb.width + pad * 2, height: bb.height + pad,
        rx: 4, fill: token('--wb-paper')
      });
      this.svg.insertBefore(r, t);
    }
    return t;
  };
  P.title = function (x, y, str, o) {
    o = o || {};
    var t = this.text(x, y, str, { size: o.size || 30, font: 'title', color: o.color || 'ink', anchor: o.anchor || 'middle' });
    var bb = t.getBBox();
    this.add(this.rc.line(bb.x, bb.y + bb.height + 3, bb.x + bb.width, bb.y + bb.height + 1, this.opts({ color: o.underline || 'blue', strokeWidth: 3 })));
    return t;
  };

  /* ---------- shapes ---------- */
  // Rounded hand-drawn box. o: color, fill ('soft' default), label, sub, mono, icon, iconSize, align ('top'|'center')
  P.box = function (x, y, w, h, o) {
    o = o || {};
    var c = o.color || 'ink';
    var r = Math.min(14, h / 4);
    var d = 'M' + (x + r) + ' ' + y + ' H' + (x + w - r) + ' Q' + (x + w) + ' ' + y + ' ' + (x + w) + ' ' + (y + r) +
      ' V' + (y + h - r) + ' Q' + (x + w) + ' ' + (y + h) + ' ' + (x + w - r) + ' ' + (y + h) +
      ' H' + (x + r) + ' Q' + x + ' ' + (y + h) + ' ' + x + ' ' + (y + h - r) + ' V' + (y + r) + ' Q' + x + ' ' + y + ' ' + (x + r) + ' ' + y + ' Z';
    this.add(this.rc.path(d, this.opts({ color: c, fill: o.fill === false ? null : (o.fill || 'soft'), fillStyle: o.fillStyle, strokeWidth: o.strokeWidth, dashed: o.dashed })));
    var cx = x + w / 2;
    var ty = o.align === 'center' ? y + h / 2 - ((o.sub ? 1 : 0) + (o.mono ? 1 : 0)) * 10 + 6 : y + 30;
    if (o.icon) {
      var s = o.iconSize || 40;
      this.icon(o.icon, cx, y + 12 + s / 2, s, { color: c });
      ty = y + 24 + s + 16;
    }
    if (o.label) { this.text(cx, ty, o.label, { size: o.labelSize || 22, color: o.labelColor || 'ink', weight: 700 }); ty += (o.labelSize || 22) * 0.95 * String(o.label).split('\n').length; }
    if (o.sub) { this.text(cx, ty, o.sub, { size: o.subSize || 17, color: 'muted' }); ty += 21 * String(o.sub).split('\n').length; }
    if (o.mono) { this.text(cx, ty + 2, o.mono, { size: o.monoSize || 13, font: 'mono', color: o.monoColor || 'ink' }); }
    return { x: x, y: y, w: w, h: h, cx: cx, cy: y + h / 2, right: x + w, bottom: y + h };
  };
  P.line = function (x1, y1, x2, y2, o) { return this.add(this.rc.line(x1, y1, x2, y2, this.opts(o))); };
  P.circle = function (cx, cy, d, o) { return this.add(this.rc.circle(cx, cy, d, this.opts(o))); };
  P.ellipse = function (cx, cy, w, h, o) { return this.add(this.rc.ellipse(cx, cy, w, h, this.opts(o))); };
  P.rect = function (x, y, w, h, o) { return this.add(this.rc.rectangle(x, y, w, h, this.opts(o))); };
  P.path = function (d, o) { return this.add(this.rc.path(d, this.opts(o))); };
  P.polygon = function (pts, o) { return this.add(this.rc.polygon(pts, this.opts(o))); };

  /* ---------- connectors ---------- */
  // Curved arrow with a label at its middle. o: color, curve (px, + bends left of travel), dashed, label, labelSize, labelDx, labelDy, both (head at both ends), width
  P.arrow = function (x1, y1, x2, y2, o) {
    o = o || {};
    var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len, curve = o.curve || 0;
    var qx = mx + nx * curve, qy = my + ny * curve;
    var opts = { color: o.color || 'ink', strokeWidth: o.width || 2.2, dashed: o.dashed, roughness: 1 };
    this.path('M' + x1 + ' ' + y1 + ' Q' + qx + ' ' + qy + ' ' + x2 + ' ' + y2, opts);
    this.head(qx, qy, x2, y2, opts);
    if (o.both) this.head(qx, qy, x1, y1, opts);
    if (o.label) {
      var lx = 0.25 * x1 + 0.5 * qx + 0.25 * x2 + (o.labelDx || 0);
      var ly = 0.25 * y1 + 0.5 * qy + 0.25 * y2 + (o.labelDy != null ? o.labelDy : -8);
      this.text(lx, ly, o.label, { size: o.labelSize || 17, color: o.labelColor || o.color || 'ink', bg: true, font: o.labelFont || 'hand' });
    }
    return { d: 'M' + x1 + ' ' + y1 + ' Q' + qx + ' ' + qy + ' ' + x2 + ' ' + y2, color: o.color || 'ink' };
  };
  P.head = function (fx, fy, x, y, opts) {
    var a = Math.atan2(y - fy, x - fx), s = 13;
    var p1 = [x - s * Math.cos(a - 0.45), y - s * Math.sin(a - 0.45)];
    var p2 = [x - s * Math.cos(a + 0.45), y - s * Math.sin(a + 0.45)];
    this.polygon([[x, y], p1, p2], { color: opts.color, fill: opts.color, strokeWidth: 1.5, roughness: 0.6 });
  };

  /* ---------- annotations ---------- */
  P.badge = function (n, cx, cy, o) {
    o = o || {};
    var c = o.color || 'blue';
    this.circle(cx, cy, o.size || 36, { color: c, fill: c, roughness: 0.8 });
    this.text(cx, cy + 7, String(n), { size: o.textSize || 20, color: 'paper', weight: 700, font: 'title' });
  };
  // Sticky note (rotated slightly). o: title, body, color ('yellow' default), rotate
  P.note = function (x, y, w, h, o) {
    o = o || {};
    var g = this.el('g', { transform: 'rotate(' + (o.rotate != null ? o.rotate : -2) + ' ' + (x + w / 2) + ' ' + (y + h / 2) + ')' });
    this.add(g);
    var keep = this.svg; this.svg = g;
    this.rect(x, y, w, h, { color: o.color || 'yellow', fill: 'soft', roughness: 0.9 });
    var ty = y + 30;
    if (o.title) { this.text(x + 16, ty, o.title, { size: 21, weight: 700, anchor: 'start' }); ty += 28; }
    if (o.body) this.text(x + 16, ty, o.body, { size: o.bodySize || 17, anchor: 'start' });
    this.svg = keep;
  };
  // Speech-bubble callout pointing at (tx, ty). o: color, size
  P.callout = function (x, y, str, tx, ty, o) {
    o = o || {};
    var c = o.color || 'red';
    var t = this.text(x, y, str, { size: o.size || 18, color: c, weight: 700 });
    var bb = t.getBBox();
    this.ellipse(bb.x + bb.width / 2, bb.y + bb.height / 2, bb.width + 34, bb.height + 22, { color: c, strokeWidth: 1.6 });
    if (tx != null) this.arrow(bb.x + bb.width / 2, bb.y + bb.height + 10, tx, ty, { color: c, curve: o.curve || 20, width: 1.6 });
  };
  // Code strip: a dark-ish card with monospace lines.
  P.code = function (x, y, w, lines, o) {
    o = o || {};
    var lh = o.lineHeight || 19;
    var h = lines.length * lh + 18;
    this.rect(x, y, w, h, { color: o.color || 'muted', fill: 'paper-2', strokeWidth: 1.4, roughness: 0.7 });
    var self = this;
    lines.forEach(function (ln, i) {
      self.text(x + 12, y + 22 + i * lh, ln, { size: o.size || 13, font: 'mono', anchor: 'start', color: o.textColor || 'ink' });
    });
    return { x: x, y: y, w: w, h: h, bottom: y + h };
  };
  P.legend = function (x, y, items) {
    var self = this;
    items.forEach(function (it, i) {
      var yy = y + i * 28;
      if (it.dashed) self.line(x, yy, x + 36, yy, { color: it.color, dashed: true, strokeWidth: 2.4 });
      else self.rect(x, yy - 9, 30, 18, { color: it.color, fill: 'soft', roughness: 0.6 });
      self.text(x + 46, yy + 6, it.label, { size: 17, anchor: 'start' });
    });
  };
  P.cross = function (cx, cy, s, o) {
    o = o || {};
    this.line(cx - s, cy - s, cx + s, cy + s, { color: o.color || 'red', strokeWidth: 4 });
    this.line(cx + s, cy - s, cx - s, cy + s, { color: o.color || 'red', strokeWidth: 4 });
  };
  P.tick = function (cx, cy, s, o) {
    this.path('M' + (cx - s) + ' ' + cy + ' L' + (cx - s * 0.3) + ' ' + (cy + s * 0.7) + ' L' + (cx + s) + ' ' + (cy - s * 0.8), { color: (o && o.color) || 'green', strokeWidth: 4 });
  };

  /* ---------- code that runs ---------- */
  // Code card for stepping through code line by line (lines numbered from 0).
  // The code text sits above every step, so highlights never cover it.
  //   h.mark(k, o)  highlight line k in the current step, with a ▶ in the gutter.
  //                 o: to (last line of a range), color ('yellow'), note (short
  //                 text right of the card), noteColor, noteSize, say (lines:
  //                 the running line rewritten with its values, drawn in a box
  //                 at the codeStep's o.sayAt {x, y, w} with an arrow from the line).
  //   h.lineY(k) baseline of line k · h.mid(k) its vertical centre.
  P.codeStep = function (x, y, w, lines, o) {
    o = o || {};
    var self = this, lh = o.lineHeight || 26, size = o.size || 15, gut = 30;
    var h = lines.length * lh + 16;
    this.rect(x, y, w, h, { color: o.color || 'muted', fill: 'paper-2', strokeWidth: 1.4, roughness: 0.7 });
    if (!this.topLayer) this.topLayer = this.el('g', { 'class': 'wb-top' });
    function top(k) { return y + 8 + k * lh; }
    function base(k) { return top(k) + lh * 0.68; }
    var keep = this.svg; this.svg = this.topLayer;
    lines.forEach(function (ln, k) {
      self.text(x + gut + 6, base(k), ln, { size: size, font: 'mono', anchor: 'start' });
    });
    this.svg = keep;
    return {
      x: x, y: y, w: w, h: h, right: x + w, bottom: y + h, lineY: base,
      mid: function (k) { return top(k) + lh / 2; },
      mark: function (k, mo) {
        mo = mo || {};
        var to = mo.to != null ? mo.to : k, c = mo.color || 'yellow';
        self.add(self.el('rect', { x: x + gut, y: top(k) + 1, width: w - gut - 6, height: (to - k + 1) * lh - 2, rx: 5,
          fill: soft(c), stroke: col(c), 'stroke-width': 1.6 }));
        var m = top(k) + lh / 2;
        self.polygon([[x + 9, m - 7], [x + 21, m], [x + 9, m + 7]], { color: c, fill: c, strokeWidth: 1.2, roughness: 0.4 });
        if (mo.note) self.text(x + w + 14, base(k), mo.note, { size: mo.noteSize || 17, color: mo.noteColor || c, anchor: 'start' });
        if (mo.say && o.sayAt) {
          var at = o.sayAt;
          self.arrow(x + w - 2, m, at.x - 6, at.y + 18, { color: c === 'yellow' ? 'ink' : c, width: 1.6 });
          self.code(at.x, at.y, at.w, mo.say, { size: at.size || 14, lineHeight: 20, color: c === 'yellow' ? 'muted' : c });
        }
      }
    };
  };
  // Variables panel: every name from the code with its value at this step.
  // cols: columns of names, e.g. [['this', 'len'], ['i', 'acc']]. h.set(values)
  // draws all names in the current step; names left out keep their last value,
  // and a value that differs from the last set() is highlighted. Call set()
  // inside step(n, cap, {until: n + 1}) so each step shows only its own values.
  P.watch = function (x, y, w, cols, o) {
    o = o || {};
    var self = this, size = o.size || 14, rh = o.rowHeight || 28, cw = size * 0.6;
    var colW = o.colWidths || cols.map(function () { return w / cols.length; });
    var rows = Math.max.apply(null, cols.map(function (c) { return c.length; }));
    var h = 34 + rows * rh;
    this.rect(x, y, w, h, { color: 'muted', fill: 'paper', strokeWidth: 1.4, roughness: 0.7 });
    this.text(x + 12, y + 22, o.title || 'variables right now', { size: 16, color: 'muted', anchor: 'start', weight: 700 });
    var last = {}, state = {};
    return {
      x: x, y: y, w: w, h: h, bottom: y + h,
      set: function (vals) {
        var changed = {};
        for (var k in vals) { if (state[k] !== vals[k]) changed[k] = k in last || k in state; state[k] = vals[k]; }
        var cx = x + 14;
        cols.forEach(function (names, ci) {
          names.forEach(function (name, ri) {
            if (!(name in state)) return;
            var ty = y + 34 + ri * rh + rh * 0.62, vx = cx + (name.length + 3.5) * cw, v = String(state[name]);
            self.text(cx, ty, name + ' =', { size: size, font: 'mono', anchor: 'start', color: 'muted' });
            if (changed[name]) {
              self.add(self.el('rect', { x: vx - 4, y: ty - size + 1, width: v.length * cw + 8, height: size + 7, rx: 4,
                fill: soft('yellow'), stroke: col('yellow'), 'stroke-width': 1.2 }));
            }
            self.text(vx, ty, v, { size: size, font: 'mono', anchor: 'start', weight: changed[name] ? 700 : 400 });
          });
          cx += colW[ci];
        });
        last = Object.assign({}, state);
      }
    };
  };
  // Trace table: one row per pass of a loop. cols: [{ label, w }]. Draws the
  // header now; h.row(cells, o) draws the next row in the current step.
  // cells: strings or { text, color, bold, font }; o: color, bold (whole row).
  P.trace = function (x, y, cols, o) {
    o = o || {};
    var self = this, rh = o.rowHeight || 36, size = o.size || 16, n = 0, xs = [], w = 0;
    cols.forEach(function (c) { xs.push(x + w); w += c.w; });
    cols.forEach(function (c, k) { self.text(xs[k] + c.w / 2, y + 22, c.label, { size: 17, weight: 700, color: 'muted' }); });
    this.line(x, y + 34, x + w, y + 34, { color: 'muted', strokeWidth: 1.6, roughness: 0.6 });
    return {
      x: x, y: y, w: w, right: x + w,
      rowY: function (k) { return y + 34 + k * rh; },
      bottom: function () { return y + 34 + n * rh; },
      row: function (cells, ro) {
        ro = ro || {};
        var t0 = y + 34 + n * rh;
        n++;
        cells.forEach(function (cell, k) {
          if (cell == null || cell === '') return;
          var t = typeof cell === 'object' ? cell : { text: cell };
          self.text(xs[k] + cols[k].w / 2, t0 + rh * 0.66, t.text, { size: t.size || size, font: t.font || 'mono',
            color: t.color || ro.color || 'ink', weight: (t.bold || ro.bold) ? 700 : 400 });
        });
        self.line(x, t0 + rh, x + w, t0 + rh, { color: 'muted', strokeWidth: 1, dashed: true, roughness: 0.4 });
        return t0;
      }
    };
  };
  // Array strip: one cell per index; WB.HOLE marks an empty slot (dashed, blank).
  //   h.point(k, label, o)  an "i" pointer above cell k (k may be past the end)
  //                         in the current step. o: color ('blue').
  //   h.cx(k) centre x of cell k.
  P.cells = function (x, y, vals, o) {
    o = o || {};
    var self = this, cw = o.cell || 64, gap = o.gap || 14, ch = o.h || 54;
    function cx(k) { return x + k * (cw + gap) + cw / 2; }
    vals.forEach(function (v, k) {
      var hole = v === HOLE;
      self.box(cx(k) - cw / 2, y, cw, ch, { color: o.color || 'orange', dashed: hole, fill: hole ? false : 'soft' });
      if (!hole) self.text(cx(k), y + ch / 2 + 9, String(v), { size: o.size || 24, font: 'title' });
      self.text(cx(k), y + ch + 22, '[' + k + ']' + (hole ? ' hole' : ''), { size: 14, color: 'muted' });
    });
    return {
      cx: cx, top: y, bottom: y + ch + 30,
      point: function (k, label, po) {
        po = po || {};
        var c = po.color || 'blue', X = cx(k);
        self.text(X, y - 32, label || 'i', { size: 17, font: 'mono', weight: 600, color: c });
        self.arrow(X, y - 26, X, y - 5, { color: c, width: 2 });
      }
    };
  };

  /* ---------- animation ---------- */
  // Start drawing into step n. o: until (step at which this group is removed).
  P.step = function (n, caption, o) {
    o = o || {};
    var g = this.el('g', { 'class': 'wb-step', 'data-step': n });
    this.root.appendChild(g);
    this.svg = g;
    this.curStep = n;
    this.entry.groups.push({ g: g, step: n, until: o.until != null ? o.until : null });
    if (caption) this.entry.captions[n] = caption;
    if (n > this.entry.max) this.entry.max = n;
    return g;
  };
  P.base = function () { this.svg = this.root; this.curStep = 0; };
  // Something travelling along a path. path: the object arrow() returns, an SVG
  // path string, or a list of [x, y] points.
  P.token = function (path, o) {
    o = o || {};
    var d = typeof path === 'string' ? path : path.d ? path.d :
      path.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ');
    var c = o.color || (path && path.color) || 'ink';
    if (!this.tokLayer) { this.tokLayer = this.el('g', { 'class': 'wb-tokens' }); this.root.appendChild(this.tokLayer); }
    var ref = this.el('path', { d: d, fill: 'none', stroke: 'none' });
    this.tokLayer.appendChild(ref);
    var g = this.el('g', { 'class': 'wb-token', visibility: 'hidden' });
    this.tokLayer.appendChild(g);
    var keep = this.svg; this.svg = g;
    if (o.icon) this.icon(o.icon, 0, 0, o.iconSize || 28, { color: c });
    if (o.label) {
      var t = this.text(o.icon ? 20 : 0, 5, o.label, { size: o.size || 14, font: o.font || 'mono', weight: 600, anchor: o.icon ? 'start' : 'middle' });
      var bb = t.getBBox();
      var pill = this.el('rect', { x: bb.x - 8, y: bb.y - 4, width: bb.width + 16, height: bb.height + 8, rx: (bb.height + 8) / 2,
        fill: soft(c), stroke: col(c), 'stroke-width': 1.8 });
      g.insertBefore(pill, t);
    } else if (!o.icon) {
      this.circle(0, 0, o.size || 16, { color: c, fill: c, roughness: 0.5 });
    }
    this.svg = keep;
    this.entry.tokens.push({ g: g, path: ref, step: this.curStep, dur: o.dur || 1600, delay: o.delay || 0,
      gap: o.gap != null ? o.gap : 500, always: !!o.always, t0: null });
    return g;
  };
  // A ring that breathes around (cx, cy) while its step is the current one.
  P.pulse = function (cx, cy, d, o) {
    o = o || {};
    var g = this.el('g', { 'class': 'wb-pulse' });
    this.add(g);
    var keep = this.svg; this.svg = g;
    this.ellipse(cx, cy, d, o.h || d, { color: o.color || 'red', strokeWidth: 3, roughness: 0.8 });
    this.svg = keep;
    this.entry.pulses.push({ g: g, step: this.curStep, anim: null });
    return g;
  };

  /* ---------- icons (centred on cx, cy; s = size) ---------- */
  P.icon = function (name, cx, cy, s, o) {
    o = o || {};
    var c = o.color || 'ink', h = s / 2, self = this;
    var st = { color: c, strokeWidth: 2 };
    var fill = { color: c, fill: 'soft', strokeWidth: 2 };
    switch (name) {
      case 'phone':
        this.box(cx - h * 0.62, cy - h, s * 0.62, s, { color: c, fill: 'soft' });
        this.line(cx - h * 0.18, cy - h + 8, cx + h * 0.18, cy - h + 8, st);
        this.circle(cx, cy + h - 9, 7, st);
        break;
      case 'server':
        for (var i = 0; i < 3; i++) {
          var yy = cy - h + i * (s / 3);
          this.rect(cx - h, yy, s, s / 3 - 4, fill);
          this.circle(cx - h + 10, yy + (s / 3 - 4) / 2, 5, { color: c, fill: c });
          this.line(cx, yy + (s / 3 - 4) / 2, cx + h - 8, yy + (s / 3 - 4) / 2, st);
        }
        break;
      case 'files':
        this.rect(cx - h + 10, cy - h, s * 0.7, s * 0.82, fill);
        this.rect(cx - h + 5, cy - h + 5, s * 0.7, s * 0.82, fill);
        this.rect(cx - h, cy - h + 10, s * 0.7, s * 0.82, { color: c, fill: 'paper', strokeWidth: 2 });
        for (var j = 0; j < 3; j++) this.line(cx - h + 7, cy - h + 24 + j * 9, cx - h + s * 0.62, cy - h + 24 + j * 9, { color: c, strokeWidth: 1.4 });
        break;
      case 'gear':
        for (var k = 0; k < 8; k++) {
          var a = k * Math.PI / 4;
          this.line(cx + Math.cos(a) * h * 0.62, cy + Math.sin(a) * h * 0.62, cx + Math.cos(a) * h, cy + Math.sin(a) * h, { color: c, strokeWidth: 6, roughness: 0.4 });
        }
        this.circle(cx, cy, s * 0.72, fill);
        this.circle(cx, cy, s * 0.26, st);
        break;
      case 'db':
        this.path('M' + (cx - h) + ' ' + (cy - h * 0.7) + ' V' + (cy + h * 0.7) + ' Q' + cx + ' ' + (cy + h * 1.1) + ' ' + (cx + h) + ' ' + (cy + h * 0.7) + ' V' + (cy - h * 0.7), fill);
        this.ellipse(cx, cy - h * 0.7, s, s * 0.34, { color: c, fill: 'soft', strokeWidth: 2 });
        this.path('M' + (cx - h) + ' ' + cy + ' Q' + cx + ' ' + (cy + h * 0.4) + ' ' + (cx + h) + ' ' + cy, st);
        break;
      case 'eye':
        this.path('M' + (cx - h) + ' ' + cy + ' Q' + cx + ' ' + (cy - h * 1.05) + ' ' + (cx + h) + ' ' + cy + ' Q' + cx + ' ' + (cy + h * 1.05) + ' ' + (cx - h) + ' ' + cy + ' Z', fill);
        this.circle(cx, cy, s * 0.36, { color: c, fill: c });
        this.circle(cx + s * 0.06, cy - s * 0.06, s * 0.1, { color: 'paper', fill: 'paper', strokeWidth: 1 });
        break;
      case 'terminal':
        this.rect(cx - h, cy - h * 0.75, s, s * 0.75, { color: c, fill: 'soft', strokeWidth: 2 });
        this.text(cx - h + 8, cy + s * 0.12, '>_', { size: s * 0.38, font: 'mono', anchor: 'start', color: c, weight: 700 });
        break;
      case 'person':
        this.circle(cx, cy - h * 0.45, s * 0.42, fill);
        this.path('M' + (cx - h * 0.8) + ' ' + (cy + h) + ' Q' + (cx - h * 0.8) + ' ' + (cy + h * 0.1) + ' ' + cx + ' ' + (cy + h * 0.1) + ' Q' + (cx + h * 0.8) + ' ' + (cy + h * 0.1) + ' ' + (cx + h * 0.8) + ' ' + (cy + h), fill);
        break;
      case 'cloud':
        this.path('M' + (cx - h) + ' ' + (cy + h * 0.4) + ' Q' + (cx - h * 1.2) + ' ' + (cy - h * 0.2) + ' ' + (cx - h * 0.5) + ' ' + (cy - h * 0.25) +
          ' Q' + (cx - h * 0.3) + ' ' + (cy - h * 0.9) + ' ' + (cx + h * 0.2) + ' ' + (cy - h * 0.55) + ' Q' + (cx + h * 0.9) + ' ' + (cy - h * 0.7) + ' ' + (cx + h * 0.8) + ' ' + (cy - h * 0.05) +
          ' Q' + (cx + h * 1.25) + ' ' + (cy + h * 0.1) + ' ' + (cx + h * 0.9) + ' ' + (cy + h * 0.4) + ' Z', fill);
        break;
      case 'bolt':
        this.polygon([[cx + h * 0.15, cy - h], [cx - h * 0.55, cy + h * 0.1], [cx - h * 0.05, cy + h * 0.1], [cx - h * 0.2, cy + h], [cx + h * 0.55, cy - h * 0.15], [cx + h * 0.05, cy - h * 0.15]], { color: c, fill: c, strokeWidth: 1.6 });
        break;
      case 'warn':
        this.polygon([[cx, cy - h], [cx + h, cy + h * 0.8], [cx - h, cy + h * 0.8]], fill);
        this.text(cx, cy + h * 0.55, '!', { size: s * 0.6, color: c, weight: 700, font: 'title' });
        break;
      case 'package':
        this.rect(cx - h, cy - h * 0.6, s, s * 0.8, fill);
        this.line(cx - h, cy - h * 0.6, cx - h * 0.6, cy - h, st);
        this.line(cx + h, cy - h * 0.6, cx + h * 0.6, cy - h, st);
        this.line(cx - h * 0.6, cy - h, cx + h * 0.6, cy - h, st);
        this.line(cx, cy - h * 0.6, cx, cy + h * 0.4, { color: c, strokeWidth: 1.5, dashed: true });
        break;
      case 'search':
        this.circle(cx - h * 0.15, cy - h * 0.15, s * 0.62, fill);
        this.line(cx + h * 0.28, cy + h * 0.28, cx + h, cy + h, { color: c, strokeWidth: 6, roughness: 0.4 });
        break;
      case 'chip':
        this.rect(cx - h * 0.7, cy - h * 0.7, s * 0.7, s * 0.7, fill);
        for (var p = -1; p <= 1; p++) {
          this.line(cx + p * h * 0.35, cy - h * 0.7, cx + p * h * 0.35, cy - h, st);
          this.line(cx + p * h * 0.35, cy + h * 0.7, cx + p * h * 0.35, cy + h, st);
          this.line(cx - h * 0.7, cy + p * h * 0.35, cx - h, cy + p * h * 0.35, st);
          this.line(cx + h * 0.7, cy + p * h * 0.35, cx + h, cy + p * h * 0.35, st);
        }
        this.text(cx, cy + s * 0.1, 'JS', { size: s * 0.3, font: 'title', color: c });
        break;
      case 'book':
        this.rect(cx - h * 0.8, cy - h, s * 0.8, s, fill);
        this.line(cx - h * 0.8 + 9, cy - h, cx - h * 0.8 + 9, cy + h, st);
        for (var q = 0; q < 4; q++) this.line(cx - h * 0.8 + 18, cy - h + 12 + q * 10, cx + h * 0.8 - 8, cy - h + 12 + q * 10, { color: c, strokeWidth: 1.3 });
        break;
      case 'hammer':
        this.rect(cx - h, cy - h, s * 0.75, s * 0.32, { color: c, fill: c, strokeWidth: 1.6 });
        this.line(cx - h * 0.25, cy - h * 0.4, cx + h * 0.7, cy + h, { color: c, strokeWidth: 7, roughness: 0.4 });
        break;
      case 'check':
        this.circle(cx, cy, s, { color: c, fill: 'soft', strokeWidth: 2 });
        this.tick(cx, cy, s * 0.25, { color: c });
        break;
      default:
        this.circle(cx, cy, s, fill);
    }
  };

  /* ---------- lifecycle ---------- */
  var HASH = String((global.location && global.location.hash) || '');
  var STATIC = /(^#|&)static\b/.test(HASH);
  var FIXED = (HASH.match(/(?:^#|&)step=(\d+)/) || [])[1];
  var REDUCED = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var HAS_IO = 'IntersectionObserver' in global;
  var MOTION = !STATIC && FIXED == null && !REDUCED;
  var io = null, ticking = false;

  var CSS =
    'svg.wb-anim .wb-step{transition:opacity .45s ease,visibility .45s}' +
    'svg.wb-clickable{cursor:pointer}' +
    '.wb-player{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding:2px 2px 0;font-family:var(--wb-hand);color:var(--wb-ink)}' +
    '.wb-player button{font:inherit;font-size:1rem;line-height:1;min-width:34px;height:34px;padding:0 10px;border-radius:999px;' +
    'border:1.5px solid var(--wb-muted);background:var(--wb-paper);color:var(--wb-ink);cursor:pointer}' +
    '.wb-player button:hover{border-color:var(--wb-blue)}' +
    '.wb-player button:focus-visible{outline:2px solid var(--wb-blue);outline-offset:2px}' +
    '.wb-player .wb-play{font-family:var(--wb-title);font-weight:700;min-width:96px}' +
    '.wb-dots{display:flex;flex-wrap:wrap;gap:4px}' +
    '.wb-dots button{min-width:30px;height:30px;padding:0;font-family:var(--wb-title);font-size:.9rem}' +
    '.wb-dots button.wb-done{border-color:var(--wb-blue);color:var(--wb-blue)}' +
    '.wb-dots button[aria-current="step"]{background:var(--wb-blue);border-color:var(--wb-blue);color:var(--wb-paper)}' +
    '.wb-cap{flex:1 1 260px;font-size:1.12rem;min-height:1.5em}' +
    '.wb-cap b{font-family:var(--wb-title);color:var(--wb-blue);margin-right:8px}' +
    '.wb-reveal{opacity:0;transform:translateY(28px);transition:opacity .6s ease,transform .6s ease}' +
    '.wb-reveal.wb-in{opacity:1;transform:none}';
  function injectCss() {
    if (document.getElementById('wb-kit-css')) return;
    var s = document.createElement('style');
    s.id = 'wb-kit-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  function draw(entry) {
    var svg = entry.svg;
    finishReveals(entry);
    entry.pulses.forEach(function (p) { if (p.anim) p.anim.cancel(); });
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    entry.groups = []; entry.tokens = []; entry.pulses = []; entry.captions = {}; entry.max = 0;
    var b = new Board(svg, entry.seed, entry);
    try { entry.fn(b); } catch (e) { console.error('whiteboard draw failed', e); }
    if (b.topLayer) svg.appendChild(b.topLayer); // code text stays above its highlights
    if (b.tokLayer) svg.appendChild(b.tokLayer); // tokens ride on top of every step
    if (entry.cur == null) {
      if (FIXED != null) entry.cur = Math.min(+FIXED, entry.max);
      else entry.cur = MOTION && HAS_IO && entry.max ? 0 : entry.max;
    }
    if (entry.cur > entry.max) entry.cur = entry.max;
    if (entry.max && !entry.player) buildPlayer(entry);
    if (!entry.observed && io) { io.observe(svg); entry.observed = true; }
    if (entry.tokens.length && MOTION && !ticking) { ticking = true; global.requestAnimationFrame(tick); }
    show(entry, false);
  }
  function redrawAll() { boards.forEach(draw); }

  function show(entry, animate) {
    finishReveals(entry);
    var cur = entry.cur, building = entry.dim && cur < entry.max;
    entry.svg.classList.toggle('wb-anim', !!animate && MOTION);
    entry.groups.forEach(function (gr) {
      var on = gr.step <= cur && (gr.until == null || cur < gr.until);
      var was = gr.on;
      gr.on = on;
      gr.g.style.visibility = on ? '' : 'hidden';
      gr.g.style.opacity = !on ? '0' : building && gr.step < cur ? '0.35' : '';
      if (on && !was && animate) reveal(entry, gr.g);
    });
    entry.tokens.forEach(function (tk) { tk.t0 = null; });
    entry.pulses.forEach(function (p) {
      var now = !entry.max || p.step === cur;
      p.g.style.visibility = now ? '' : 'hidden';
      if (now && MOTION && !p.anim && p.g.animate) {
        p.g.style.transformBox = 'fill-box';
        p.g.style.transformOrigin = 'center';
        p.anim = p.g.animate([{ transform: 'scale(0.92)', opacity: 1 }, { transform: 'scale(1.12)', opacity: 0.3 }],
          { duration: 850, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      }
      if (!now && p.anim) { p.anim.cancel(); p.anim = null; }
    });
    updatePlayer(entry);
  }

  // Draw a newly shown step on stroke by stroke, then fade its words in.
  function reveal(entry, g) {
    if (!MOTION || !g.animate) return;
    entry.reveals.push(g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }));
    var paths = g.querySelectorAll('path'), n = 0;
    for (var i = 0; i < paths.length; i++) {
      var p = paths[i];
      if (p.getAttribute('stroke') === 'none' || p.getAttribute('stroke-dasharray') || !p.getTotalLength) continue;
      var len = p.getTotalLength();
      if (!len) continue;
      p.style.strokeDasharray = len;
      var a = p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
        { duration: Math.min(650, 180 + len), delay: Math.min(n++ * 22, 650), easing: 'ease-in-out', fill: 'backwards' });
      a.onfinish = a.oncancel = (function (p) { return function () { p.style.strokeDasharray = ''; }; })(p);
      entry.reveals.push(a);
    }
    var texts = g.querySelectorAll('text');
    for (var j = 0; j < texts.length; j++) {
      entry.reveals.push(texts[j].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: Math.min(220 + j * 30, 800), fill: 'backwards' }));
    }
  }
  function finishReveals(entry) {
    (entry.reveals || []).forEach(function (a) { try { a.finish(); } catch (e) { /* already done */ } });
    entry.reveals = [];
  }

  function ease(p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function tick(now) {
    boards.forEach(function (e) {
      e.tokens.forEach(function (tk) {
        var live = e.visible && (!e.max || tk.step === e.cur || (tk.always && tk.step <= e.cur));
        var t = now - (tk.t0 == null ? (tk.t0 = now) : tk.t0) - tk.delay - 450; // let the step draw first
        var p = t < 0 ? 2 : (t % (tk.dur + tk.gap)) / tk.dur;
        if (!live || p > 1) { tk.g.setAttribute('visibility', 'hidden'); return; }
        if (!tk.len) tk.len = tk.path.getTotalLength();
        var pt = tk.path.getPointAtLength(ease(p) * tk.len);
        tk.g.setAttribute('transform', 'translate(' + pt.x + ' ' + pt.y + ')');
        tk.g.setAttribute('visibility', 'visible');
        tk.g.style.opacity = p < 0.1 ? p / 0.1 : p > 0.9 ? (1 - p) / 0.1 : 1;
      });
    });
    global.requestAnimationFrame(tick);
  }

  /* ---------- player ---------- */
  function buildPlayer(entry) {
    injectCss();
    var host = entry.svg.parentNode;
    var bar = document.createElement('div');
    bar.className = 'wb-player';
    bar.innerHTML = '<button type="button" class="wb-prev" aria-label="Previous step">‹</button>' +
      '<button type="button" class="wb-play"></button>' +
      '<button type="button" class="wb-next" aria-label="Next step">›</button>' +
      '<span class="wb-dots"></span><span class="wb-cap" aria-live="polite"></span>';
    host.parentNode.insertBefore(bar, host.nextSibling);
    var dots = bar.querySelector('.wb-dots');
    for (var i = 1; i <= entry.max; i++) {
      var d = document.createElement('button');
      d.type = 'button';
      d.textContent = i;
      d.setAttribute('aria-label', 'Step ' + i + (entry.captions[i] ? ': ' + entry.captions[i] : ''));
      d.onclick = (function (n) { return function () { pause(entry); go(entry, n); }; })(i);
      dots.appendChild(d);
    }
    var next = function () { pause(entry); go(entry, entry.cur >= entry.max ? 1 : entry.cur + 1); };
    var prev = function () { pause(entry); go(entry, Math.max(0, entry.cur - 1)); };
    bar.querySelector('.wb-prev').onclick = prev;
    bar.querySelector('.wb-next').onclick = next;
    bar.querySelector('.wb-play').onclick = function () { if (entry.playing) pause(entry); else play(entry); };
    bar.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight') { next(); ev.preventDefault(); }
      if (ev.key === 'ArrowLeft') { prev(); ev.preventDefault(); }
    });
    entry.svg.classList.add('wb-clickable');
    entry.svg.addEventListener('click', next);
    entry.player = bar;
  }
  function updatePlayer(entry) {
    var bar = entry.player;
    if (!bar) return;
    var cur = entry.cur, max = entry.max;
    var dots = bar.querySelectorAll('.wb-dots button');
    for (var i = 0; i < dots.length; i++) {
      if (i + 1 === cur) dots[i].setAttribute('aria-current', 'step'); else dots[i].removeAttribute('aria-current');
      dots[i].classList.toggle('wb-done', i + 1 < cur);
    }
    bar.querySelector('.wb-play').textContent = entry.playing ? '❚❚ Pause' : cur >= max ? '↻ Replay' : '▶ Play';
    bar.querySelector('.wb-prev').disabled = cur <= 0;
    var cap = bar.querySelector('.wb-cap');
    cap.textContent = '';
    if (cur > 0) {
      var n = document.createElement('b');
      n.textContent = cur + '/' + max;
      cap.appendChild(n);
      cap.appendChild(document.createTextNode(entry.captions[cur] || ''));
    } else {
      cap.textContent = 'Press ▶ Play, or click the board, to build it step by step.';
    }
  }
  function go(entry, n) {
    if (n === entry.cur) return;
    var forward = n > entry.cur;
    entry.cur = n;
    show(entry, forward);
  }
  function dwell(entry) {
    var ms = 1800 + (entry.captions[entry.cur] || '').length * 45;
    entry.tokens.forEach(function (tk) {
      if (tk.step === entry.cur) ms = Math.max(ms, 450 + tk.delay + tk.dur * 1.5 + tk.gap);
    });
    return Math.min(ms, 6500);
  }
  function play(entry) {
    if (entry.cur >= entry.max) { entry.cur = 0; show(entry, false); }
    entry.playing = true;
    schedule(entry, 400);
    updatePlayer(entry);
  }
  function pause(entry) {
    entry.playing = false;
    clearTimeout(entry.timer);
    updatePlayer(entry);
  }
  function schedule(entry, ms) {
    clearTimeout(entry.timer);
    entry.timer = setTimeout(function () {
      if (!entry.playing) return;
      if (!entry.visible) { schedule(entry, 400); return; }
      go(entry, entry.cur + 1);
      if (entry.cur >= entry.max) { pause(entry); return; }
      schedule(entry, dwell(entry));
    }, ms);
  }

  if (HAS_IO) {
    io = new IntersectionObserver(function (ens) {
      ens.forEach(function (en) {
        var entry = boards.filter(function (b) { return b.svg === en.target; })[0];
        if (!entry) return;
        entry.visible = en.intersectionRatio > 0;
        if (en.intersectionRatio >= 0.45 && !entry.autoplayed && MOTION && entry.max) {
          entry.autoplayed = true;
          play(entry);
        }
      });
    }, { threshold: [0, 0.45] });
  }

  global.WB = {
    HOLE: HOLE,
    board: function (svg, fn, opts) {
      opts = opts || {};
      var entry = { svg: svg, fn: fn, seed: opts.seed || 11, dim: opts.dim !== false, groups: [], tokens: [], pulses: [],
        captions: {}, reveals: [], max: 0, cur: null, visible: !HAS_IO };
      boards.push(entry);
      var start = function () { draw(entry); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(start); else start();
    },
    // Slide frames in as they scroll into view. Skipped for #static, #step=N and reduced motion.
    revealFrames: function (sel) {
      if (!MOTION || !HAS_IO) return;
      injectCss();
      var obs = new IntersectionObserver(function (ens) {
        ens.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('wb-in'); obs.unobserve(en.target); }
        });
      }, { threshold: 0.06 });
      Array.prototype.forEach.call(document.querySelectorAll(sel || '.frame'), function (el) {
        el.classList.add('wb-reveal');
        obs.observe(el);
      });
    }
  };

  // Redraw when the theme flips, so stroke and fill colours follow the tokens.
  if (global.matchMedia) {
    var mq = global.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', redrawAll);
  }
  if (global.MutationObserver) {
    new MutationObserver(redrawAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
})(window);
