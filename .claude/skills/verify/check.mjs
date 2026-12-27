import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:4173';
mkdirSync('dist/verify', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(url);
const ids = await page.locator('.lesson-link').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
if (!ids.length) errors.push('no lessons found');

for (const id of ids) {
  await page.locator(`.lesson-link[href="${id}"]`).click();
  await page.locator(`.lesson-link[href="${id}"][aria-current="page"]`).waitFor();
  let tried = 0;
  const check = async (what) => {
    tried++;
    const status = (await page.locator('.status-text').innerText()).trim();
    if (!status || status.startsWith('Something went wrong')) errors.push(`${id} ${what}: bad status`);
  };
  const press = async () => {
    const actions = page.locator('.btn-action');
    for (let i = 0; i < (await actions.count()); i++) {
      await actions.nth(i).click();
      await check(`action ${i}`);
    }
  };
  // Every combination of toggles and choices, pressing each action in each one.
  const switches = page.locator('.switch');
  const groups = page.locator('.param-choice');
  const dims = [];
  for (let i = 0; i < (await switches.count()); i++) dims.push({ n: 2, set: () => switches.nth(i).click() });
  for (let g = 0; g < (await groups.count()); g++) {
    const options = groups.nth(g).locator('.segment');
    dims.push({ n: await options.count(), set: (k) => options.nth(k).click() });
  }
  const walk = async (d) => {
    if (d === dims.length) { await check('controls'); return press(); }
    for (let k = 0; k < dims[d].n; k++) { await dims[d].set(k); await walk(d + 1); }
  };
  await walk(0);
  await page.screenshot({ path: `dist/verify/${id.slice(1)}.png`, fullPage: true });
  console.log(`${id.slice(1)}: ${tried} states checked`);
}
await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('PASS');
