// Apply the saved theme before the first paint. Keep this in step with src/client/theme.ts.
// It is a file, not an inline script, so the server's `script-src 'self'` policy lets it run.
// index.html loads it with a plain <script src> in <head>: no module, async or defer, so it
// blocks rendering until the theme is set. With nothing saved, FullDots is dark.
(function () {
  try {
    var saved = localStorage.getItem('fulldots-theme');
    var dark =
      saved === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
        : saved !== 'light';
    var theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0e0e0e' : '#efefef');
  } catch (error) {
    /* localStorage can be blocked; the page keeps the dark default from index.html. */
  }
  try {
    // Accent, chat text and motion. look.ts checks the values as soon as the app loads.
    var look = JSON.parse(localStorage.getItem('fulldots.look') || '{}');
    for (var key in look) document.documentElement.dataset[key] = look[key];
  } catch (error) {
    /* The defaults. */
  }
})();
