/* Shared by the popup and options page. */
const ext = globalThis.browser || globalThis.chrome;
const R = globalThis.EditionSieveRules;

async function getSettings() {
  const got = await ext.storage.local.get('settings');
  return Object.assign({}, R.DEFAULTS, got.settings || {});
}

function saveSettings(settings) {
  return ext.storage.local.set({ settings: R.overrides(settings) });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
  const btn = document.getElementById('theme');
  if (btn) btn.textContent = theme === 'light' ? '☾ Dark' : '☀ Light';
}

async function wireThemeToggle(settings) {
  applyTheme(settings.theme);
  document.getElementById('theme').addEventListener('click', async () => {
    const s = await getSettings();
    s.theme = s.theme === 'light' ? 'dark' : 'light';
    applyTheme(s.theme);
    await saveSettings(s);
  });
}

async function cacheKeys() {
  const all = await ext.storage.local.get(null);
  return Object.keys(all).filter(k => k.startsWith('ed:'));
}
