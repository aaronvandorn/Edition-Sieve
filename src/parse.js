/* Edition Sieve — reads Amazon's page markup.
   Amazon runs several page layouts at once, so each field tries the current layout first,
   then older ones, then a plain-text search of the product details area. */
(function (root) {
  'use strict';

  const BIDI = /[‎‏‪-‮⁦-⁩]/g;

  function text(el) {
    return el ? el.textContent.replace(BIDI, '').replace(/\s+/g, ' ').trim() : '';
  }

  function cleanPublisher(raw) {
    let s = String(raw || '').replace(BIDI, '').replace(/^\s*[:\-]\s*/, '').trim();
    s = s.split(';')[0];                              // "Penguin Classics; Reprint edition (…)"
    s = s.replace(/\(\s*[^)]*\d{4}\s*\)\s*$/, '');    // trailing "(April 29, 2003)"
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function cleanSeries(raw) {
    let s = String(raw || '').replace(BIDI, '').trim();
    s = s.replace(/^part of:?\s*/i, '');
    s = s.replace(/^book\s+\S+\s+of\s+\S+\s*:\s*/i, '');   // "Book 12 of 1300: Penguin Classics"
    s = s.replace(/\(\s*[\d,]+\s+books?\s*\)\s*$/i, '');
    return s.replace(/\s+/g, ' ').trim();
  }

  // Finds a "Label : value" pair in the product details, in any of Amazon's layouts.
  const LABEL_ALIASES = { series: ['series', 'part of series'] };

  function detailValue(doc, label) {
    const key = label.toLowerCase();
    const keys = LABEL_ALIASES[key] || [key];

    // Current "rich product information" carousel, e.g. #rpi-attribute-book_details-publisher.
    const byId = doc.querySelector('[id^="rpi-attribute-"][id$="-' + key + '"] .rpi-attribute-value');
    if (text(byId)) return text(byId);
    const rpi = doc.querySelectorAll('[id^="rpi-attribute-"]');
    for (const box of rpi) {
      const l = text(box.querySelector('.rpi-attribute-label')).toLowerCase();
      if (keys.includes(l)) {
        const v = text(box.querySelector('.rpi-attribute-value'));
        if (v) return v;
      }
    }

    // Detail bullets: <span class="a-text-bold">Publisher ‏ : ‎</span> <span>…</span>
    const bolds = doc.querySelectorAll(
      '#detailBullets_feature_div .a-text-bold, #detailBulletsWrapper_feature_div .a-text-bold, #detail_bullets_id b, #detail-bullets b'
    );
    for (const b of bolds) {
      const l = text(b).replace(/[:\s]+$/, '').toLowerCase();
      if (keys.includes(l)) {
        const sib = b.nextElementSibling;
        const v = sib ? text(sib) : text(b.parentElement).slice(text(b).length);
        if (v) return v.replace(/^[:\s]+/, '');
      }
    }

    // Table layout.
    for (const th of doc.querySelectorAll('#productDetailsTable th, #prodDetails th, table.prodDetTable th')) {
      if (keys.includes(text(th).toLowerCase())) {
        const v = text(th.parentElement && th.parentElement.querySelector('td'));
        if (v) return v;
      }
    }

    // Plain-text fallback over the details area.
    const area = doc.querySelector('#detailBulletsWrapper_feature_div, #detailBullets_feature_div, #prodDetails, #productDetails_feature_div');
    if (area) {
      const re = new RegExp('(?:^|\\n|\\s)' + label + '\\s*[:\\s]\\s*([^\\n]+)', 'i');
      const m = area.textContent.replace(BIDI, '').match(re);
      if (m) return m[1].trim();
    }
    return '';
  }

  function parseContributors(doc) {
    const out = [];
    const spans = doc.querySelectorAll('#bylineInfo .author, #byline .author, #bylineInfo_feature_div .author');
    for (const span of spans) {
      const link = span.querySelector('a.contributorNameID, a.a-link-normal, a');
      const roleText = text(span.querySelector('.contribution'));
      let name = text(link);
      if (!name) name = text(span).replace(/\(.*$/, '').replace(/,\s*$/, '').trim();
      const roles = (roleText.match(/\(([^)]*)\)/) || [, ''])[1]
        .split(',').map(r => r.trim()).filter(Boolean);
      if (!name) continue;
      if (!roles.length) out.push({ name, role: 'Author' });
      for (const role of roles) out.push({ name, role });
    }
    if (out.length) return out;

    // Fallback: "by Jane Austen (Author), Vivien Jones (Introduction)"
    const line = text(doc.querySelector('#bylineInfo, #byline'));
    const re = /([^,()]+?)\s*\(([^)]+)\)/g;
    let m;
    while ((m = re.exec(line))) {
      const name = m[1].replace(/^by\s+/i, '').replace(/^and\s+/i, '').trim();
      for (const role of m[2].split(',')) if (name) out.push({ name, role: role.trim() });
    }
    return out;
  }

  function parsePrice(str) {
    const s = String(str || '').replace(BIDI, '').trim();
    const m = s.match(/([$£€₹]|CDN\$|A\$|US\$)?\s*([\d.,]+)/);
    if (!m) return null;
    let num = m[2];
    // "1.234,56" (European) vs "1,234.56"
    if (/,\d{2}$/.test(num) && !/\.\d{2}$/.test(num)) num = num.replace(/\./g, '').replace(',', '.');
    else num = num.replace(/,/g, '');
    const amount = parseFloat(num);
    if (isNaN(amount)) return null;
    let currency = m[1] || '';
    if (/\$/.test(currency)) currency = '$';
    return { amount, currency };
  }

  // Picks the purchase price from a block, ignoring the "$0.00 with Kindle Unlimited" line.
  function pickPrice(scope) {
    if (!scope) return null;
    const prices = [];
    for (const el of scope.querySelectorAll('.a-price:not([data-a-strike]) .a-offscreen, .a-color-price, #kindle-price, .kindle-price')) {
      const p = parsePrice(text(el));
      if (p) prices.push(p);
    }
    return prices.find(p => p.amount > 0) || prices[0] || null;
  }

  function isCaptcha(doc) {
    return !!doc.querySelector('form[action*="validateCaptcha"], form[action*="/errors/validateCaptcha"]') ||
      /Enter the characters you see below|Type the characters you see in this image/i.test(text(doc.body).slice(0, 4000));
  }

  function asinFromUrl(url) {
    const m = String(url || '').match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
    return m ? m[1].toUpperCase() : null;
  }

  function productAsin(doc, url) {
    const input = doc.querySelector('input#ASIN, input[name="ASIN"], input[name="ASIN.0"]');
    return (input && input.value) || asinFromUrl(url);
  }

  /* Reads a full product page. Returns null when the page isn't a product page. */
  function parseProductDoc(doc) {
    const titleEl = doc.querySelector('#productTitle, #ebooksProductTitle, #title');
    const hasDetails = doc.querySelector('[id^="rpi-attribute-"], #detailBullets_feature_div, #detailBulletsWrapper_feature_div, #prodDetails');
    if (!titleEl && !hasDetails) return null;
    let series = detailValue(doc, 'Series');
    if (!series) series = text(doc.querySelector('#seriesBulletWidget_feature_div, #seriesTitle_feature_div'));
    const descEl = doc.querySelector(
      '#bookDescription_feature_div .a-expander-content, #bookDescription_feature_div noscript, #bookDescription_feature_div, #productDescription, #editorialReviews_feature_div');
    const swatches = doc.querySelectorAll('#tmmSwatches, #MediaMatrix, #formats, #twister, [id^="tmm-grid-swatch-AUDIO"]');
    const virtualVoice = [...swatches].some(el => /virtual voice/i.test(el.textContent));
    return {
      title: text(titleEl),
      description: text(descEl).slice(0, 2000),
      virtualVoice,
      publisher: cleanPublisher(detailValue(doc, 'Publisher')),
      series: cleanSeries(series),
      contributors: parseContributors(doc),
      price: pickPrice(doc.querySelector('#tmmSwatches .selected, #tmm-grid-swatch-KINDLE, #kindle-price-column, #buybox, #corePrice_feature_div'))
    };
  }

  function searchResults(doc) {
    return Array.from(doc.querySelectorAll('[data-component-type="s-search-result"][data-asin]'))
      .filter(el => /^[A-Z0-9]{10}$/i.test(el.getAttribute('data-asin') || ''));
  }

  function parseSearchResult(el) {
    const h2 = el.querySelector('h2');
    return {
      asin: el.getAttribute('data-asin').toUpperCase(),
      title: text(h2),
      price: pickPrice(el),
      titleEl: h2
    };
  }

  const api = {
    text, cleanPublisher, cleanSeries, detailValue, parseContributors, parsePrice, pickPrice,
    isCaptcha, asinFromUrl, productAsin, parseProductDoc, searchResults, parseSearchResult
  };
  root.EditionSieveParse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
