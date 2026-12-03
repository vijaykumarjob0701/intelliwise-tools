// Run with: node tests/engine.test.js
const E = require("../graphing/engine.js");
let fails = 0;
function eq(name, got, want, tol = 1e-9) {
  const ok = (Number.isNaN(want) ? Number.isNaN(got) : Math.abs(got - want) <= tol);
  if (!ok) { fails++; console.log("FAIL", name, "got", got, "want", want); } else console.log("ok  ", name);
}
function fn(src, x, P = {}, y = 0) { const a = E.analyse(src); return a.f(x, y, P); }
eq("y=x^2", fn("y=x^2", 3), 9);
eq("bare x^2", fn("x^2", 3), 9);
eq("2x", fn("2x", 4), 8);
eq("2(x+1)", fn("y=2(x+1)", 2), 6);
eq("x(x+1)", fn("x(x+1)", 2), 6);
eq("-x^2", fn("-x^2", 3), -9);
eq("2^-x", fn("2^-x", 1), 0.5);
eq("2^3^2 right assoc", fn("2^3^2+0*x", 0), 512);
eq("sin x", fn("sin x", Math.PI / 2), 1);
eq("sinx", fn("sinx", Math.PI / 2), 1);
eq("sin^2(x)", fn("sin^2(x)", Math.PI / 4), 0.5);
eq("sin(pi x)", fn("sin(pi x)", 0.5), 1);
eq("sin(πx)", fn("sin(\u03c0x)", 0.5), 1);
eq("sqrt", fn("sqrt(x)", 16), 4);
eq("√x", fn("\u221ax", 16), 4);
eq("abs", fn("abs(x)", -3), 3);
eq("|x|", fn("|x|", -3), 3);
eq("|x|+|x-1|", fn("|x|+|x-1|", 0.5), 1);
eq("ln e", fn("ln(e)+0x", 0), 1);
eq("log 100", fn("log(100)+0x", 0), 2);
eq("log(8,2)", fn("log(8,2)+0x", 0), 3);
eq("exp", fn("exp(x)", 1), Math.E);
eq("cbrt neg via ^(1/3)", fn("x^(1/3)", -8), -2);
eq("sqrt neg NaN", fn("sqrt(x)", -1), NaN);
eq("5!", fn("5!+0x", 0), 120);
eq("unicode ²", fn("x\u00b2", 3), 9);
eq("param a", fn("y=a*x^2", 3, { a: 2 }), 18);
eq("param ab split", fn("y=abx", 2, { a: 2, b: 3 }), 12);
eq("1e3", fn("1e3+0x", 2), 1000); eq("2e", fn("2e+0x", 2), 2*Math.E);
eq("max", fn("max(x,2)", 5), 5);
const a1 = E.analyse("y=a*x^2"); console.log(a1.kind, a1.params);
if (a1.kind !== "fn" || a1.params.join() !== "a") { fails++; console.log("FAIL params"); }
const kinds = { "x=3": "xfn", "x=y^2": "xfn", "x^2+y^2=9": "implicit", "y<x": "ineq", "y>=x^2": "ineq", "(1,2)": "point", "(a,b)": "point",
  "a=2": "define", "2+3": "value", "": "empty", "y=sin(x)": "fn", "3=y": "fn", "y=x*y": "implicit", "x*y=1": "implicit" };
for (const k in kinds) { const got = E.analyse(k).kind; if (got !== kinds[k]) { fails++; console.log("FAIL kind", k, got); } else console.log("ok   kind", k, got); }
for (const bad of ["y=", "y=(", "y=sin(", "y=2+*3", "y==x", "y=x$", "(1,2", "sin", "=", "y=x^"]) {
  let threw = false; try { E.analyse(bad); } catch (e) { threw = e instanceof E.ParseError; }
  if (!threw) { fails++; console.log("FAIL expected ParseError", JSON.stringify(bad)); } else console.log("ok   error", JSON.stringify(bad));
}
console.log(fails ? fails + " failures" : "all passed");
process.exit(fails ? 1 : 0);
