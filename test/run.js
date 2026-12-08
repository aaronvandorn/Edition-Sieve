// Run with: node test/run.js   (needs `npm install` in test/ for jsdom)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const F = require('./fixtures');
const R = require('../src/rules.js');
const P = require('../src/parse.js');

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const doc = html => new JSDOM(html).window.document;

/* ---------- parser ---------- */

test('parses current product layout (publisher, series, roles)', () => {
  const info = P.parseProductDoc(doc(F.penguinProduct));
  assert.strictEqual(info.title, 'Pride and Prejudice (Penguin Classics)');
  assert.strictEqual(info.publisher, 'Penguin Classics');
  assert.strictEqual(info.series, 'Penguin Classics');
  assert.deepStrictEqual(info.contributors.map(c => c.name + ':' + c.role),
    ['Jane Austen:Author', 'Vivien Jones:Editor', 'Vivien Jones:Introduction', 'Tony Tanner:Introduction']);
  assert.deepStrictEqual(info.price, { amount: 9.99, currency: '$' });
});

test('parses detail-bullet layout and strips the date', () => {
  const info = P.parseProductDoc(doc(F.spamProduct));
  assert.strictEqual(info.publisher, 'Independently published');
});

test('parses table layout and text-only byline', () => {
  const info = P.parseProductDoc(doc(F.tableProduct));
  assert.strictEqual(info.publisher, 'Penguin Books');
  assert.deepStrictEqual(info.contributors.map(c => c.role), ['Author', 'Translator']);
});

test('missing publisher reads as empty', () => {
  assert.strictEqual(P.parseProductDoc(doc(F.noPublisherProduct)).publisher, '');
});

test('detects robot check', () => {
  assert.ok(P.isCaptcha(doc(F.captcha)));
  assert.ok(!P.isCaptcha(doc(F.penguinProduct)));
});

test('search results skip widgets and ignore $0.00 Kindle Unlimited price', () => {
  const d = doc(F.searchPage);
  const rs = P.searchResults(d).map(P.parseSearchResult);
  assert.deepStrictEqual(rs.map(r => r.asin), ['B0SPAM0001', 'B002RI99IM', 'B0NOPUB001', 'B0BROKEN01']);
  assert.strictEqual(rs[1].price.amount, 9.99);
});

test('price parsing handles currencies and European decimals', () => {
  assert.deepStrictEqual(P.parsePrice('£0.99'), { amount: 0.99, currency: '£' });
  assert.deepStrictEqual(P.parsePrice('CDN$ 1,299.00'), { amount: 1299, currency: '$' });
  assert.deepStrictEqual(P.parsePrice('€1.234,56'), { amount: 1234.56, currency: '€' });
});

test('asin from URL', () => {
  assert.strictEqual(P.asinFromUrl('https://www.amazon.com/Pride-Prejudice/dp/B002RI99IM/ref=sr_1_1'), 'B002RI99IM');
  assert.strictEqual(P.asinFromUrl('https://www.amazon.com/gp/product/0141439513?x=1'), '0141439513');
});

/* ---------- rules ---------- */

test('Penguin edition with editor and intros scores Scholarly', () => {
  const r = R.score(P.parseProductDoc(doc(F.penguinProduct)));
  assert.strictEqual(r.tier, 'scholarly');
  assert.strictEqual(r.score, 8); // +4 publisher, +4 capped credits
});

test('self-published annotated upload scores Low-effort', () => {
  const info = Object.assign(P.parseProductDoc(doc(F.spamProduct)), { price: { amount: 0.99, currency: '$' } });
  const r = R.score(info);
  assert.strictEqual(r.tier, 'low');
  assert.strictEqual(r.score, -4 - 2 - 1); // platform, two title flags (cap), price
});

test('no publisher scores Low-effort', () => {
  assert.strictEqual(R.score(P.parseProductDoc(doc(F.noPublisherProduct))).tier, 'low');
});

test('unknown publisher alone is Unverified; with an intro it rises', () => {
  const base = { title: 'Middlemarch', publisher: 'Fernwood House', contributors: [{ name: 'George Eliot', role: 'Author' }] };
  assert.strictEqual(R.score(base).tier, 'unverified');
  const withIntro = Object.assign({}, base, { contributors: base.contributors.concat({ name: 'A. Scholar', role: 'Introduction' }) });
  assert.strictEqual(R.score(withIntro).tier, 'publisher');
});

test('publisher equal to author name is penalized', () => {
  const r = R.score({ title: 'Emma', publisher: 'Jane Austen', contributors: [{ name: 'Jane Austen', role: 'Author' }] });
  assert.strictEqual(r.score, -2);
});

test('whole-word matching avoids false hits', () => {
  assert.ok(!R.matches('Tallulah Press', 'Lulu'));
  assert.ok(R.matches('Lulu.com', 'Lulu'));
  assert.ok(R.matches('W. W. Norton & Company', 'W. W. Norton'));
  assert.ok(R.matches("Oxford World's Classics", "Oxford World's Classics"));
});

