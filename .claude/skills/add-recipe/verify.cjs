// Verifies a newly added recipe by loading index.html in headless Chromium with Firebase blocked.
// Usage: node verify.cjs --mode other|rotation --key <recipeKey> [--file index.html] [--base-ref origin/main] [--base-file path]
const { chromium } = require('playwright');
const { execSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const baseFile = arg('base-file');
const mode = arg('mode'), key = arg('key'), file = arg('file', 'index.html'), baseRef = arg('base-ref', 'origin/main');
if (!['other', 'rotation'].includes(mode) || !key) { console.error('need --mode other|rotation and --key'); process.exit(2); }

const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'addrecipe-'));
fs.copyFileSync(path.join(root, file), path.join(tmp, 'new.html'));
let haveBase = true;
try {
  if (baseFile) fs.copyFileSync(baseFile, path.join(tmp, 'base.html'));
  else fs.writeFileSync(path.join(tmp, 'base.html'), execSync(`git show ${baseRef}:${file}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }));
} catch (e) { haveBase = false; }

const fails = [];
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };

async function snapshot(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // Block every Firebase/CDN host so nothing can read or write the live database.
  await page.route(/(gstatic\.com\/firebasejs|firebaseio\.com|googleapis\.com|cloudflare\.com)/, r => r.abort());
  await page.goto(`http://127.0.0.1:${port}/${name}`);
  await page.waitForTimeout(800);
  const data = await page.evaluate((k) => {
    const out = {};
    out.poolSize = allRecipeKeys().length;
    out.rKeys = Object.keys(R).length;
    out.gitems = GITEMS.length;
    out.orKeys = Object.keys(OR_BUILTIN).length;
    out.inR = !!R[k]; out.inOr = !!OR_BUILTIN[k];
    out.inPool = allRecipeKeys().includes(k);
    out.syncOn = typeof syncRef !== 'undefined' && !!syncRef;
    return out;
  }, key);
  return { page, ctx, errors, data };
}

let port;
(async () => {
  const srv = spawn('python3', ['-m', 'http.server', '0', '--bind', '127.0.0.1'], { cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'] });
  port = await new Promise((res, rej) => {
    let buf = ''; const t = setTimeout(() => rej(new Error('server start timeout')), 8000);
    const on = d => { buf += d; const m = buf.match(/port (\d+)/); if (m) { clearTimeout(t); res(+m[1]); } };
    srv.stdout.on('data', on); srv.stderr.on('data', on);
  });
  const browser = await chromium.launch();
  try {
    const n = await snapshot(browser, 'new.html');
    check(n.errors.length === 0, 'no page errors' + (n.errors.length ? ': ' + n.errors[0] : ''));
    check(!n.data.syncOn, 'Firebase sync is off for this test (cannot touch live data)');

    let b = null;
    if (haveBase) { b = await snapshot(browser, 'base.html'); }
    else console.log('WARN no base ref found (' + baseRef + '); skipping before/after comparison');

    if (mode === 'other') {
      check(n.data.inOr, `"${key}" is in OR_BUILTIN`);
      check(!n.data.inR && !n.data.inPool, 'not in the dinner rotation pool');
      if (b) {
        check(n.data.poolSize === b.data.poolSize, `rotation pool unchanged (${b.data.poolSize} -> ${n.data.poolSize})`);
        check(n.data.gitems === b.data.gitems, `grocery catalog unchanged (${b.data.gitems} -> ${n.data.gitems})`);
        check(n.data.orKeys === b.data.orKeys + 1, `exactly one new Other Recipe (${b.data.orKeys} -> ${n.data.orKeys})`);
      }
      const shape = await n.page.evaluate(k => {
        const r = OR_BUILTIN[k], cats = orAllCats().map(c => c.id), p = [];
        if (!r.title) p.push('missing title');
        if (!Array.isArray(r.cats) || !r.cats.length) p.push('no cats');
        else r.cats.forEach(c => { if (!cats.includes(c)) p.push('unknown tab id ' + c); });
        if (!Array.isArray(r.ing) || !r.ing.length || !r.ing.every(g => Array.isArray(g.rows) && g.rows.length && g.rows.every(x => x.text))) p.push('bad ingredient groups');
        if (!Array.isArray(r.steps) || !r.steps.length || !r.steps.every(s => typeof s === 'string' && s.trim())) p.push('bad steps');
        return { problems: p, cats: r.cats, title: r.title };
      }, key);
      check(shape.problems.length === 0, 'entry shape is valid' + (shape.problems.length ? ': ' + shape.problems.join('; ') : ''));
      await n.page.click('#tabs button[data-t="otherRecipes"]');
      for (const cat of shape.cats || []) {
        await n.page.evaluate(c => orSetCat(c), cat);
        const listed = await n.page.evaluate(c => orKeys(c), cat);
        check(listed.includes(key), `listed under tab "${cat}"`);
      }
      await n.page.evaluate(k => orOpen(k), key);
      const text = await n.page.innerText('#otherRecipes');
      check(text.includes(shape.title), 'detail page renders the title');
      await n.page.screenshot({ path: path.join(tmp, 'detail.png') });
      console.log('screenshot: ' + path.join(tmp, 'detail.png'));
    } else {
      check(n.data.inR && n.data.inPool, `"${key}" is in R and the rotation pool`);
      if (b) {
        check(n.data.poolSize === b.data.poolSize + 1, `rotation pool grew by one (${b.data.poolSize} -> ${n.data.poolSize})`);
      }
      const rep = await n.page.evaluate(k => {
        const r = R[k], names = new Set(GITEMS.map(g => g.n)), p = [], cats = REC_DEFAULT_CATS.map(c => c.id);
        if (!r.title) p.push('missing title');
        (r.cats || []).forEach(c => { if (!cats.includes(c)) p.push('unknown tag id ' + c); });
        if (!r.cats || !r.cats.length) p.push('no cats');
        r.ing.forEach(g => g.rows.forEach(x => {
          if (!x.text) p.push('row without text');
          if (x.item != null && !names.has(x.item)) p.push('row item not in GITEMS: ' + x.item);
          if (x.item != null && !(x.qty > 0)) p.push('linked row with no qty: ' + x.item);
          if (x.item == null && x.qty) p.push('unlinked row has qty: ' + x.text);
        }));
        if (!r.steps || !r.steps.length) p.push('no steps');
        // every GITEMS entry must be used by some recipe, be a staple, or be always:true
        const used = new Set();
        Object.values(R).forEach(rr => rr.ing.forEach(g => g.rows.forEach(x => { if (x.item) used.add(x.item); })));
        const orphans = GITEMS.filter(g => !used.has(g.n) && !g.staple && !g.always).map(g => g.n);
        return { problems: p, orphans, title: r.title };
      }, key);
      check(rep.problems.length === 0, 'entry shape and item links are valid' + (rep.problems.length ? ': ' + rep.problems.join('; ') : ''));
      let baseOrphans = [];
      if (b) baseOrphans = await b.page.evaluate(() => {
        const used = new Set(); Object.values(R).forEach(rr => rr.ing.forEach(g => g.rows.forEach(x => { if (x.item) used.add(x.item); })));
        return GITEMS.filter(g => !used.has(g.n) && !g.staple && !g.always).map(g => g.n);
      });
      const newOrphans = rep.orphans.filter(o => !baseOrphans.includes(o));
      check(newOrphans.length === 0, 'no new orphan grocery items' + (newOrphans.length ? ': ' + newOrphans.join(', ') : ''));
      await n.page.evaluate(k => openRecipe(k, null, null), key);
      const text = await n.page.innerText('#recipes');
      check(text.includes(rep.title), 'recipe detail page renders the title');
      await n.page.screenshot({ path: path.join(tmp, 'detail.png') });
      console.log('screenshot: ' + path.join(tmp, 'detail.png'));
    }
  } catch (e) { check(false, 'verify crashed: ' + e.message); }
  await browser.close(); srv.kill();
  console.log(fails.length ? `\n${fails.length} check(s) FAILED. Do not merge.` : '\nAll checks passed.');
  process.exit(fails.length ? 1 : 0);
})();
