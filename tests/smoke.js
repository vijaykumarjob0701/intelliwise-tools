// Headless smoke test. Usage: node tests/smoke.js [baseUrl] [shotsDir]
// Needs puppeteer-core and a Chrome binary (CHROME=/path/to/chrome). Not part of the deployed site.
const puppeteer = require("puppeteer-core");
const base = process.argv[2] || "http://localhost:8765";
const shots = process.argv[3];
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"].concat(process.env.HOST_RULES ? ["--host-resolver-rules=" + process.env.HOST_RULES] : []) });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/googletagmanager|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluateOnNewDocument(() => { try { if (!sessionStorage.getItem("iwt-clean")) { localStorage.clear(); sessionStorage.setItem("iwt-clean", "1"); } } catch (e) {} });

  // --- landing page
  await page.goto(base + "/", { waitUntil: "load" });
  const nav = await page.$$eval("header.iw-top nav a", (as) => as.map((a) => a.textContent.trim()));
  ok(nav.join(",") === "Blogs,AI Skills,Games,Explorer,Courses,Tools", "header nav order: " + nav.join(","));
  ok(await page.$eval("header.iw-top nav a.iw-on", (a) => a.textContent.trim()) === "Tools", "Tools is the active nav item");
  ok((await page.content()).includes("G-57ZMP2XQLQ") && (await page.content()).includes("content_group: 'tools'"), "GA4 tag present");
  if (shots) await page.screenshot({ path: shots + "/tools-landing-desktop.png" });

  // --- calculator
  await page.goto(base + "/graphing/", { waitUntil: "load" });
  await page.waitForFunction("document.documentElement.dataset.ready==='1'");
  await sleep(300);
  // count pixels of a colour (+-tol) on the canvas
  const count = (rgb, tol = 40) => page.evaluate((rgb, tol) => {
    const c = document.getElementById("cv"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) < tol && Math.abs(d[i + 1] - rgb[1]) < tol && Math.abs(d[i + 2] - rgb[2]) < tol) n++; return n;
  }, rgb, tol);
  const rows = () => page.$$eval(".row input[type=text]:not(.snum):not(.slim)", (is) => is.map((i) => i.value));
  ok((await rows()).length === 4, "4 starter rows");
  ok((await page.$$(".slider")).length === 1, "slider 'a' auto-created for y = a x^2 - 2");
  ok(await count([209, 73, 91]) > 400, "red parabola plotted");
  ok(await count([46, 134, 171]) > 400, "blue circle plotted");

  async function type(text) {
    await page.click("#btn-add");
    await page.keyboard.type(text);
    await sleep(120);
  }
  const A = (await page.$$(".row")).length;
  await type("y=sin(2x)");
  ok(await page.$$eval(".row", (r) => r.length) === A + 1, "added a row");
  const colour = await page.evaluate(() => IWApp.rows[IWApp.rows.length - 1].color);
  const rgb = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  ok(await count(rgb, 30) > 300, "sin(2x) plotted in " + colour);

  await type("y=b*x");
  ok((await page.$$(".slider")).length === 2, "typing y=b*x adds slider b");
  await type("x=-4");
  await type("(1,2)");
  await type("y=tan(x)");
  await type("y=ln(x)+sqrt(x)+abs(x)+exp(x)/100+pi*e");
  await type("y=((((");
  await sleep(900);
  const errTxt = await page.$$eval(".err", (es) => es.map((e) => e.textContent).filter(Boolean));
  ok(errTxt.length >= 1, "bad expression shows an error: " + JSON.stringify(errTxt));
  ok(await count(rgb, 30) > 300, "other expressions still plot next to an invalid one");
  await type("x^2 +");
  await sleep(900);
  // clear error rows so we can test tolerance, then check a delete
  const before = (await page.$$(".row")).length;
  await page.click(".row:last-child .del");
  ok((await page.$$(".row")).length === before - 1, "delete row works");

  // visibility toggle
  const pixelsBefore = await count(rgb, 30);
  await page.evaluate(() => { const r = IWApp.rows[IWApp.rows.length - 1]; });
  const idx = await page.evaluate(() => IWApp.rows.findIndex((r) => r.text === "y=sin(2x)"));
  await (await page.$$(".row .dot"))[idx].click(); await sleep(120);
  ok(await count(rgb, 30) < pixelsBefore * 0.2, "hiding a row removes its curve");
  await (await page.$$(".row .dot"))[idx].click(); await sleep(120);
  // colour change
  await (await page.$$(".row .pal"))[idx].click();
  await (await page.$$(".row"))[idx].$$(".sw").then((a) => a[1].click()); await sleep(120);
  ok(await page.evaluate((i) => IWApp.rows[i].color, idx) === "#2e86ab", "colour change applied");

  // slider changes the plot
  const a0 = await page.evaluate(() => IWApp.P.a);
  await page.$eval(".slider .snum", (n) => { n.focus(); });
  await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control");
  await page.keyboard.type("2.5"); await sleep(100);
  ok(await page.evaluate(() => IWApp.P.a) === 2.5 && a0 !== 2.5, "slider value editable (a = 2.5)");

  // pan / zoom
  const v0 = await page.evaluate(() => Object.assign({}, IWApp.view));
  const box = await (await page.$("#cv")).boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 100, cy + 50, { steps: 5 }); await page.mouse.up(); await sleep(100);
  const v1 = await page.evaluate(() => Object.assign({}, IWApp.view));
  ok(v1.cx < v0.cx && v1.cy > v0.cy, "drag pans the view");
  await page.mouse.move(cx, cy); await page.mouse.wheel({ deltaY: -400 }); await sleep(100);
  const v2 = await page.evaluate(() => Object.assign({}, IWApp.view));
  ok(v2.sx > v1.sx * 1.3, "wheel zooms in");
  await page.mouse.wheel({ deltaY: 1200 }); await sleep(100);
  const v3 = await page.evaluate(() => Object.assign({}, IWApp.view));
  ok(v3.sx < v2.sx, "wheel zooms out");
  // pinch via synthetic pointer events
  const pin = await page.evaluate(() => {
    const cv = document.getElementById("cv"), b = cv.getBoundingClientRect(), s0 = IWApp.view.sx;
    const ev = (t, id, x, y) => cv.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: b.left + x, clientY: b.top + y, bubbles: true, pointerType: "touch", isPrimary: id === 1 }));
    cv.setPointerCapture = () => {};
    ev("pointerdown", 1, 300, 300); ev("pointerdown", 2, 400, 300);
    ev("pointermove", 1, 200, 300); ev("pointermove", 2, 500, 300);
    ev("pointerup", 1, 200, 300); ev("pointerup", 2, 500, 300);
    return [s0, IWApp.view.sx];
  });
  ok(pin[1] > pin[0] * 2.5, "pinch zooms (" + pin.map((n) => n.toFixed(1)).join(" -> ") + ")");
  await page.click("#z-home"); await sleep(100);
  ok((await page.evaluate(() => IWApp.view.sx)) === 50, "reset view");

  // persistence
  await page.reload({ waitUntil: "load" }); await page.waitForFunction("document.documentElement.dataset.ready==='1'");
  ok((await rows()).includes("y=sin(2x)"), "expressions survive a reload");

  // extremes shouldn't throw
  await page.evaluate(() => { IWApp.view.sx = 1e6; IWApp.view.sy = 1e-5; });
  await page.mouse.move(cx, cy); await page.mouse.wheel({ deltaY: -100 }); await sleep(150);
  await page.click("#z-home");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));

  if (shots) {
    // a nice showcase state
    await page.evaluate(() => localStorage.clear());
    await page.goto(base + "/graphing/", { waitUntil: "load" }); await page.waitForFunction("document.documentElement.dataset.ready==='1'");
    await page.click("#btn-add"); await page.keyboard.type("y = 2 sin(b x) + 3"); await sleep(200);
    await page.click("#btn-add"); await page.keyboard.type("y = tan(x)/2"); await sleep(200);
    await page.mouse.move(cx + 40, cy - 60); await sleep(200);
    await page.screenshot({ path: shots + "/tools-graphing-desktop.png" });
    const m = await browser.newPage();
    await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await m.goto(base + "/", { waitUntil: "load" });
    await m.screenshot({ path: shots + "/tools-landing-mobile.png", fullPage: true });
    await m.goto(base + "/graphing/", { waitUntil: "load" }); await m.waitForFunction("document.documentElement.dataset.ready==='1'"); await sleep(400);
    await m.screenshot({ path: shots + "/tools-graphing-mobile.png" });
    const hs = await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    ok(hs, "mobile: no horizontal overflow");
    await m.tap(".row input[type=text]"); await sleep(300);
    ok(await m.$eval("#keypad", (k) => !k.hidden), "mobile: on-screen keys show while editing");
    await m.screenshot({ path: shots + "/tools-graphing-mobile-keys.png" });
    await m.evaluate(() => document.activeElement.blur()); await sleep(400);
    await m.click("#btn-panel"); await sleep(300);
    await m.screenshot({ path: shots + "/tools-graphing-mobile-full.png" });
  }
  await browser.close();
  console.log(fails ? fails + " FAILED" : "smoke test passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