test('trusted publishers skip title and price penalties', () => {
  const r = R.score({ title: 'The Annotated Alice', publisher: 'W. W. Norton & Company', price: { amount: 0.99, currency: '$' } });
  assert.strictEqual(r.score, 4);
});

test('custom lists from settings are respected', () => {
  const r = R.score({ title: 'X', publisher: 'Fernwood House' }, { trusted: ['Fernwood House'] });
  assert.strictEqual(r.tier, 'scholarly');
});

/* ---------- AI hallmarks ---------- */

test('parses description and Virtual Voice', () => {
  const info = P.parseProductDoc(doc(F.aiProduct));
  assert.ok(/Embark on an unforgettable journey/.test(info.description));
  assert.strictEqual(info.virtualVoice, true);
  assert.strictEqual(P.parseProductDoc(doc(F.penguinProduct)).virtualVoice, false);
});

test('AI-disclosed, chatbot-blurbed edition is flagged and Low-effort', () => {
  const r = R.score(P.parseProductDoc(doc(F.aiProduct)));
  assert.ok(r.ai);
  assert.strictEqual(r.tier, 'low');
  const ai = r.reasons.filter(x => x.ai).map(x => x.delta);
  assert.deepStrictEqual(ai, [-3, -2, -1]);
});

test('trusted publisher with a florid blurb is not AI-flagged', () => {
  const r = R.score(P.parseProductDoc(doc(F.blurbyPenguin)));
  assert.ok(!r.ai);
  assert.strictEqual(r.tier, 'scholarly');
});

test('one or two stock phrases are not enough', () => {
  const r = R.score({ title: 'Emma', publisher: 'Fernwood House', description: 'A captivating tale and a testament to wit.' });
  assert.ok(!r.ai);
});

test('AI tool credited as contributor counts as disclosure', () => {
  const r = R.score({ title: 'Emma', publisher: 'Penguin Classics', contributors: [{ name: 'Midjourney', role: 'Illustrator' }] });
  assert.ok(r.ai);
  assert.ok(r.reasons.some(x => x.delta === -3));
});

test('"AI" inside ordinary words does not trigger', () => {
  const r = R.score({ title: 'The Rainbow (Illustrated)', publisher: 'Fernwood House', description: 'Said the captain, a fair maiden.' });
  assert.ok(!r.ai);
});

test('overrides() stores only changes from defaults', () => {
  const o = R.overrides(Object.assign({}, R.DEFAULTS, { hideAI: true }));
  assert.deepStrictEqual(o, { hideAI: true });
});

/* ---------- content script end-to-end ---------- */

