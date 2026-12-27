// Light or dark: as the device says, until the visitor presses the button.
// This runs before the page is drawn, so it never opens in the wrong colours.
// The choice stays in this browser, and goes nowhere else.
(() => {
  const KEY = 'theme';
  const root = document.documentElement;
  const device = matchMedia('(prefers-color-scheme: dark)');
  // Read once, then only when the browser says it changed: Chrome can skip
  // saying so if something else reads the answer first, as the city does each frame.
  let deviceDark = device.matches;
  const QUERY = /\(prefers-color-scheme: (dark|light)\)/;
  const asWritten = new Map(); // Each style rule or tag that asks for a theme, and its own words.

  let choice = null;
  try { choice = localStorage.getItem(KEY); } catch { /* This browser keeps nothing. */ }

  const theme = new EventTarget();
  Object.defineProperty(theme, 'matches', { get: () => (choice ? choice === 'dark' : deviceDark) });
  /** For the page's other scripts: used like the browser's own answer about dark mode. */
  window.darkTheme = theme;

  // The page's own stylesheet, once: ones added later, by a translation tool say, can't be read.
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) if (rule.media && QUERY.test(rule.media.mediaText)) asWritten.set(rule, rule.media.mediaText);
  }

  /** Everything written for a light or dark device now answers to the choice instead. */
  function dress() {
    for (const tag of document.querySelectorAll('source[media], meta[media]')) if (QUERY.test(tag.media)) asWritten.set(tag, tag.media);
    for (const [place, words] of asWritten) {
      const now = choice ? words.replace(QUERY, (_, mode) => (mode === choice ? '(min-width: 0px)' : '(max-width: 0px)')) : words;
      if (place instanceof CSSRule) place.media.mediaText = now;
      else place.media = now;
    }
    root.style.colorScheme = choice ?? '';
    root.dataset.look = theme.matches ? 'dark' : 'light';
    const button = document.getElementById('theme');
    if (!button) return;
    const next = theme.matches ? 'light' : 'dark';
    button.ariaLabel = `Switch to ${next} mode`;
    button.title = button.ariaLabel;
    button.querySelector('.mode').textContent = `${next[0].toUpperCase()}${next.slice(1)} mode`;
  }

  function change() {
    dress();
    theme.dispatchEvent(new Event('change'));
  }
  device.addEventListener('change', (event) => {
    deviceDark = event.matches;
    if (!choice) change();
  });
  dress();
  document.addEventListener('DOMContentLoaded', () => {
    dress();
    document.getElementById('theme').addEventListener('click', () => {
      const next = theme.matches ? 'light' : 'dark';
      // Back to what the device says: nothing to remember, and it is followed again.
      choice = next === (deviceDark ? 'dark' : 'light') ? null : next;
      try {
        if (choice) localStorage.setItem(KEY, choice);
        else localStorage.removeItem(KEY);
      } catch { /* It lasts until the page is closed. */ }
      change();
    });
  });
})();
