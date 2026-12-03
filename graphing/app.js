/* Intelliwise graphing calculator: UI, rendering and interaction. Original code. */
(function () {
  "use strict";
  var G = window.IWGraph;
  var COLORS = ["#d1495b", "#2e86ab", "#2f9e44", "#7b5ea7", "#e08a1e", "#0f9d9a", "#c2549b", "#5b6573"];
  var STORE = "iw-graphing-v1";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

  var st = { rows: [], params: {}, P: {}, view: { cx: 0, cy: 0, sx: 50, sy: 50 }, nextId: 1, lastInput: null };
  window.IWApp = st;

  var listEl = $("#rows"), cv = $("#cv"), ctx = cv.getContext("2d"), stage = $("#stage");
  var W = 0, H = 0, dpr = 1, dirty = true, hover = null, readout = $("#readout");

  /* ---------- number helpers ---------- */
  function fmtNum(v) {
    if (!isFinite(v)) return "undefined";
    if (v === 0) return "0";
    var a = Math.abs(v);
    if (a >= 1e9 || a < 1e-6) return v.toExponential(4).replace(/\.?0+e/, "e");
    return String(parseFloat(v.toPrecision(10)));
  }
  function fmtAxis(v, step) {
    if (Math.abs(v) < step * 1e-9) return "0";
    var a = Math.abs(v);
    if (a >= 1e6 || step < 1e-4) return v.toExponential(Math.max(0, Math.min(6, Math.round(Math.log10(a / step)) ))).replace(/\.?0+e/, "e").replace("e+", "e");
    var dec = Math.max(0, Math.min(10, -Math.floor(Math.log10(step) + 1e-9)));
    return String(parseFloat(v.toFixed(dec)));
  }
  function clean(v, step) {
    var dec = Math.max(0, Math.min(10, -Math.floor(Math.log10(step) + 1e-9)));
    return parseFloat((Math.round(v / step) * step).toFixed(dec));
  }

  /* ---------- rows & analysis ---------- */
  function newRow(text, color, vis) {
    var r = { id: st.nextId++, text: text || "", color: color || COLORS[(st.nextId - 2) % COLORS.length], vis: vis !== false, a: null, err: null, slSig: null, errTimer: 0 };
    analyseRow(r);
    return r;
  }
  function analyseRow(r) {
    r.err = null; r.a = null;
    try {
      var a = G.analyse(r.text);
      if (a.kind === "define") {
        if (a.params.length) throw new G.ParseError("Use a plain number here, like a = 2");
        var v = a.f(0, 0, {});
        if (!isFinite(v)) throw new G.ParseError("This needs to be a finite number");
        a.value = v;
      }
      r.a = a;
    } catch (e) { r.err = (e && e.message) || "Cannot read this"; }
  }
  function syncParams() {
    var defs = {}, used = {}, seen = {};
    st.rows.forEach(function (r) {
      if (r.a && r.a.kind === "define") {
        if (defs[r.a.name]) { r.a = null; r.err = "Already defined in an earlier row"; }
        else defs[r.a.name] = r;
      }
    });
    st.rows.forEach(function (r) { if (r.a) r.a.params.forEach(function (n) { if (!used[n]) used[n] = r; }); });
    Object.keys(defs).forEach(function (n) {
      var p = st.params[n] || (st.params[n] = { v: 1, min: -10, max: 10, step: 0.1, play: false, dir: 1 });
      var v = defs[n].a.value;
      if (!defs[n].fromSlider) p.v = v;
      defs[n].fromSlider = false;
      if (p.v < p.min) p.min = Math.floor(p.v); if (p.v > p.max) p.max = Math.ceil(p.v);
      p.owner = defs[n].id; seen[n] = 1;
    });
    Object.keys(used).forEach(function (n) {
      if (defs[n]) return;
      var p = st.params[n] || (st.params[n] = { v: 1, min: -10, max: 10, step: 0.1, play: false, dir: 1 });
      p.owner = used[n].id; seen[n] = 1;
    });
    Object.keys(st.params).forEach(function (n) { if (!seen[n]) delete st.params[n]; });
    var P = {}; Object.keys(st.params).forEach(function (n) { P[n] = st.params[n].v; });
    st.P = P;
    st.rows.forEach(updateRowUI);
    startAnim();
  }
  function applyP() { Object.keys(st.params).forEach(function (n) { st.P[n] = st.params[n].v; }); }

  /* ---------- row DOM ---------- */
  var KEYS = null;
  function buildRow(r) {
    var row = el("div", "row"); row.dataset.id = r.id;
    var dot = el("button", "dot"); dot.type = "button"; dot.setAttribute("aria-label", "Show or hide this expression"); dot.appendChild(el("span"));
    var main = el("div", "main");
    var inp = el("input"); inp.type = "text"; inp.autocomplete = "off"; inp.spellcheck = false; inp.setAttribute("autocapitalize", "none"); inp.setAttribute("autocorrect", "off");
    inp.setAttribute("aria-label", "Expression"); inp.placeholder = "Type an expression, e.g. y = a x^2"; inp.value = r.text;
    var val = el("div", "val"), err = el("div", "err"); err.setAttribute("role", "status");
    var sl = el("div", "sl");
    main.appendChild(inp); main.appendChild(val); main.appendChild(err); main.appendChild(sl);
    var acts = el("div", "acts");
    var pal = el("button", "ibtn pal", "\u25cf"); pal.type = "button"; pal.title = "Colour"; pal.setAttribute("aria-label", "Choose colour");
    var del = el("button", "ibtn del", "\u00d7"); del.type = "button"; del.title = "Remove"; del.setAttribute("aria-label", "Remove expression");
    acts.appendChild(pal); acts.appendChild(del);
    var pop = el("div", "pop"); pop.hidden = true;
    COLORS.forEach(function (c) {
      var b = el("button", "sw"); b.type = "button"; b.style.background = c; b.setAttribute("aria-label", "Colour " + c);
      b.onclick = function () { r.color = c; pop.hidden = true; updateRowUI(r); draw(); save(); };
      pop.appendChild(b);
    });
    row.appendChild(dot); row.appendChild(main); row.appendChild(acts); row.appendChild(pop);
    r.el = { row: row, dot: dot, inp: inp, val: val, err: err, sl: sl, pal: pal, pop: pop };

    dot.onclick = function () { r.vis = !r.vis; updateRowUI(r); draw(); save(); };
    pal.onclick = function () { var open = pop.hidden; closePops(); pop.hidden = !open; };
    del.onclick = function () { removeRow(r, true); };
    inp.addEventListener("focus", function () { st.lastInput = r; row.classList.add("focus"); });
    inp.addEventListener("blur", function () { row.classList.remove("focus"); showErr(r, true); });
    inp.addEventListener("input", function () {
      r.text = inp.value; analyseRow(r); syncParams(); scheduleErr(r); draw(); save();
    });
    inp.addEventListener("keydown", function (e) {
      var i = st.rows.indexOf(r);
      if (e.key === "Enter") { e.preventDefault(); addRow("", i + 1, true); }
      else if (e.key === "Backspace" && inp.value === "" && st.rows.length > 1) { e.preventDefault(); removeRow(r, true, true); }
      else if (e.key === "ArrowDown" && st.rows[i + 1]) { e.preventDefault(); st.rows[i + 1].el.inp.focus(); }
      else if (e.key === "ArrowUp" && st.rows[i - 1]) { e.preventDefault(); st.rows[i - 1].el.inp.focus(); }
    });
    return row;
  }
  function closePops() { [].forEach.call(document.querySelectorAll(".pop"), function (p) { p.hidden = true; }); }
  document.addEventListener("pointerdown", function (e) { if (!e.target.closest(".pop") && !e.target.closest(".pal")) closePops(); });

  function scheduleErr(r) {
    clearTimeout(r.errTimer);
    if (!r.err) { showErr(r, false); return; }
    r.errTimer = setTimeout(function () { showErr(r, true); }, 700);
  }
  function showErr(r, force) {
    if (!r.el) return;
    r.el.err.textContent = (force && r.err) ? r.err : "";
    r.el.row.classList.toggle("bad", !!(force && r.err));
  }
  function updateRowUI(r) {
    if (!r.el) return;
    var e = r.el;
    e.dot.style.setProperty("--c", r.color);
    e.dot.classList.toggle("off", !r.vis);
    e.dot.setAttribute("aria-pressed", r.vis ? "true" : "false");
    e.pal.style.color = r.color;
    var plottable = r.a && r.a.kind !== "empty" && r.a.kind !== "define" && r.a.kind !== "value";
    e.dot.classList.toggle("inert", !plottable);
    if (!r.err) showErr(r, false);
    // sliders owned by this row
    var names = Object.keys(st.params).filter(function (n) { return st.params[n].owner === r.id; }).sort();
    var sig = names.join(",");
    if (sig !== r.slSig) { r.slSig = sig; buildSliders(r, names); }
  }
  function buildSliders(r, names) {
    var box = r.el.sl; box.textContent = "";
    names.forEach(function (n) {
      var p = st.params[n];
      var wrap = el("div", "slider");
      var top = el("div", "stop");
      var lab = el("span", "sname", n);
      var num = el("input", "snum"); num.type = "text"; num.setAttribute("aria-label", "Value of " + n); num.value = fmtNum(p.v); num.autocomplete = "off";
      var play = el("button", "ibtn splay", p.play ? "\u275a\u275a" : "\u25b6"); play.type = "button"; play.setAttribute("aria-label", "Animate " + n);
      top.appendChild(lab); top.appendChild(el("span", "eq", "=")); top.appendChild(num); top.appendChild(play);
      var bot = el("div", "sbot");
      var mn = el("input", "slim"); mn.type = "text"; mn.value = fmtNum(p.min); mn.setAttribute("aria-label", "Minimum of " + n);
      var rg = el("input", "srange"); rg.type = "range"; rg.min = p.min; rg.max = p.max; rg.step = p.step; rg.value = p.v; rg.setAttribute("aria-label", "Slider for " + n);
      var mx = el("input", "slim"); mx.type = "text"; mx.value = fmtNum(p.max); mx.setAttribute("aria-label", "Maximum of " + n);
      bot.appendChild(mn); bot.appendChild(rg); bot.appendChild(mx);
      wrap.appendChild(top); wrap.appendChild(bot); box.appendChild(wrap);
      p.ui = { num: num, rg: rg, mn: mn, mx: mx, play: play };
      function setVal(v, fromRange) {
        if (!isFinite(v)) return;
        p.v = v; st.P[n] = v;
        if (!fromRange) { if (v < p.min) { p.min = Math.floor(v); } if (v > p.max) { p.max = Math.ceil(v); } syncRange(); }
        rg.value = v; if (document.activeElement !== num) num.value = fmtNum(v);
        var owner = st.rows.filter(function (q) { return q.id === p.owner; })[0];
        if (owner && owner.a && owner.a.kind === "define") {
          owner.text = n + " = " + fmtNum(v); owner.fromSlider = true; owner.el.inp.value = owner.text; owner.a.value = v;
        }
        draw(); save();
      }
      function syncRange() { rg.min = p.min; rg.max = p.max; mn.value = fmtNum(p.min); mx.value = fmtNum(p.max); }
      p.setVal = setVal;
      rg.addEventListener("input", function () { setVal(clean(parseFloat(rg.value), p.step), true); });
      num.addEventListener("input", function () { var v = G.evalNumber(num.value); if (isFinite(v)) setVal(v); });
      num.addEventListener("blur", function () { num.value = fmtNum(p.v); });
      mn.addEventListener("change", function () { var v = G.evalNumber(mn.value); if (isFinite(v) && v < p.max) { p.min = v; if (p.v < v) setVal(v); syncRange(); save(); } else mn.value = fmtNum(p.min); });
      mx.addEventListener("change", function () { var v = G.evalNumber(mx.value); if (isFinite(v) && v > p.min) { p.max = v; if (p.v > v) setVal(v); syncRange(); save(); } else mx.value = fmtNum(p.max); });
      play.addEventListener("click", function () { p.play = !p.play; play.textContent = p.play ? "\u275a\u275a" : "\u25b6"; startAnim(); });
    });
  }

  /* slider animation */
  var animOn = false, lastT = 0;
  function startAnim() {
    var any = Object.keys(st.params).some(function (n) { return st.params[n].play; });
    if (any && !animOn) { animOn = true; lastT = 0; requestAnimationFrame(tick); }
  }
  function tick(t) {
    var any = false, dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
    Object.keys(st.params).forEach(function (n) {
      var p = st.params[n]; if (!p.play) return; any = true;
      var range = p.max - p.min; if (!(range > 0)) return;
      var v = p.v + p.dir * range / 8 * dt;
      if (v >= p.max) { v = p.max; p.dir = -1; } else if (v <= p.min) { v = p.min; p.dir = 1; }
      if (p.setVal) p.setVal(v, true);
    });
    if (any) requestAnimationFrame(tick); else animOn = false;
  }

  function addRow(text, at, focus, color) {
    var r = newRow(text, color);
    if (at == null || at > st.rows.length) at = st.rows.length;
    st.rows.splice(at, 0, r);
    var node = buildRow(r);
    var next = listEl.children[at];
    listEl.insertBefore(node, next || null);
    syncParams(); updateRowUI(r);
    if (focus) { r.el.inp.focus(); r.el.row.scrollIntoView({ block: "nearest" }); }
    draw(); save();
    return r;
  }
  function removeRow(r, focusNeighbour, backspace) {
    var i = st.rows.indexOf(r); if (i < 0) return;
    st.rows.splice(i, 1);
    r.el.row.remove();
    if (!st.rows.length) { addRow("", 0, true); return; }
    syncParams(); draw(); save();
    if (focusNeighbour) {
      var n = st.rows[Math.max(0, backspace ? i - 1 : Math.min(i, st.rows.length - 1))];
      if (n) n.el.inp.focus();
    }
  }
  function clearAll() {
    st.rows.slice().forEach(function (r) { r.el.row.remove(); });
    st.rows = []; st.params = {}; st.P = {};
    addRow("", 0, true);
  }

  /* ---------- persistence ---------- */
  var saveTimer = 0;
  function snapshot() {
    return {
      rows: st.rows.map(function (r) { return { t: r.text, c: r.color, v: r.vis ? 1 : 0 }; }),
      p: Object.keys(st.params).reduce(function (o, n) { var p = st.params[n]; o[n] = [p.v, p.min, p.max, p.step]; return o; }, {}),
      view: st.view
    };
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { try { localStorage.setItem(STORE, JSON.stringify(snapshot())); } catch (e) {} }, 300);
  }
  function load() {
    var data = null;
    try {
      var m = /[#&]s=([^&]+)/.exec(location.hash);
      if (m) data = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1])))));
    } catch (e) { data = null; }
    if (!data) { try { data = JSON.parse(localStorage.getItem(STORE)); } catch (e) { data = null; } }
    return data;
  }
  function shareLink() {
    var s = btoa(unescape(encodeURIComponent(JSON.stringify(snapshot()))));
    var url = location.href.split("#")[0] + "#s=" + encodeURIComponent(s);
    var done = function () { toast("Link copied"); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { history.replaceState(null, "", url); toast("Link is in the address bar"); });
    else { history.replaceState(null, "", url); toast("Link is in the address bar"); }
  }
  var toastT = 0;
  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("on"); }, 1800); }

  /* ---------- view / coordinates ---------- */
  var V = st.view;
  function toX(wx) { return W / 2 + (wx - V.cx) * V.sx; }
  function toY(wy) { return H / 2 - (wy - V.cy) * V.sy; }
  function fromX(px) { return V.cx + (px - W / 2) / V.sx; }
  function fromY(py) { return V.cy - (py - H / 2) / V.sy; }
  function resetView() { V.cx = 0; V.cy = 0; V.sx = V.sy = W < 560 ? 36 : 50; draw(); save(); }
  function squareView() { var s = Math.sqrt(V.sx * V.sy); V.sx = V.sy = s; draw(); save(); }
  function zoomAt(px, py, fx, fy) {
    var wx = fromX(px), wy = fromY(py);
    V.sx = Math.min(1e8, Math.max(1e-7, V.sx * fx));
    V.sy = Math.min(1e8, Math.max(1e-7, V.sy * fy));
    V.cx = wx - (px - W / 2) / V.sx; V.cy = wy + (py - H / 2) / V.sy;
    draw(); save();
  }

  /* ---------- drawing ---------- */
  function draw() { if (!dirty) { dirty = true; requestAnimationFrame(render); } }
  function css(name, fallback) { var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fallback; }
  function niceStep(ppu, target) {
    var raw = target / ppu, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    var c = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
    return { step: c * p, minor: c === 2 ? 4 : 5 };
  }
  function render() {
    dirty = false;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var bg = css("--panel", "#fff"), ink = css("--ink", "#1d1d1f"), muted = css("--muted", "#6e6e73");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    drawGrid(ink, muted, bg);
    st.rows.forEach(function (r) {
      if (!r.vis || !r.a) return;
      try {
        var k = r.a.kind;
        if (k === "ineq") drawIneq(r);
        else if (k === "fn") drawFn(r);
        else if (k === "xfn") drawXFn(r);
        else if (k === "implicit") drawImplicit(r, r.a.rel === "=" || true);
        else if (k === "point") drawPoint(r, bg, ink);
      } catch (e) { /* tolerate bad expressions at draw time */ }
    });
    drawHover(bg, ink);
    updateValues();
  }
  function drawGrid(ink, muted, bg) {
    var gx = niceStep(V.sx, 90), gy = niceStep(V.sy, 70);
    var minorCol = "rgba(128,128,128,.14)", majorCol = "rgba(128,128,128,.32)";
    ctx.lineWidth = 1;
    function lines(step, minor, ppu, vertical) {
      var lo = vertical ? fromX(0) : fromY(H), hi = vertical ? fromX(W) : fromY(0);
      var sub = step / minor;
      if (sub * ppu >= 12) {
        ctx.strokeStyle = minorCol; ctx.beginPath();
        for (var v = Math.floor(lo / sub) * sub; v <= hi; v += sub) {
          if (Math.abs(v / step - Math.round(v / step)) < 1e-6) continue;
          var p = Math.round(vertical ? toX(v) : toY(v)) + .5;
          if (vertical) { ctx.moveTo(p, 0); ctx.lineTo(p, H); } else { ctx.moveTo(0, p); ctx.lineTo(W, p); }
        }
        ctx.stroke();
      }
      ctx.strokeStyle = majorCol; ctx.beginPath();
      for (var m = Math.floor(lo / step) * step; m <= hi; m += step) {
        var q = Math.round(vertical ? toX(m) : toY(m)) + .5;
        if (vertical) { ctx.moveTo(q, 0); ctx.lineTo(q, H); } else { ctx.moveTo(0, q); ctx.lineTo(W, q); }
      }
      ctx.stroke();
    }
    lines(gx.step, gx.minor, V.sx, true);
    lines(gy.step, gy.minor, V.sy, false);
    // axes
    var x0 = toX(0), y0 = toY(0);
    ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.globalAlpha = .75; ctx.beginPath();
    if (y0 >= 0 && y0 <= H) { ctx.moveTo(0, y0); ctx.lineTo(W, y0); }
    if (x0 >= 0 && x0 <= W) { ctx.moveTo(x0, 0); ctx.lineTo(x0, H); }
    ctx.stroke(); ctx.globalAlpha = 1;
    // labels
    ctx.font = "12px " + css("--sans", "sans-serif"); ctx.fillStyle = muted; ctx.lineJoin = "round";
    function label(t, x, y, align) {
      ctx.textAlign = align; ctx.lineWidth = 4; ctx.strokeStyle = bg; ctx.strokeText(t, x, y); ctx.fillText(t, x, y);
    }
    var ly = y0 < 8 ? 16 : y0 > H - 22 ? H - 8 : y0 + 15;
    ctx.textBaseline = "alphabetic";
    for (var vx = Math.ceil(fromX(0) / gx.step) * gx.step; vx <= fromX(W); vx += gx.step) {
      if (Math.abs(vx) < gx.step * 1e-6) continue;
      label(fmtAxis(vx, gx.step), toX(vx), ly, "center");
    }
    var lx, al;
    if (x0 < 6) { lx = 6; al = "left"; } else if (x0 > W - 6) { lx = W - 6; al = "right"; } else if (x0 < 34) { lx = x0 + 6; al = "left"; } else { lx = x0 - 6; al = "right"; }
    for (var vy = Math.ceil(fromY(H) / gy.step) * gy.step; vy <= fromY(0); vy += gy.step) {
      if (Math.abs(vy) < gy.step * 1e-6) continue;
      label(fmtAxis(vy, gy.step), lx, toY(vy) + 4, al);
    }
    if (x0 > 0 && x0 < W && y0 > 0 && y0 < H) label("0", x0 - 6, y0 + 15, "right");
  }

  function style(r, w) { ctx.strokeStyle = r.color; ctx.fillStyle = r.color; ctx.lineWidth = w || 2.6; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.setLineDash([]); }
  var FIN = function (v) { return v === v && v > -1e7 && v < 1e7; };
  // draw a curve sampled along parameter t in [t0, t1]; pt(t) returns [px, py] or null
  function curve(t0, t1, n, pt) {
    ctx.beginPath();
    var down = false, prevT = t0, prev = pt(t0), step = (t1 - t0) / n;
    function side(p) { return p[1] < -60 ? -1 : p[1] > H + 60 ? 1 : p[0] < -60 ? -2 : p[0] > W + 60 ? 2 : 0; }
    function seg(ta, pa, tb, pb, depth) {
      if (!pb) { down = false; return; }
      if (!pa || !down) { ctx.moveTo(pb[0], pb[1]); down = true; return; }
      var sa = side(pa), sb = side(pb);
      if ((sa !== 0 && sa === sb) || Math.abs(pb[0] - pa[0]) + Math.abs(pb[1] - pa[1]) <= 30) { ctx.lineTo(pb[0], pb[1]); return; }
      if (depth >= 8) { ctx.moveTo(pb[0], pb[1]); return; }   // a real jump: lift the pen
      var tm = (ta + tb) / 2, pm = pt(tm);
      seg(ta, pa, tm, pm, depth + 1);
      seg(tm, pm, tb, pb, depth + 1);
    }
    if (prev) { ctx.moveTo(prev[0], prev[1]); down = true; }
    for (var i = 1; i <= n; i++) {
      var t = t0 + i * step, p = pt(t);
      seg(prevT, prev, t, p, 0);
      prevT = t; prev = p;
    }
    ctx.stroke();
  }
  function drawFn(r) {
    var f = r.a.f, P = st.P; style(r);
    curve(0, W, Math.ceil(W / 1.5), function (px) {
      var v = f(fromX(px), 0, P); if (!FIN(v)) return null;
      var py = toY(v); return FIN(py) ? [px, py] : null;
    });
  }
  function drawXFn(r) {
    var f = r.a.f, P = st.P; style(r);
    curve(0, H, Math.ceil(H / 1.5), function (py) {
      var v = f(0, fromY(py), P); if (!FIN(v)) return null;
      var px = toX(v); return FIN(px) ? [px, py] : null;
    });
  }
  var grid = null, gw = 0, gh = 0, CS = 4;
  function fillGrid(f) {
    gw = Math.ceil(W / CS) + 1; gh = Math.ceil(H / CS) + 1;
    if (!grid || grid.length < gw * gh) grid = new Float32Array(gw * gh);
    var P = st.P;
    for (var j = 0; j < gh; j++) {
      var wy = fromY(j * CS);
      for (var i = 0; i < gw; i++) grid[j * gw + i] = f(fromX(i * CS), wy, P);
    }
  }
  function drawImplicit(r, solid, dashed) {
    fillGrid(r.a.f); style(r, 2.4);
    if (dashed) ctx.setLineDash([7, 6]);
    ctx.beginPath();
    var g = grid;
    function edge(i, j, e, a, b, c, d) {
      var x = i * CS, y = j * CS, t;
      switch (e) {
        case 0: t = a / (a - b); return [x + t * CS, y];            // top
        case 1: t = b / (b - c); return [x + CS, y + t * CS];       // right
        case 2: t = d / (d - c); return [x + t * CS, y + CS];       // bottom
        default: t = a / (a - d); return [x, y + t * CS];           // left
      }
    }
    var T = [null, [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], null, [[0, 2]], [[0, 3]], [[0, 3]], [[0, 2]], null, [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], null];
    for (var j = 0; j < gh - 1; j++) {
      for (var i = 0; i < gw - 1; i++) {
        var a = g[j * gw + i], b = g[j * gw + i + 1], c = g[(j + 1) * gw + i + 1], d = g[(j + 1) * gw + i];
        if (!(FIN(a) && FIN(b) && FIN(c) && FIN(d))) continue;
        var idx = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        var segs;
        if (idx === 5) segs = ((a + b + c + d) > 0) ? [[0, 3], [1, 2]] : [[0, 1], [3, 2]];
        else if (idx === 10) segs = ((a + b + c + d) > 0) ? [[0, 1], [3, 2]] : [[0, 3], [1, 2]];
        else segs = T[idx];
        for (var s = 0; s < segs.length; s++) {
          var p = edge(i, j, segs[s][0], a, b, c, d), q = edge(i, j, segs[s][1], a, b, c, d);
          ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
        }
      }
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  var shade = null, shadeCtx = null;
  function drawIneq(r) {
    var rel = r.a.rel, strict = r.a.strict;
    fillGrid(r.a.f);
    var w = gw - 1, h = gh - 1;
    if (!shade) { shade = document.createElement("canvas"); shadeCtx = shade.getContext("2d"); }
    shade.width = w; shade.height = h;
    var img = shadeCtx.createImageData(w, h), data = img.data, col = parseInt(r.color.slice(1), 16);
    var R = col >> 16 & 255, Gc = col >> 8 & 255, B = col & 255, g = grid, gt = rel[0] === ">";
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
      var v = (g[j * gw + i] + g[j * gw + i + 1] + g[(j + 1) * gw + i] + g[(j + 1) * gw + i + 1]) / 4;
      if (!FIN(v)) continue;
      if (gt ? v > 0 : v < 0) { var o = (j * w + i) * 4; data[o] = R; data[o + 1] = Gc; data[o + 2] = B; data[o + 3] = 55; }
    }
    shadeCtx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(shade, 0, 0, w, h, 0, 0, w * CS, h * CS);
    drawImplicit(r, true, strict);
  }
  function drawPoint(r, bg, ink) {
    var x = r.a.fx(0, 0, st.P), y = r.a.fy(0, 0, st.P);
    if (!isFinite(x) || !isFinite(y)) return;
    var px = toX(x), py = toY(y);
    if (px < -20 || px > W + 20 || py < -20 || py > H + 20) return;
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.fillStyle = r.color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = bg; ctx.stroke();
    var t = "(" + fmtNum(parseFloat(x.toPrecision(5))) + ", " + fmtNum(parseFloat(y.toPrecision(5))) + ")";
    ctx.font = "600 12px " + css("--sans", "sans-serif"); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 4; ctx.strokeStyle = bg; ctx.strokeText(t, px + 10, py - 9);
    ctx.fillStyle = ink; ctx.fillText(t, px + 10, py - 9);
  }
  function drawHover(bg, ink) {
    if (!hover || hover.drag) return;
    var best = null;
    st.rows.forEach(function (r) {
      if (!r.vis || !r.a || r.a.kind !== "fn") return;
      var v = r.a.f(fromX(hover.x), 0, st.P); if (!FIN(v)) return;
      var py = toY(v), d = Math.abs(py - hover.y);
      if (d < 16 && (!best || d < best.d)) best = { d: d, r: r, x: fromX(hover.x), y: v, py: py };
    });
    if (!best) return;
    ctx.beginPath(); ctx.arc(hover.x, best.py, 5.5, 0, 7); ctx.fillStyle = best.r.color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = bg; ctx.stroke();
    var t = "(" + fmtNum(parseFloat(best.x.toPrecision(5))) + ", " + fmtNum(parseFloat(best.y.toPrecision(5))) + ")";
    ctx.font = "600 12px " + css("--sans", "sans-serif"); ctx.textAlign = "left";
    var tw = ctx.measureText(t).width + 14, bx = Math.min(W - tw - 6, hover.x + 12), by = Math.max(6, best.py - 34);
    ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, tw, 24, 8) : ctx.rect(bx, by, tw, 24); ctx.fill();
    ctx.fillStyle = bg; ctx.fillText(t, bx + 7, by + 16);
  }
  function updateValues() {
    st.rows.forEach(function (r) {
      if (!r.el) return;
      var txt = "";
      if (r.a && r.a.kind === "value") { try { txt = "= " + fmtNum(r.a.f(0, 0, st.P)); } catch (e) {} }
      if (r.el.val.textContent !== txt) r.el.val.textContent = txt;
    });
  }

  /* ---------- interaction ---------- */
  var ptrs = new Map(), pinch = null;
  function pos(e) { var b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  cv.addEventListener("pointerdown", function (e) {
    cv.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, pos(e));
    if (document.activeElement && document.activeElement.blur && document.activeElement.tagName === "INPUT") document.activeElement.blur();
    if (ptrs.size === 2) {
      var a = Array.from(ptrs.values()), mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
      pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, sx: V.sx, sy: V.sy, wx: fromX(mx), wy: fromY(my) };
    }
    hover = null; cv.classList.add("drag");
  });
  cv.addEventListener("pointermove", function (e) {
    var p = pos(e);
    readout.textContent = "x " + fmtNum(parseFloat(fromX(p.x).toPrecision(5))) + "   y " + fmtNum(parseFloat(fromY(p.y).toPrecision(5)));
    if (!ptrs.has(e.pointerId)) { hover = { x: p.x, y: p.y }; draw(); return; }
    var old = ptrs.get(e.pointerId); ptrs.set(e.pointerId, p);
    if (ptrs.size >= 2 && pinch) {
      var a = Array.from(ptrs.values()).slice(0, 2), mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
      var f = (Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1) / pinch.d;
      V.sx = Math.min(1e8, Math.max(1e-7, pinch.sx * f)); V.sy = Math.min(1e8, Math.max(1e-7, pinch.sy * f));
      V.cx = pinch.wx - (mx - W / 2) / V.sx; V.cy = pinch.wy + (my - H / 2) / V.sy;
    } else {
      V.cx -= (p.x - old.x) / V.sx; V.cy += (p.y - old.y) / V.sy;
    }
    draw(); save();
  });
  function up(e) {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) cv.classList.remove("drag");
  }
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { hover = null; draw(); } });
  cv.addEventListener("wheel", function (e) {
    e.preventDefault();
    var p = pos(e), k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016) * (e.deltaMode === 1 ? 16 : 1));
    zoomAt(p.x, p.y, e.altKey ? 1 : k, e.shiftKey ? 1 : k);
  }, { passive: false });
  cv.addEventListener("dblclick", function (e) { var p = pos(e); zoomAt(p.x, p.y, 2, 2); });
  cv.addEventListener("keydown", function (e) {
    var step = 40, m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (m) { e.preventDefault(); V.cx += m[0] / V.sx; V.cy -= m[1] / V.sy; draw(); save(); }
    else if (e.key === "+" || e.key === "=") zoomAt(W / 2, H / 2, 1.25, 1.25);
    else if (e.key === "-") zoomAt(W / 2, H / 2, 0.8, 0.8);
    else if (e.key === "0") resetView();
  });

  function resize() {
    var b = stage.getBoundingClientRect();
    dpr = Math.min(3, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(b.width)); H = Math.max(1, Math.round(b.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    dirty = false; draw();
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener("resize", resize);

  /* ---------- keypad (for touch screens) ---------- */
  var KEYSET = [["x", "x"], ["y", "y"], ["^", "^"], ["(", "("], [")", ")"], [",", ","], ["\u03c0", "pi"], ["\u221a", "sqrt("], ["| |", "abs("], ["sin", "sin("], ["cos", "cos("], ["tan", "tan("], ["ln", "ln("], ["e", "e"], ["<", "<"], [">", ">"], ["=", "="]];
  var keypad = $("#keypad");
  KEYSET.forEach(function (k) {
    var b = el("button", "key", k[0]); b.type = "button";
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); });
    b.addEventListener("click", function () {
      var r = st.lastInput || st.rows[st.rows.length - 1], inp = r.el.inp;
      var s = inp.selectionStart == null ? inp.value.length : inp.selectionStart, t = inp.selectionEnd == null ? s : inp.selectionEnd;
      var ins = k[1], add = ins.slice(-1) === "(" && ins.length > 1 ? ")" : "";
      inp.value = inp.value.slice(0, s) + ins + add + inp.value.slice(t);
      var c = s + ins.length; inp.focus(); inp.setSelectionRange(c, c);
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    keypad.appendChild(b);
  });
  var back = el("button", "key wide", "\u232b"); back.type = "button"; back.setAttribute("aria-label", "Backspace");
  back.addEventListener("pointerdown", function (e) { e.preventDefault(); });
  back.addEventListener("click", function () {
    var r = st.lastInput || st.rows[st.rows.length - 1], inp = r.el.inp;
    var s = inp.selectionStart == null ? inp.value.length : inp.selectionStart, t = inp.selectionEnd == null ? s : inp.selectionEnd;
    if (s === t && s > 0) s--;
    inp.value = inp.value.slice(0, s) + inp.value.slice(t); inp.focus(); inp.setSelectionRange(s, s);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  });
  keypad.appendChild(back);
  var coarse = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  keypad.hidden = true;
  if (coarse) {
    listEl.addEventListener("focusin", function () { keypad.hidden = false; });
    listEl.addEventListener("focusout", function () { setTimeout(function () { if (!document.activeElement || document.activeElement.tagName !== "INPUT") keypad.hidden = true; }, 150); });
  }
  $("#btn-keys").addEventListener("click", function () { keypad.hidden = !keypad.hidden; });

  /* ---------- toolbar ---------- */
  $("#btn-add").addEventListener("click", function () { addRow("", st.rows.length, true); });
  $("#btn-share").addEventListener("click", shareLink);
  $("#btn-clear").addEventListener("click", function () { if (confirm("Remove all expressions?")) clearAll(); });
  $("#z-in").addEventListener("click", function () { zoomAt(W / 2, H / 2, 1.4, 1.4); });
  $("#z-out").addEventListener("click", function () { zoomAt(W / 2, H / 2, 1 / 1.4, 1 / 1.4); });
  $("#z-home").addEventListener("click", resetView);
  $("#z-sq").addEventListener("click", squareView);
  var gc = $("#gc");
  $("#btn-panel").addEventListener("click", function () {
    var c = gc.classList.toggle("collapsed");
    $("#btn-panel").setAttribute("aria-expanded", c ? "false" : "true");
    $("#btn-panel").textContent = c ? "Show expressions" : "Hide expressions";
  });
  [].forEach.call(document.querySelectorAll(".example"), function (b) {
    b.addEventListener("click", function () {
      var last = st.rows[st.rows.length - 1];
      if (last && !last.text.trim()) { last.el.inp.value = b.dataset.e; last.text = b.dataset.e; analyseRow(last); syncParams(); showErr(last, true); draw(); save(); last.el.inp.focus(); }
      else addRow(b.dataset.e, st.rows.length, false);
    });
  });

  /* ---------- start ---------- */
  var data = load();
  if (data && data.rows && data.rows.length) {
    if (data.view && isFinite(data.view.cx) && data.view.sx > 0 && data.view.sy > 0) { V.cx = data.view.cx; V.cy = data.view.cy; V.sx = data.view.sx; V.sy = data.view.sy; }
    data.rows.forEach(function (d) {
      var r = newRow(String(d.t || ""), d.c, d.v !== 0);
      st.rows.push(r); listEl.appendChild(buildRow(r));
    });
    syncParams();
    if (data.p) Object.keys(data.p).forEach(function (n) {
      var p = st.params[n], s = data.p[n];
      if (p && Array.isArray(s) && s.every(isFinite)) { p.v = s[0]; p.min = s[1]; p.max = s[2]; p.step = s[3] || 0.1; var o = st.rows.filter(function (q) { return q.id === p.owner; })[0]; if (o && o.a && o.a.kind === "define") { o.fromSlider = true; } p.setVal = null; }
    });
    applyP(); st.rows.forEach(function (r) { r.slSig = null; updateRowUI(r); });
  } else {
    ["y = a x^2 - 2", "x^2 + y^2 = 9", "(2, 3)", "y > sin(x) - 4"].forEach(function (t) {
      var r = newRow(t); st.rows.push(r); listEl.appendChild(buildRow(r));
    });
    st.rows[3].vis = true;
    syncParams();
    st.params.a && (st.params.a.v = 0.5, applyP(), st.rows.forEach(function (r) { r.slSig = null; updateRowUI(r); }));
  }
  st.rows.forEach(function (r) { updateRowUI(r); showErr(r, true); });
  resize();
  if (!(data && data.view)) resetView();
  cv.tabIndex = 0;
  document.documentElement.setAttribute("data-ready", "1");
})();
