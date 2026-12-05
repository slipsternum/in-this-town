// Shoot frames of web/scene-dev.html headless (SwiftShader).
// Usage: NODE_PATH=~/tools/pw/node_modules node web/scene/dev/shoot.cjs <port> <outDir> name=query [name=query ...]
// The query goes to scene-dev.html; vw and vh set the viewport (default 1600 x 900).
// Example: wide40='log=base_n40&t=30&cam=wide&ui=0'
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const [port, outDir, ...jobsArg] = process.argv.slice(2);
  fs.mkdirSync(outDir, { recursive: true });
  const jobs = jobsArg.map(a => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)]; });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const results = {};
  for (const [name, q] of jobs) {
    const qp = new URLSearchParams(q);
    const vw = +(qp.get('vw') || 1600), vh = +(qp.get('vh') || 900);
    const page = await browser.newPage({ viewport: { width: vw, height: vh } });
    const logs = [];
    page.on('console', m => { if (!/GPU stall|ReadPixels/.test(m.text())) logs.push(m.text()); });
    page.on('pageerror', e => logs.push('ERR ' + e.message));
    const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${port}/web/scene-dev.html?${q}`);
    try { await page.waitForFunction('window.__done === true', null, { timeout: 600000 }); } catch (e) { logs.push('TIMEOUT'); }
    if (qp.has('wait')) await page.waitForTimeout(+qp.get('wait'));
    const st = await page.evaluate(() => window.__stats || (window.__scene && window.__scene.stats()) || null);
    // time a few extra frames at the final state
    const ms = await page.evaluate(() => { const s = window.__scene; if (!s) return null; const gl = document.getElementById('c').getContext('webgl2'); const t0 = performance.now(); for (let i = 0; i < 3; i++) s.step(0); return (performance.now() - t0) / 3; });
    await page.screenshot({ path: path.join(outDir, `${name}.jpg`), type: 'jpeg', quality: 88 });
    results[name] = { stats: st, frameMs: ms && +ms.toFixed(1), loadS: (Date.now() - t0) / 1000 };
    console.log(name, JSON.stringify(results[name]), logs.slice(0, 8).join(' | '));
    await page.close();
  }
  await browser.close();
})();
