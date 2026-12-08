(async () => {
  const settings = await getSettings();
  wireThemeToggle(settings);

  const led = document.getElementById('led');
  const boxes = document.querySelectorAll('[data-set]');
  const sync = s => {
    for (const b of boxes) b.checked = !!s[b.dataset.set];
    led.classList.toggle('off', !s.enabled);
  };
  sync(settings);

  for (const b of boxes) {
    b.addEventListener('change', async () => {
      const s = await getSettings();
      s[b.dataset.set] = b.checked;
      sync(s);
      await saveSettings(s);
    });
  }

  const cacheOut = document.getElementById('cache');
  const showCount = async () => {
    const n = (await cacheKeys()).length;
    cacheOut.textContent = String(n).padStart(4, '0') + ' saved lookups';
  };
  showCount();

  document.getElementById('clear').addEventListener('click', async () => {
    await ext.storage.local.remove(await cacheKeys());
    showCount();
  });
  document.getElementById('lists').addEventListener('click', () => ext.runtime.openOptionsPage());
})();
