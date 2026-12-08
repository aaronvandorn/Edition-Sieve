/* Edition Sieve — scoring rules.
   Pure functions, no DOM. Loaded as a content script (sets globalThis.EditionSieveRules)
   and by the popup, options page and Node tests. */
(function (root) {
  'use strict';

  // Imprints whose editions are normally edited, introduced and annotated.
  const TRUSTED = [
    'Penguin Classics', 'Penguin Modern Classics', 'Penguin Books', 'Penguin Publishing Group',
    'Penguin Random House', 'Penguin Press', 'Oxford University Press', "Oxford World's Classics",
    'OUP Oxford', 'OUP USA', 'W. W. Norton', 'Norton Critical Edition', 'Liveright',
    'Modern Library', 'Random House', "Everyman's Library", 'Knopf', 'Vintage', 'Vintage Classics',
    'Anchor', 'Broadview Press', 'Bantam Classics', 'Signet Classics', 'Barnes & Noble Classics',
    'Hackett Publishing', 'Cambridge University Press', 'Harvard University Press',
    'Belknap Press', 'Loeb Classical Library', 'Yale University Press', 'Princeton University Press',
    'University of Chicago Press', 'University of California Press', 'Columbia University Press',
    'Library of America', 'New York Review Books', 'NYRB Classics', 'Farrar, Straus and Giroux',
    'HarperCollins', 'Harper Perennial', 'Harper Perennial Modern Classics', 'Simon & Schuster',
    'Scribner', 'Macmillan', 'Picador', "St. Martin's", 'Bedford/St. Martin\'s', 'Bloomsbury',
    'Faber & Faber', 'Faber and Faber', 'Alma Classics', 'Pushkin Press', 'Mariner Books',
    'Houghton Mifflin', 'Little, Brown', 'Grove Press', 'New Directions', 'Ignatius Press',
    'Longman', 'Puffin', 'Hachette', 'Orion', 'Canongate', 'Everyman Paperbacks',
    'Restless Books', 'Archipelago Books', 'Open Letter', 'Dalkey Archive'
  ];

  // Legitimate reprint publishers: real editions, usually light on apparatus.
  const KNOWN = [
    'Dover Publications', 'Wordsworth Editions', 'Collins Classics', 'Delphi Classics',
    'Amazon Classics', 'Arcturus', 'Canterbury Classics', 'Fall River Press', 'Race Point',
    'Union Square', 'Sterling', 'Word Cloud Classics', 'Macmillan Collector\'s Library',
    'Chartwell Books', 'Puffin Classics', 'Vintage Children\'s Classics'
  ];

  // Self-publishing platforms. On a public-domain classic these almost always mean a
  // re-uploaded Project Gutenberg text with no editing.
  const BLOCKED = [
    'Independently published', 'CreateSpace', 'CreateSpace Independent Publishing Platform',
    'KDP', 'Kindle Direct Publishing', 'Amazon Digital Services LLC KDP', 'Lulu',
    'Lulu.com', 'Draft2Digital', 'Smashwords', 'BookRix', 'Publish Drive', 'PublishDrive',
    'Public Domain', 'Unknown'
  ];

  // Title words common on low-effort public-domain uploads.
  const TITLE_FLAGS = [
    'annotated', 'illustrated', 'unabridged', 'classic edition', 'original edition',
    'original version', 'the original classic', 'complete works', 'collected works',
    'with biography', 'bestseller', 'best seller', 'deluxe edition', 'kindle edition',
    'free audiobook', 'summary', 'study guide included', 'active table of contents',
    'active toc', 'linked toc', 'formatted for kindle', 'optimized for kindle'
  ];

  const DEFAULTS = Object.freeze({
    enabled: true,
    hideLow: true,
    hideUnverified: false,
    sortGood: false,
    theme: 'light',
    concurrency: 2,
    trusted: TRUSTED,
    known: KNOWN,
    blocked: BLOCKED,
    titleFlags: TITLE_FLAGS
  });

  // Roles shown in Amazon's byline, e.g. "Jane Austen (Author), Vivien Jones (Introduction)".
  const ROLE_WEIGHTS = [
    ['introduction', 2, 'Introduction by'],
    ['intro', 2, 'Introduction by'],
    ['editor', 2, 'Edited by'],
    ['edited', 2, 'Edited by'],
    ['notes', 2, 'Notes by'],
    ['foreword', 2, 'Foreword by'],
    ['afterword', 2, 'Afterword by'],
    ['preface', 2, 'Preface by'],
    ['commentary', 2, 'Commentary by'],
    ['annotator', 2, 'Annotated by'],
    ['annotations', 2, 'Annotated by'],
    ['translator', 1, 'Translated by'],
    ['translation', 1, 'Translated by'],
    ['illustrator', 1, 'Illustrated by']
  ];
  const CONTRIB_CAP = 4;
  const TITLE_CAP = 2;

  const TIERS = [
    { id: 'scholarly', min: 4, label: 'Scholarly', rank: 0 },
    { id: 'publisher', min: 1, label: 'Publisher', rank: 1 },
    { id: 'unverified', min: -1, label: 'Unverified', rank: 2 },
    { id: 'low', min: -Infinity, label: 'Low-effort', rank: 3 }
  ];

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/[‘’']/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  // Whole-word containment, so "Lulu" doesn't match "Tallulah Press".
  function matches(haystack, entry) {
    const e = norm(entry);
    if (!e) return false;
    return (' ' + norm(haystack) + ' ').includes(' ' + e + ' ');
  }

  function firstMatch(haystack, list) {
    if (!haystack) return null;
    // Prefer the longest entry, so "Penguin Classics" wins over "Penguin Books" style overlaps.
    let best = null;
    for (const entry of list || []) {
      if (matches(haystack, entry) && (!best || norm(entry).length > norm(best).length)) best = entry;
    }
    return best;
  }

  function roleInfo(role) {
    const r = norm(role);
    if (!r || r === 'author') return null;
    for (const [key, weight, phrase] of ROLE_WEIGHTS) {
      if ((' ' + r + ' ').includes(' ' + key)) return { weight, phrase };
    }
    return null;
  }

  function tierFor(score) {
    return TIERS.find(t => score >= t.min);
  }

  /* info: { title, publisher, series, contributors: [{name, role}], price: {amount, currency}|null }
     Returns { score, tier, label, rank, reasons: [{text, delta}] } */
  function score(info, settings) {
    const s = Object.assign({}, DEFAULTS, settings || {});
    const reasons = [];
    let total = 0;
    const add = (delta, text) => { total += delta; reasons.push({ delta, text }); };

    const publisher = (info.publisher || '').trim();
    const series = (info.series || '').trim();
    const contributors = info.contributors || [];
    const authors = contributors.filter(c => !c.role || norm(c.role) === 'author');

    const blocked = firstMatch(publisher, s.blocked);
    const trusted = blocked ? null : (firstMatch(publisher, s.trusted) || firstMatch(series, s.trusted));
    const known = blocked || trusted ? null : (firstMatch(publisher, s.known) || firstMatch(series, s.known));

    if (blocked) {
      add(-4, 'Self-publishing platform: ' + publisher);
    } else if (trusted) {
      const viaSeries = !firstMatch(publisher, s.trusted);
      add(4, viaSeries ? 'Trusted series: ' + series : 'Trusted publisher: ' + publisher);
    } else if (known) {
      add(1, 'Reprint publisher: ' + (firstMatch(publisher, s.known) ? publisher : series));
    } else if (!publisher) {
      add(-2, 'No publisher listed');
    } else if (authors.some(a => norm(a.name) && norm(publisher).includes(norm(a.name)))) {
      add(-2, "Publisher is the author's own name");
    } else {
      add(0, 'Unrecognized publisher: ' + publisher);
    }

    // Editorial contributors.
    let contribTotal = 0;
    const seen = new Set();
    for (const c of contributors) {
      const r = roleInfo(c.role);
      if (!r || seen.has(norm(c.name) + r.phrase)) continue;
      seen.add(norm(c.name) + r.phrase);
      const delta = Math.max(0, Math.min(r.weight, CONTRIB_CAP - contribTotal));
      contribTotal += delta;
      reasons.push({ delta, text: r.phrase + ' ' + c.name });
      total += delta;
    }

    // Title spam and price only count against editions without a trusted imprint.
    if (!trusted) {
      let flagTotal = 0;
      const title = info.title || '';
      for (const flag of s.titleFlags || []) {
        if (flagTotal >= TITLE_CAP) break;
        if (matches(title, flag)) { flagTotal++; add(-1, 'Title says "' + flag + '"'); }
      }
      const p = info.price;
      if (p && typeof p.amount === 'number' && ['$', '£', '€'].includes(p.currency) && p.amount <= 0.99) {
        add(-1, 'Priced at ' + p.currency + p.amount.toFixed(2));
      }
    }

    const tier = tierFor(total);
    return { score: total, tier: tier.id, label: tier.label, rank: tier.rank, reasons };
  }

  function parseList(text) {
    return String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  }

  const api = { DEFAULTS, TIERS, norm, matches, firstMatch, roleInfo, score, parseList };
  root.EditionSieveRules = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
