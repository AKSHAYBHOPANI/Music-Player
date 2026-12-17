// Runs before the page paints so the loader shows only when JavaScript works.
// (Extension pages can't run inline scripts, so this lives in its own file.)
document.documentElement.classList.add('js');
