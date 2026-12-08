(async () => {
  const LISTS = ['trusted', 'known', 'blocked', 'titleFlags', 'aiTerms', 'aiPhrases'];
  const status = document.getElementById('status');
  const conc = document.getElementById('concurrency');

  const fill = s => {
    for (const k of LISTS) document.getElementById(k).value = (s[k] || []).join('\n');
    conc.value = s.concurrency;
  };

  const settings = await getSettings();
  wireThemeToggle(settings);
  fill(settings);

  const flash = msg => {
    status.textContent = msg;
    clearTimeout(flash.t);
    flash.t = setTimeout(() => { status.textContent = ''; }, 2500);
  };

  document.getElementById('save').addEventListener('click', async () => {
    const s = await getSettings();
    for (const k of LISTS) s[k] = R.parseList(document.getElementById(k).value);
    s.concurrency = Math.max(1, Math.min(4, parseInt(conc.value, 10) || 2));
    conc.value = s.concurrency;
    await saveSettings(s);
    flash('SAVED · open Amazon tabs rescore now');
  });

  document.getElementById('reset').addEventListener('click', async () => {
    const s = await getSettings();
    for (const k of LISTS) s[k] = R.DEFAULTS[k].slice();
    s.concurrency = R.DEFAULTS.concurrency;
    fill(s);
    await saveSettings(s);
    flash('DEFAULTS RESTORED');
  });
})();
