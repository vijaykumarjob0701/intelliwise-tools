/* Intelliwise graphing engine: a small expression parser and compiler.
   Original code, no dependencies. Works in the browser (window.IWGraph) and in Node (module.exports). */
(function (root) {
  "use strict";

  var CONSTS = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };
  var F1 = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
    sec: function (v) { return 1 / Math.cos(v); },
    csc: function (v) { return 1 / Math.sin(v); },
    cot: function (v) { return 1 / Math.tan(v); },
    ln: Math.log, log: Math.log10, log2: Math.log2,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
    fract: function (v) { return v - Math.floor(v); }
  };
  var FN = {
    min: Math.min, max: Math.max, atan2: Math.atan2,
    mod: function (a, b) { return a - b * Math.floor(a / b); },
    pow: Math.pow,
    nthroot: function (v, n) {
      if (v < 0 && Math.abs(n % 2) === 1) return -Math.pow(-v, 1 / n);
      return Math.pow(v, 1 / n);
    },
    logb: function (v, b) { return Math.log(v) / Math.log(b); }
  };
  var NAMES = Object.keys(F1).concat(Object.keys(FN), Object.keys(CONSTS))
    .sort(function (a, b) { return b.length - a.length; });
  var RESERVED = { x: 1, y: 1 };

  function ParseError(msg, pos) { this.message = msg; this.pos = pos; }
  ParseError.prototype = Object.create(Error.prototype);
  ParseError.prototype.name = "ParseError";

  /* ---- tokenizer ---- */
  function normalize(src) {
    return String(src)
      .replace(/[\u2212\u2013]/g, "-").replace(/[\u00d7\u00b7\u22c5]/g, "*").replace(/\u00f7/g, "/")
      .replace(/\u03c0/g, " pi ").replace(/\u03c4/g, " tau ")
      .replace(/\u00b2/g, "^2").replace(/\u00b3/g, "^3")
      .replace(/\u2264/g, "<=").replace(/\u2265/g, ">=")
      .replace(/\u221a/g, " sqrt ")
      .replace(/\u221b/g, " cbrt ");
  }

  function tokenize(src) {
    var s = normalize(src), i = 0, out = [], m;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+(?![a-zA-Z]))?/.exec(s.slice(i));
        if (!m) throw new ParseError("Bad number", i);
        out.push({ t: "num", v: parseFloat(m[0]), p: i }); i += m[0].length; continue;
      }
      if (/[a-zA-Z]/.test(c)) {
        m = /^[a-zA-Z]+/.exec(s.slice(i));
        var word = m[0], k = 0;
        while (k < word.length) {
          var hit = null, rest = word.slice(k);
          for (var q = 0; q < NAMES.length; q++) {
            if (rest.indexOf(NAMES[q]) === 0) { hit = NAMES[q]; break; }
          }
          if (hit) { out.push({ t: "id", v: hit, p: i + k }); k += hit.length; }
          else { out.push({ t: "id", v: rest[0], p: i + k }); k += 1; }
        }
        i += word.length; continue;
      }
      if (c === "<" || c === ">") {
        if (s[i + 1] === "=") { out.push({ t: "op", v: c + "=", p: i }); i += 2; }
        else { out.push({ t: "op", v: c, p: i }); i++; }
        continue;
      }
      if ("+-*/^()=,|!".indexOf(c) >= 0) { out.push({ t: "op", v: c, p: i }); i++; continue; }
      throw new ParseError("Unexpected character \u201c" + c + "\u201d", i);
    }
    return out;
  }

  /* ---- parser: tokens -> AST ---- */
  function Parser(tokens) { this.t = tokens; this.i = 0; this.inAbs = 0; }
  Parser.prototype.peek = function () { return this.t[this.i]; };
  Parser.prototype.isOp = function (v) { var k = this.t[this.i]; return k && k.t === "op" && k.v === v; };
  Parser.prototype.eat = function (v) {
    if (this.isOp(v)) { this.i++; return true; }
    return false;
  };
  Parser.prototype.expect = function (v) {
    if (!this.eat(v)) {
      var k = this.peek();
      throw new ParseError(k ? "Expected \u201c" + v + "\u201d" : "Missing \u201c" + v + "\u201d at the end", k ? k.p : -1);
    }
  };
  Parser.prototype.startsOperand = function () {
    var k = this.peek();
    if (!k) return false;
    if (k.t === "num" || k.t === "id") return true;
    if (k.t === "op") {
      if (k.v === "(") return true;
      if (k.v === "|" && !this.inAbs) return true;
    }
    return false;
  };
  Parser.prototype.add = function () {
    var a = this.mul();
    for (;;) {
      if (this.isOp("+")) { this.i++; a = { k: "bin", o: "+", a: a, b: this.mul() }; }
      else if (this.isOp("-")) { this.i++; a = { k: "bin", o: "-", a: a, b: this.mul() }; }
      else return a;
    }
  };
  Parser.prototype.mul = function () {
    var a = this.unary();
    for (;;) {
      if (this.isOp("*")) { this.i++; a = { k: "bin", o: "*", a: a, b: this.unary() }; }
      else if (this.isOp("/")) { this.i++; a = { k: "bin", o: "/", a: a, b: this.unary() }; }
      else if (this.startsOperand()) { a = { k: "bin", o: "*", a: a, b: this.pow() }; }
      else return a;
    }
  };
  Parser.prototype.unary = function () {
    if (this.eat("-")) return { k: "neg", a: this.unary() };
    if (this.eat("+")) return this.unary();
    return this.pow();
  };
  Parser.prototype.pow = function () {
    var base = this.postfix();
    if (this.eat("^")) {
      // exponent: a signed power-level term, right associative
      var neg = false;
      if (this.eat("-")) neg = true; else this.eat("+");
      var ex = this.pow();
      if (neg) ex = { k: "neg", a: ex };
      return { k: "bin", o: "^", a: base, b: ex };
    }
    return base;
  };
  Parser.prototype.postfix = function () {
    var a = this.primary();
    while (this.isOp("!")) { this.i++; a = { k: "call", f: "fact", args: [a] }; }
    return a;
  };
  Parser.prototype.args = function () {
    var args = [this.add()];
    while (this.eat(",")) args.push(this.add());
    this.expect(")");
    return args;
  };
  Parser.prototype.primary = function () {
    var k = this.peek();
    if (!k) throw new ParseError("The expression ends too early", -1);
    if (k.t === "num") { this.i++; return { k: "num", v: k.v }; }
    if (k.t === "id") {
      this.i++;
      var name = k.v;
      if (F1[name] || FN[name]) {
        var power = null;
        if (this.isOp("^")) {          // sin^2(x)
          var save = this.i;
          this.i++;
          var n = this.peek();
          if (n && n.t === "num" && this.t[this.i + 1] && this.t[this.i + 1].v === "(") { this.i++; power = n.v; }
          else this.i = save;
        }
        var args;
        if (this.eat("(")) args = this.args();
        else {
          if (!this.startsOperand() && !this.isOp("-")) throw new ParseError("\u201c" + name + "\u201d needs an argument", k.p);
          args = [this.unaryArg()];
        }
        var min = F1[name] ? 1 : (name === "pow" || name === "nthroot" || name === "mod" || name === "atan2" || name === "logb" ? 2 : 1);
        if (F1[name] && name === "log" && args.length === 2) { name = "logb"; }
        else if (F1[name] && args.length !== 1) throw new ParseError("\u201c" + name + "\u201d takes one value", k.p);
        else if (FN[name] && (name === "min" || name === "max")) { if (args.length < 1) throw new ParseError("Missing values for " + name, k.p); }
        else if (FN[name] && args.length !== min) throw new ParseError("\u201c" + name + "\u201d takes " + min + " values", k.p);
        var node = { k: "call", f: name, args: args };
        return power === null ? node : { k: "bin", o: "^", a: node, b: { k: "num", v: power } };
      }
      if (CONSTS.hasOwnProperty(name)) return { k: "num", v: CONSTS[name] };
      if (name === "x" || name === "y") return { k: "var", n: name };
      return { k: "param", n: name };
    }
    if (k.v === "(") {
      this.i++;
      var inner = this.add();
      if (this.isOp(",")) {              // a point (a, b)
        this.i++;
        var b = this.add();
        this.expect(")");
        return { k: "pt", a: inner, b: b };
      }
      this.expect(")");
      return { k: "grp", a: inner };
    }
    if (k.v === "|") {
      this.i++;
      this.inAbs++;
      var e = this.add();
      this.inAbs--;
      this.expect("|");
      return { k: "call", f: "abs", args: [e] };
    }
    throw new ParseError("Unexpected \u201c" + k.v + "\u201d", k.p);
  };
  // argument of a function written without parentheses: sin x^2, ln 2x? (binds like a power term)
  Parser.prototype.unaryArg = function () {
    if (this.eat("-")) return { k: "neg", a: this.unaryArg() };
    return this.pow();
  };

  function parseExpr(tokens) {
    var p = new Parser(tokens);
    var node = p.add();
    if (p.i < tokens.length) {
      var k = tokens[p.i];
      throw new ParseError("Unexpected \u201c" + k.v + "\u201d", k.p);
    }
    return node;
  }

  /* ---- analysis helpers ---- */
  function walk(n, f) {
    f(n);
    if (n.a) walk(n.a, f);
    if (n.b) walk(n.b, f);
    if (n.args) n.args.forEach(function (c) { walk(c, f); });
  }
  function usage(n) {
    var u = { x: false, y: false, params: [] };
    walk(n, function (c) {
      if (c.k === "var") u[c.n] = true;
      else if (c.k === "param" && u.params.indexOf(c.n) < 0) u.params.push(c.n);
    });
    return u;
  }
  function fact(v) {
    if (v < 0 || v !== Math.floor(v) || v > 170) return NaN;
    var r = 1; for (var i = 2; i <= v; i++) r *= i; return r;
  }
  FN.fact = fact; F1.fact = fact;

  /* ---- compile AST -> closure f(x, y, P) ---- */
  function compile(n) {
    switch (n.k) {
      case "num": { var v = n.v; return function () { return v; }; }
      case "var": return n.n === "x" ? function (x) { return x; } : function (x, y) { return y; };
      case "param": { var pn = n.n; return function (x, y, P) { var q = P[pn]; return q === undefined ? NaN : q; }; }
      case "grp": return compile(n.a);
      case "neg": { var a0 = compile(n.a); return function (x, y, P) { return -a0(x, y, P); }; }
      case "bin": {
        var a = compile(n.a), b = compile(n.b);
        switch (n.o) {
          case "+": return function (x, y, P) { return a(x, y, P) + b(x, y, P); };
          case "-": return function (x, y, P) { return a(x, y, P) - b(x, y, P); };
          case "*": return function (x, y, P) { return a(x, y, P) * b(x, y, P); };
          case "/": return function (x, y, P) { return a(x, y, P) / b(x, y, P); };
          case "^": return function (x, y, P) {
            var bv = b(x, y, P), av = a(x, y, P);
            if (av < 0 && bv !== Math.floor(bv)) {      // odd roots like x^(1/3) stay real
              for (var d = 3; d <= 15; d += 2) { if (Math.abs(bv * d - Math.round(bv * d)) < 1e-9) return -Math.pow(-av, bv); }
              return NaN;
            }
            return Math.pow(av, bv);
          };
        }
        break;
      }
      case "call": {
        var fns = F1[n.f] || FN[n.f];
        var cs = n.args.map(compile);
        if (cs.length === 1) { var c0 = cs[0]; return function (x, y, P) { return fns(c0(x, y, P)); }; }
        if (cs.length === 2) { var d0 = cs[0], d1 = cs[1]; return function (x, y, P) { return fns(d0(x, y, P), d1(x, y, P)); }; }
        return function (x, y, P) { var av = []; for (var i = 0; i < cs.length; i++) av.push(cs[i](x, y, P)); return fns.apply(null, av); };
      }
      case "pt": throw new ParseError("A point can only stand on its own, like (2, 3)", -1);
    }
    throw new ParseError("Cannot read this", -1);
  }

  /* ---- classify a whole line the user typed ----
     Returns { kind, ... } or throws ParseError.
     kinds: empty | fn (y=f(x)) | xfn (x=g(y)) | implicit (F(x,y)=0) | ineq | point | value | define
  */
  function splitRelation(tokens) {
    var depth = 0, abs = 0;
    for (var i = 0; i < tokens.length; i++) {
      var k = tokens[i];
      if (k.t !== "op") continue;
      if (k.v === "(") depth++;
      else if (k.v === ")") depth--;
      else if (depth === 0 && (k.v === "=" || k.v === "<" || k.v === ">" || k.v === "<=" || k.v === ">=")) return i;
    }
    return -1;
  }

  function analyse(src) {
    var text = String(src);
    if (!text.trim()) return { kind: "empty", params: [] };
    var tokens = tokenize(text);
    var ri = splitRelation(tokens);
    if (ri < 0) {
      var ast = parseExpr(tokens);
      var inner = ast.k === "grp" ? ast.a : ast;
      if (ast.k === "pt") {
        var u0 = usage(ast);
        if (u0.x || u0.y) throw new ParseError("A point cannot use x or y", -1);
        return { kind: "point", fx: compile(ast.a), fy: compile(ast.b), params: u0.params };
      }
      var u = usage(ast);
      if (u.y && !u.x) {
        // bare expression in y: treat as x = g(y)? keep it simple: curve y-expression equals zero
        return { kind: "implicit", f: compile(ast), params: u.params, strict: false, rel: "=", note: "plotted where it equals 0" };
      }
      if (!u.x) return { kind: "value", f: compile(ast), params: u.params };
      return { kind: "fn", f: compile(ast), params: u.params };
    }
    var op = tokens[ri].v;
    var lt = tokens.slice(0, ri), rt = tokens.slice(ri + 1);
    if (!lt.length) throw new ParseError("Nothing before \u201c" + op + "\u201d", tokens[ri].p);
    if (!rt.length) throw new ParseError("Nothing after \u201c" + op + "\u201d", tokens[ri].p);
    if (splitRelation(rt) >= 0) throw new ParseError("Only one \u201c" + op + "\u201d is allowed", tokens[ri].p);
    var L = parseExpr(lt), R = parseExpr(rt);
    var uL = usage(L), uR = usage(R);
    var params = uL.params.concat(uR.params.filter(function (p) { return uL.params.indexOf(p) < 0; }));
    var isId = function (n, name) { while (n.k === "grp") n = n.a; return n.k === "var" && n.n === name; };
    if (op === "=") {
      if (isId(L, "y") && !uR.y) return { kind: "fn", f: compile(R), params: params };
      if (isId(R, "y") && !uL.y) return { kind: "fn", f: compile(L), params: params };
      if (isId(L, "x") && !uR.x) return { kind: "xfn", f: compile(R), params: params };
      if (isId(R, "x") && !uL.x) return { kind: "xfn", f: compile(L), params: params };
      var Ln = L; while (Ln.k === "grp") Ln = Ln.a;
      if (Ln.k === "param" && !uR.x && !uR.y && uR.params.indexOf(Ln.n) < 0) {
        return { kind: "define", name: Ln.n, f: compile(R), params: uR.params };
      }
    }
    var cl = compile(L), cr = compile(R);
    var F = function (x, y, P) { return cl(x, y, P) - cr(x, y, P); };
    if (op === "=") return { kind: "implicit", f: F, params: params, rel: "=", strict: false };
    return { kind: "ineq", f: F, params: params, rel: op, strict: op.length === 1 };
  }

  // Evaluate pure number expressions (for slider bounds typed by the user)
  function evalNumber(src) {
    var a = analyse(src);
    if (a.kind !== "value") return NaN;
    return a.f(0, 0, {});
  }

  var api = { analyse: analyse, tokenize: tokenize, parse: function (s) { return parseExpr(tokenize(s)); }, ParseError: ParseError, evalNumber: evalNumber, RESERVED: RESERVED, FUNCTION_NAMES: Object.keys(F1).concat(Object.keys(FN)) };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IWGraph = api;
})(typeof window !== "undefined" ? window : this);