function bootContent(url, html, pages, initialStore = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const data = Object.assign({}, initialStore);
  const listeners = [];
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  const fetched = [];
  w.fetch = async u => {
    fetched.push(u);
    const asin = P.asinFromUrl(u);
    const page = pages[asin];
    if (!page) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => page };
  };
  w.chrome = {
    runtime: { getURL: p => 'chrome-extension://test/' + p },
    storage: {
      local: {
        async get(k) {
          if (k === null) return Object.assign({}, data);
          const out = {};
          for (const key of [].concat(k)) if (key in data) out[key] = data[key];
          return out;
        },
        async set(obj) {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) { changes[k] = { newValue: v }; data[k] = v; }
          listeners.forEach(fn => fn(changes, 'local'));
        },
        async remove(keys) { for (const k of [].concat(keys)) delete data[k]; }
      },
      onChanged: { addListener: fn => listeners.push(fn) }
    }
  };
  for (const f of ['src/rules.js', 'src/parse.js', 'src/content.js']) {
    w.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return { w, d: w.document, data, fetched };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
async function settle(d, n) {
  for (let i = 0; i < 60; i++) {
    await wait(100);
    const done = [...d.querySelectorAll('details.es-badge')].filter(b => !['pending'].includes(b.dataset.tier));
    if (done.length >= n) return;
  }
}

test('search page: badges, hiding, panel counts, cache', async () => {
  const pages = { B0SPAM0001: F.spamProduct, B002RI99IM: F.penguinProduct, B0NOPUB001: F.noPublisherProduct };
  const { d, data, fetched } = bootContent('https://www.amazon.com/s?k=pride+and+prejudice&i=digital-text', F.searchPage, pages);
  await settle(d, 4);
  const tiers = Object.fromEntries([...d.querySelectorAll('[data-component-type="s-search-result"]')]
    .map(el => [el.dataset.asin, el.querySelector('details.es-badge').dataset.tier]));
  assert.deepStrictEqual(tiers, { B0SPAM0001: 'low', B002RI99IM: 'scholarly', B0NOPUB001: 'low', B0BROKEN01: 'error' });
  const hidden = [...d.querySelectorAll('.es-hidden')].map(e => e.dataset.asin);
  assert.deepStrictEqual(hidden.sort(), ['B0NOPUB001', 'B0SPAM0001']);
  const root = d.getElementById('edition-sieve-panel').shadowRoot;
  assert.strictEqual(root.querySelector('[data-out="scholarly"]').textContent, '1');
  assert.strictEqual(root.querySelector('[data-out="low"]').textContent, '2');
  assert.ok(data['ed:www.amazon.com:B002RI99IM'], 'lookup cached');
  assert.strictEqual(fetched.length, 4);
  // badge sits right after the title link
  const card = d.querySelector('[data-asin="B002RI99IM"] .puis-card');
  assert.strictEqual(card.querySelector('a.s-line-clamp-2').nextElementSibling.tagName, 'DETAILS');
});

test('sorting best-first reorders and restores without a rescan loop', async () => {
  const pages = { B0SPAM0001: F.spamProduct, B002RI99IM: F.penguinProduct, B0NOPUB001: F.noPublisherProduct };
  const { w, d, fetched } = bootContent('https://www.amazon.com/s?k=x', F.searchPage, pages);
  await settle(d, 4);
  const order = () => [...d.querySelectorAll('[data-component-type="s-search-result"]')].map(e => e.dataset.asin);
  const s = (await w.chrome.storage.local.get('settings')).settings || {};
  await w.chrome.storage.local.set({ settings: Object.assign({}, R.DEFAULTS, s, { sortGood: true }) });
  await wait(50);
  assert.strictEqual(order()[0], 'B002RI99IM');
  await w.chrome.storage.local.set({ settings: Object.assign({}, R.DEFAULTS, { sortGood: false }) });
  await wait(50);
  assert.deepStrictEqual(order(), ['B0SPAM0001', 'B002RI99IM', 'B0NOPUB001', 'B0BROKEN01']);
  const before = fetched.length;
  await wait(1200); // observer debounce would fire here if we were looping
  assert.strictEqual(fetched.length, before);
  assert.strictEqual(d.querySelectorAll('details.es-badge').length, 4);
});

test('robot check halts the queue and shows a warning', async () => {
  const pages = { B0SPAM0001: F.captcha, B002RI99IM: F.captcha, B0NOPUB001: F.captcha, B0BROKEN01: F.captcha };
  const { d, fetched } = bootContent('https://www.amazon.com/s?k=x', F.searchPage, pages);
  await wait(1500);
  const root = d.getElementById('edition-sieve-panel').shadowRoot;
  assert.ok(!root.querySelector('[data-out="warn"]').hidden);
  assert.ok(fetched.length <= 2, 'stopped after the first robot check(s), got ' + fetched.length);
});

test('product page gets an open badge under the byline', async () => {
  const { d } = bootContent('https://www.amazon.com/Pride-Prejudice/dp/B002RI99IM', F.penguinProduct, {});
  await wait(200);
  const badge = d.querySelector('#bylineInfo + details.es-badge');
  assert.ok(badge && badge.open);
  assert.strictEqual(badge.dataset.tier, 'scholarly');
  assert.ok(!d.getElementById('edition-sieve-panel'));
});

test('search page shows AI tag and hide-AI works', async () => {
  const html = F.searchPage.replace('B0BROKEN01', 'B0AIBOOK01');
  const pages = { B0SPAM0001: F.spamProduct, B002RI99IM: F.penguinProduct, B0NOPUB001: F.noPublisherProduct, B0AIBOOK01: F.aiProduct };
  const { w, d } = bootContent('https://www.amazon.com/s?k=x', html, pages,
    { settings: { hideLow: false } });
  await settle(d, 4);
  assert.ok(d.querySelector('[data-asin="B0AIBOOK01"] .es-ai'));
  assert.ok(!d.querySelector('[data-asin="B002RI99IM"] .es-ai'));
  assert.ok(!d.querySelector('[data-asin="B0AIBOOK01"]').classList.contains('es-hidden'));
  const root = d.getElementById('edition-sieve-panel').shadowRoot;
  assert.strictEqual(root.querySelector('[data-out="ai"]').textContent, '1');
  const box = root.querySelector('[data-set="hideAI"]');
  box.checked = true;
  box.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(50);
  assert.ok(d.querySelector('[data-asin="B0AIBOOK01"]').classList.contains('es-hidden'));
  const saved = (await w.chrome.storage.local.get('settings')).settings;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(saved)), { hideLow: false, hideAI: true });
});

test('cached lookups are reused without fetching', async () => {
  const pages = { B0SPAM0001: F.spamProduct, B002RI99IM: F.penguinProduct, B0NOPUB001: F.noPublisherProduct };
  const first = bootContent('https://www.amazon.com/s?k=x', F.searchPage, pages);
  await settle(first.d, 4);
  const second = bootContent('https://www.amazon.com/s?k=x', F.searchPage, pages, first.data);
  await settle(second.d, 4);
  assert.deepStrictEqual(second.fetched.map(u => P.asinFromUrl(u)), ['B0BROKEN01']);
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; console.log('  ok  ' + name); }
    catch (e) { console.log('FAIL  ' + name + '\n      ' + (e && e.message)); process.exitCode = 1; }
  }
  console.log(`\n${passed}/${tests.length} passed`);
})();
