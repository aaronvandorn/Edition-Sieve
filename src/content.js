/* Edition Sieve — runs on Amazon search and product pages. */
(() => {
  'use strict';
  if (window.__editionSieve) return;
  window.__editionSieve = true;

  const R = globalThis.EditionSieveRules;
  const P = globalThis.EditionSieveParse;
  const ext = globalThis.browser || globalThis.chrome;
  const store = ext.storage.local;

  const CACHE_PREFIX = 'ed:' + location.hostname + ':';
  const CACHE_TTL = 30 * 24 * 3600 * 1000;
  const CACHE_VERSION = 2;
  const DELAY_MS = 450;

  // Firefox content scripts have a page-context fetch that sends the page's cookies.
  const pageFetch = (typeof content !== 'undefined' && content && content.fetch)
    ? content.fetch.bind(content) : window.fetch.bind(window);

  let settings = Object.assign({}, R.DEFAULTS);
  const items = new Map();       // asin -> { el, base, info, result, status }
  const queue = [];
  let active = 0;
  let paused = false;
  let captcha = false;
  let mutating = false;
  let panel = null;
  let showHidden = false;
  let observer = null;

  // Our own DOM changes shouldn't trigger a rescan.
  function quiet(fn) {
    mutating = true;
    try { fn(); } finally {
      if (observer) observer.takeRecords();
      mutating = false;
    }
  }

  /* ---------- settings ---------- */

  async function loadSettings() {
    const got = await store.get('settings');
    settings = Object.assign({}, R.DEFAULTS, got.settings || {});
  }

  function resolvedTheme() {
    if (settings.theme === 'auto') {
      return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return settings.theme === 'light' ? 'light' : 'dark';
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-es-theme', resolvedTheme());
    if (panel) panel.host.setAttribute('data-theme', resolvedTheme());
  }

  function injectFonts() {
    if (document.getElementById('es-fonts')) return;
    const url = f => ext.runtime.getURL('fonts/' + f);
    const style = document.createElement('style');
    style.id = 'es-fonts';
    style.textContent = `
      @font-face{font-family:'ES Archivo Narrow';font-weight:400 700;font-display:swap;src:url('${url('archivo-narrow.woff2')}') format('woff2')}
      @font-face{font-family:'ES Space Mono';font-weight:400;font-display:swap;src:url('${url('space-mono-400.woff2')}') format('woff2')}
      @font-face{font-family:'ES Space Mono';font-weight:700;font-display:swap;src:url('${url('space-mono-700.woff2')}') format('woff2')}`;
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---------- cache ---------- */

  async function cacheGet(asin) {
    const key = CACHE_PREFIX + asin;
    const got = await store.get(key);
    const hit = got[key];
    if (hit && hit.v === CACHE_VERSION && Date.now() - hit.t < CACHE_TTL) return hit.info;
    return null;
  }

  function cachePut(asin, info) {
    const slim = {
      title: info.title, publisher: info.publisher, series: info.series, contributors: info.contributors,
      description: info.description, virtualVoice: info.virtualVoice
    };
    return store.set({ [CACHE_PREFIX + asin]: { v: CACHE_VERSION, t: Date.now(), info: slim } });
  }

  /* ---------- fetching ---------- */

  function enqueue(asin) {
    queue.push(asin);
    pump();
  }

  function pump() {
    while (!paused && !captcha && active < Math.max(1, Math.min(4, settings.concurrency | 0)) && queue.length) {
      const asin = queue.shift();
      const item = items.get(asin);
      if (!item || item.status !== 'queued') continue;
      active++;
      item.status = 'loading';
      render(item);
      fetchProduct(asin)
        .then(info => {
          item.info = Object.assign({}, info, { title: info.title || item.base.title, price: item.base.price });
          item.status = 'done';
          cachePut(asin, info);
        })
        .catch(err => {
          if (err && err.captcha) {
            captcha = true;
            item.status = 'queued';
            queue.unshift(asin);
          } else {
            item.status = 'error';
            item.error = String(err && err.message || err);
          }
        })
        .finally(() => {
          active--;
          rescore(item);
          updatePanel();
          setTimeout(pump, DELAY_MS);
        });
    }
    updatePanel();
  }

  async function fetchProduct(asin) {
    const res = await pageFetch(location.origin + '/dp/' + asin, { credentials: 'include' });
    if (res.status === 503 || res.status === 429) throw Object.assign(new Error('rate limited'), { captcha: true });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (P.isCaptcha(doc)) throw Object.assign(new Error('robot check'), { captcha: true });
    const info = P.parseProductDoc(doc);
    if (!info) throw new Error('Could not read product page');
    return info;
  }

  /* ---------- scoring + rendering ---------- */

  function rescore(item) {
    item.result = item.info ? R.score(item.info, settings) : null;
    render(item);
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children || [])) if (c) node.appendChild(c);
    return node;
  }

  function badgeFor(item) {
    const r = item.result;
    const tier = r ? r.tier : item.status === 'error' ? 'error' : 'pending';
    const label = r ? r.label : item.status === 'error' ? 'Unreadable' : item.status === 'loading' ? 'Checking…' : 'Queued';

    const summary = el('summary', { class: 'es-chip' }, [
      el('span', { class: 'es-led' }),
      el('span', { class: 'es-brand', text: 'Edition' }),
      el('span', { class: 'es-label', text: label }),
      r ? el('span', { class: 'es-score', text: (r.score > 0 ? '+' : '') + r.score }) : null,
      r && r.ai ? el('span', { class: 'es-ai', text: 'AI', title: 'Shows signs of AI-generated content' }) : null
    ]);
    const body = el('div', { class: 'es-body' });
    if (r) {
      const info = item.info;
      body.appendChild(el('div', { class: 'es-row' }, [
        el('span', { class: 'es-k', text: 'Publisher' }),
        el('span', { class: 'es-v', text: info.publisher || '—' })
      ]));
      if (info.series) body.appendChild(el('div', { class: 'es-row' }, [
        el('span', { class: 'es-k', text: 'Series' }),
        el('span', { class: 'es-v', text: info.series })
      ]));
      const list = el('ul', { class: 'es-reasons' });
      for (const reason of r.reasons) {
        list.appendChild(el('li', Object.assign({ 'data-sign': reason.delta > 0 ? 'pos' : reason.delta < 0 ? 'neg' : 'zero' }, reason.ai ? { 'data-ai': '' } : {}), [
          el('span', { class: 'es-delta', text: reason.delta > 0 ? '+' + reason.delta : String(reason.delta) }),
          el('span', { text: reason.text })
        ]));
      }
      body.appendChild(list);
    } else if (item.status === 'error') {
      body.appendChild(el('div', { class: 'es-v', text: 'Could not read this product page (' + (item.error || 'unknown error') + ').' }));
    } else {
      body.appendChild(el('div', { class: 'es-v', text: 'Waiting to read the product page.' }));
    }

    const details = el('details', { class: 'es-badge', 'data-tier': tier }, [summary, body]);
    for (const evt of ['click', 'mousedown', 'mouseup']) details.addEventListener(evt, e => e.stopPropagation());
    return details;
  }

  function render(item) {
    if (!item.el || !item.el.isConnected) return;
    quiet(() => {
      const wasOpen = item.badge && item.badge.open;
      const badge = badgeFor(item);
      badge.open = !!wasOpen;
      badge.hidden = !settings.enabled;
      if (item.kind === 'product') badge.classList.add('es-product');
      if (item.badge && item.badge.isConnected) item.badge.replaceWith(badge);
      else if (item.anchor) item.anchor.insertAdjacentElement('afterend', badge);
      item.badge = badge;
      applyVisibility(item);
    });
  }

  function shouldHide(item) {
    if (!settings.enabled || showHidden || item.kind !== 'search' || !item.result) return false;
    return (settings.hideLow && item.result.tier === 'low') ||
      (settings.hideUnverified && item.result.tier === 'unverified') ||
      (settings.hideAI && item.result.ai);
  }

  function applyVisibility(item) {
    if (item.kind !== 'search') return;
    item.el.classList.toggle('es-hidden', shouldHide(item));
  }

  function applySort() {
    const results = [...items.values()].filter(i => i.kind === 'search' && i.el.isConnected);
    if (!results.length) return;
    const parent = results[0].el.parentElement;
    if (!parent || results.some(i => i.el.parentElement !== parent)) return;
    const rank = i => (settings.sortGood && settings.enabled && i.result ? i.result.rank : settings.sortGood ? 2 : 0);
    const sorted = results.slice().sort((a, b) => rank(a) - rank(b) || a.order - b.order);
    const current = [...parent.children].filter(c => results.some(i => i.el === c));
    if (current.every((c, idx) => c === sorted[idx].el)) return;
    quiet(() => {
    if (!parent.__esStart) {
      parent.__esStart = document.createComment('es-start');
      parent.__esEnd = document.createComment('es-end');
      const first = results.reduce((a, b) => a.order < b.order ? a : b).el;
      parent.insertBefore(parent.__esStart, first);
      parent.insertBefore(parent.__esEnd, first);
    }
    for (const i of sorted) parent.insertBefore(i.el, parent.__esEnd);
    });
  }

  function rescoreAll() {
    for (const item of items.values()) rescore(item);
    applySort();
    updatePanel();
  }

  /* ---------- discovery ---------- */

  let orderCounter = 0;

  async function scanSearch() {
    for (const node of P.searchResults(document)) {
      const base = P.parseSearchResult(node);
      let item = items.get(base.asin);
      if (item && item.el === node && item.badge && item.badge.isConnected) continue;
      if (!item) {
        item = { kind: 'search', status: 'queued', base, order: orderCounter++ };
        items.set(base.asin, item);
      }
      item.el = node;
      item.base = base;
      item.anchor = base.titleEl ? (base.titleEl.closest('a') || base.titleEl) : node.firstElementChild;
      if (!item.info) {
        const cached = await cacheGet(base.asin);
        if (cached) {
          item.info = Object.assign({}, cached, { title: cached.title || base.title, price: base.price });
          item.status = 'done';
        }
      }
      rescore(item);
      if (item.status === 'queued' && !queue.includes(base.asin)) enqueue(base.asin);
    }
    applySort();
    updatePanel();
  }

  function scanProduct() {
    const asin = P.productAsin(document, location.href);
    const info = P.parseProductDoc(document);
    if (!asin || !info) return false;
    let item = items.get(asin);
    if (!item) {
      item = { kind: 'product', status: 'done', base: { asin, title: info.title, price: info.price } };
      items.set(asin, item);
    }
    item.info = info;
    item.el = document.body;
    item.anchor = document.querySelector('#bylineInfo, #bylineInfo_feature_div, #byline') ||
      document.querySelector('#productTitle, #title');
    rescore(item);
    if (item.badge) item.badge.open = true;
    cachePut(asin, info);
    return true;
  }

  /* ---------- floating control panel (search pages) ---------- */

  function buildPanel() {
    const host = document.createElement('div');
    host.id = 'edition-sieve-panel';
    const root = host.attachShadow({ mode: 'open' });
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = ext.runtime.getURL('src/panel.css');
    root.appendChild(link);
    const wrap = el('div', { class: 'panel' });
    wrap.innerHTML = `
      <div class="hd">
        <span class="led"></span><b>Edition Sieve</b>
        <button class="ghost" data-act="collapse" title="Collapse">–</button>
      </div>
      <div class="bd">
        <div class="counter mono" data-out="status">—</div>
        <div class="tiers">
          <span data-tier="scholarly"><i></i>Scholarly <b class="mono" data-out="scholarly">0</b></span>
          <span data-tier="publisher"><i></i>Publisher <b class="mono" data-out="publisher">0</b></span>
          <span data-tier="unverified"><i></i>Unverified <b class="mono" data-out="unverified">0</b></span>
          <span data-tier="low"><i></i>Low-effort <b class="mono" data-out="low">0</b></span>
          <span data-tier="ai"><i></i>AI-flagged <b class="mono" data-out="ai">0</b></span>
        </div>
        <label class="sw"><input type="checkbox" data-set="hideLow"><span>Hide low-effort</span></label>
        <label class="sw"><input type="checkbox" data-set="hideUnverified"><span>Hide unverified</span></label>
        <label class="sw"><input type="checkbox" data-set="hideAI"><span>Hide AI-flagged</span></label>
        <label class="sw"><input type="checkbox" data-set="sortGood"><span>Best editions first</span></label>
        <div class="btns">
          <button data-act="peek">Show hidden</button>
          <button data-act="pause">Pause</button>
        </div>
        <div class="warn" data-out="warn" hidden></div>
      </div>`;
    root.appendChild(wrap);

    wrap.addEventListener('change', e => {
      const key = e.target.getAttribute('data-set');
      if (!key) return;
      settings[key] = e.target.checked;
      store.set({ settings: R.overrides(settings) });
    });
    wrap.addEventListener('click', e => {
      const act = e.target.getAttribute && e.target.getAttribute('data-act');
      if (act === 'collapse') {
        wrap.classList.toggle('min');
        e.target.textContent = wrap.classList.contains('min') ? '+' : '–';
      } else if (act === 'peek') {
        showHidden = !showHidden;
        for (const i of items.values()) applyVisibility(i);
        updatePanel();
      } else if (act === 'pause') {
        if (captcha) { captcha = false; paused = false; }
        else paused = !paused;
        pump();
      }
    });

    document.documentElement.appendChild(host);
    panel = { host, root: wrap };
    applyTheme();
    updatePanel();
  }

  function updatePanel() {
    if (!panel) return;
    const q = s => panel.root.querySelector(s);
    const counts = { scholarly: 0, publisher: 0, unverified: 0, low: 0, ai: 0 };
    let hidden = 0, done = 0, total = 0;
    for (const i of items.values()) {
      if (i.kind !== 'search') continue;
      total++;
      if (i.result) { counts[i.result.tier]++; done++; if (i.result.ai) counts.ai++; }
      if (i.status === 'error') done++;
      if (i.el.classList.contains('es-hidden')) hidden++;
    }
    for (const k in counts) q(`[data-out="${k}"]`).textContent = counts[k];
    const state = captcha ? 'HALTED' : paused ? 'PAUSED' : done < total ? 'READING' : 'READY';
    q('[data-out="status"]').textContent = `${state} ${String(done).padStart(2, '0')}/${String(total).padStart(2, '0')}` + (hidden ? ` · ${hidden} HID` : '');
    for (const box of panel.root.querySelectorAll('[data-set]')) box.checked = !!settings[box.getAttribute('data-set')];
    q('[data-act="peek"]').textContent = showHidden ? 'Re-hide' : 'Show hidden';
    q('[data-act="pause"]').textContent = captcha ? 'Resume' : paused ? 'Resume' : 'Pause';
    const warn = q('[data-out="warn"]');
    warn.hidden = !captcha;
    warn.textContent = captcha
      ? 'Amazon asked for a robot check. Open any product page, solve it, then press Resume.'
      : '';
    panel.root.classList.toggle('off', !settings.enabled);
  }

  /* ---------- boot ---------- */

  function observe() {
    let timer = null;
    observer = new MutationObserver(() => {
      if (mutating) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (settings.enabled) scanSearch(); }, 300);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  async function start() {
    await loadSettings();
    injectFonts();
    applyTheme();

    ext.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      settings = Object.assign({}, R.DEFAULTS, changes.settings.newValue || {});
      applyTheme();
      if (settings.enabled) boot();
      rescoreAll();
    });
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);

    if (settings.enabled) boot();
  }

  let booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    if (P.searchResults(document).length) {
      buildPanel();
      scanSearch();
      observe();
    } else {
      scanProduct();
    }
  }

  start();
})();
