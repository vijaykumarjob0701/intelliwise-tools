# Intelliwise Tools

Small, free, in-browser tools for technical work. Live at <https://tools.theintelliwise.com/>.

Everything is static: plain HTML, CSS and JavaScript, no build step and no dependencies. Served by GitHub Pages from `main` (root).

## Tools

### Graphing calculator (`/graphing/`)

An original graphing calculator, inspired by the idea of an approachable online graphing calculator such as Desmos. It shares no code, design or assets with it.

- Expression list: add, remove, change colour, show or hide each expression
- `y = f(x)` functions, `x = g(y)` curves, implicit equations (`x^2 + y^2 = 9`), inequalities (`y > sin(x)`), and points `(a, b)`
- Sliders appear automatically for free letters (type `y = a x^2` and a slider for `a` is created), with editable range and an animate button. `a = 2` defines a value directly.
- Functions: `sin cos tan asin acos atan sinh cosh tanh sec csc cot ln log log(x, b) sqrt cbrt abs exp floor ceil round sign min max mod atan2`, `^`, `!`, `|x|`, `pi`, `e`, `tau`; implicit multiplication (`2x`, `a sin x`, `x(x+1)`)
- Live plot with pan (drag), zoom (wheel, buttons, double click, pinch), Shift+wheel for x only, Alt+wheel for y only, adaptive axes, grid and labels
- Each expression fails on its own: a half-typed or invalid line shows a message and every other expression keeps plotting
- Hover a curve to read coordinates; the graph is saved in the browser and can be shared with a link
- Responsive layout with an on-screen key row on touch screens

Known limits: one-variable functions and curves only (no parametric, polar, lists, tables, regression, derivatives or integrals); no automatic intersection or root labels; piecewise `{x > 0}` restrictions are not supported; angles are in radians; implicit plots use a 4 px grid, so very thin features can be missed.

## Layout

```
index.html              tools list
graphing/               the graphing calculator (engine.js = parser, app.js = UI and drawing)
assets/header/          shared Intelliwise header (copy of the canonical v2 files; only data-iw-site differs)
tests/engine.test.js    parser tests:   node tests/engine.test.js
tests/smoke.js          headless-browser smoke test (needs puppeteer-core and Chrome)
```

## Shared header

`assets/header/` is a copy of the files in `intelliwise-landing/assets/header/`. The nav here lists Blogs, AI Skills, Games, Explorer, Courses, Tools and marks Tools as current. When the canonical header changes, copy the three files again.

## Analytics

GA4 (`G-57ZMP2XQLQ`, content group `tools`), the same property as the other Intelliwise sites.

## Licence

MIT, see `LICENSE`.
