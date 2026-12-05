// ============================================================
//  main.js — entry point. Waits for the fonts (signs and graffiti
//  are painted with them) and then loads the game.
// ============================================================
const fontsReady = Promise.race([
  document.fonts.load('64px Anton'),
  new Promise((r) => setTimeout(r, 1500)),
]).catch(() => {});

fontsReady.then(() => import('./game.js')).catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  el.textContent = 'Failed to load the game: ' + err.message;
});
