;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix53-test");
// ============================================================
// NEON OVERDRIVE ONLINE // icons.js  (20261215-uifix8)
// Themed line-icon system: neon sci-fi / cyberpunk starfighter
// motifs (reactor core, radar sweep, warp ring, constellation
// star-chart, hangar crate, crosshair...) drawn as consistent
// stroke icons matching the settings gear outline style.
// No emoji, no icon font, no CDN, no AI images — hand-drawn
// SVG paths on a 24x24 grid, currentColor, round caps/joins.
// Usage: NeonIcon("gear") -> inline SVG string for innerHTML.
//        NeonIconExpand(str) expands {{icon:name}} tokens.
//        NeonStripIcons(str) removes tokens + emoji (text ctx).
//        [data-icon="name"] placeholders hydrate on load.
// ============================================================
"use strict";

const NEON_ICON_PATHS = {
  // --- core UI ---
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2A2.6 2.6 0 1 1 12 12.4V14"/><path d="M12 17.2h.01"/>',
  play: '<path d="M7 4.5 19 12 7 19.5Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m4.5 12.5 5 5L19.5 6.5"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2"/>',
  warn: '<path d="M12 3.5 21 20H3Z"/><path d="M12 10v4.5M12 17.4h.01"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3.5v4h-4"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 1 0-6.4-6.4l-1.5 1.5"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 1 0 6.4 6.4l1.5-1.5"/>',
  clipboard: '<rect x="6" y="4.5" width="12" height="16.5"/><path d="M9.5 4.5V3h5v1.5M9.5 10h5M9.5 14h5"/>',
  save: '<rect x="6" y="6" width="12" height="12"/><path d="M9 6V3M15 6V3M9 21v-3M15 21v-3M6 9H3M6 15H3M21 9h-3M21 15h-3"/><rect x="10" y="10" width="4" height="4"/>',
  upload: '<path d="M12 16V4M7 8.5 12 3.5l5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11.5l5 5 5-5M4 20h16"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  book: '<path d="M5 3.5h13v17H5zM5 3.5v17M8.5 8h6M8.5 12h6"/>',
  chat: '<path d="M4 5h16v11H9l-5 4Z"/><path d="M8 9.5h8M8 12.5h5"/>',
  key: '<circle cx="8" cy="15.5" r="4.5"/><path d="m11.2 12.3 8.3-8.3M16 7.5l3 3M13 10.5l2.5 2.5"/>',
  home: '<path d="M4 20V9.5L12 3l8 6.5V20M9 20v-6h6v6"/>',
  exit: '<path d="M14 4h5v16h-5M3 12h11M10.5 7.5 15 12l-4.5 4.5"/>',
  // --- starfighter / theme ---
  plane: '<path d="M12 2.5 15 10l6.5 4.5-6-.5L14 20l-2-1.8L10 20l-1.5-6-6 .5L9 10Z"/>',
  core: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7l3.5 5L12 17l-3.5-5Z"/><path d="M12 7v10"/>',
  engine: '<path d="M8 3h8l-1.5 7h-5Z"/><path d="M9.5 10c0 4 1 6.5 2.5 10 1.5-3.5 2.5-6 2.5-10M12 12.5v4"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-5 .3 1.2 1 2 2 2.5C10.7 8 11 5.5 12 3Z"/>',
  warp: '<circle cx="12" cy="12" r="2.2"/><path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5M12 6.5a5.5 5.5 0 0 1 5.5 5.5M12 21.5A9.5 9.5 0 0 1 2.5 12M12 17.5A5.5 5.5 0 0 1 6.5 12"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18.5 5.5"/><path d="M15.5 15.5h.01M8 9h.01"/>',
  crosshair: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  swords: '<path d="M4 20 16.5 7.5M14 4l6 6M17 3l4 4-2.5 2.5L14.5 5.5Z"/><path d="M3 15l6 6M6 12l6 6"/>',
  sword: '<path d="M5 19 16.5 7.5M14 4l6 6M17 3l4 4-2.5 2.5L14.5 5.5Z"/><path d="m3.5 15.5 5 5"/>',
  shield: '<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"/><path d="m8.5 12 2.5 2.5 4.5-4.5"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H11L9.5 21.5 19 10h-6.5Z"/>',
  boss: '<path d="M5 4c.5 3 2 4.5 4 5M19 4c-.5 3-2 4.5-4 5"/><path d="M7 9.5h10V15a5 5 0 0 1-10 0Z"/><path d="M9.5 13h.01M14.5 13h.01M10 17.5h4"/>',
  skull: '<path d="M12 3a7.5 7.5 0 0 1 7.5 7.5c0 3-1.7 4.8-3.5 5.8V20H8v-3.7C6.2 15.3 4.5 13.5 4.5 10.5A7.5 7.5 0 0 1 12 3Z"/><path d="M9 12h.01M15 12h.01M12 15.5v2"/>',
  mirror: '<ellipse cx="12" cy="10" rx="6" ry="7.5"/><path d="M9.5 6.5 14 11M12 17.5V21M8.5 21h7"/>',
  ghost: '<path d="M5.5 20v-8.5a6.5 6.5 0 0 1 13 0V20l-3.2-2.4L12 20l-3.3-2.4Z"/><path d="M9.5 11.5h.01M14.5 11.5h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 2.6 4 5.6 4 9s-1.2 6.4-4 9c-2.8-2.6-4-5.6-4-9s1.2-6.4 4-9Z"/>',
  antenna: '<path d="M12 21v-7"/><circle cx="12" cy="11" r="1.6"/><path d="M7.5 6.5a6.4 6.4 0 0 0 0 9M16.5 6.5a6.4 6.4 0 0 1 0 9M5 4a10 10 0 0 0 0 14M19 4a10 10 0 0 1 0 14"/>',
  satellite: '<rect x="9.5" y="9.5" width="5" height="5" transform="rotate(45 12 12)"/><path d="m8.5 8.5-4-4M5.5 3.5h-2v2M15.5 15.5l4 4M18.5 20.5h2v-2M3 14l4-1-1 4M21 10l-4 1 1-4"/>',
  rocket: '<path d="M12 2.5c3 2.5 4.5 6.5 4.5 10.5L12 17l-4.5-4C7.5 9 9 5 12 2.5Z"/><circle cx="12" cy="9" r="2"/><path d="M7.5 13 4 17l3.5-.5M16.5 13 20 17l-3.5-.5M10.5 17.5c.3 1.8.8 3 1.5 4 .7-1 1.2-2.2 1.5-4"/>',
  dna: '<path d="M8 3c0 6 8 6 8 9s-8 3-8 9M16 3c0 6-8 6-8 9s8 3 8 9"/><path d="M8.8 6h6.4M8.8 18h6.4M9.8 12h4.4"/>',
  virus: '<circle cx="12" cy="12" r="5"/><path d="M12 7V3.5M12 20.5V17M7 12H3.5M20.5 12H17M8.5 8.5 6 6M18 18l-2.5-2.5M15.5 8.5 18 6M6 18l2.5-2.5"/><path d="M10 11h.01M14 13.5h.01"/>',
  constellation: '<path d="m5 19 4.5-6L14 15l5-9"/><path d="M5 19h.01M9.5 13h.01M14 15h.01M19 6h.01M7 5h.01M17.5 18.5h.01"/>',
  star: '<path d="m12 3 2.6 5.6 6 .7-4.4 4.1 1.2 5.9L12 16.4l-5.4 2.9 1.2-5.9L3.4 9.3l6-.7Z"/>',
  sparkle: '<path d="M12 3l1.8 5.7L19.5 10l-5.7 1.8L12 17.5l-1.8-5.7L4.5 10l5.7-1.3Z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>',
  glow: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  hex: '<path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4Z"/><path d="M12 8l3.5 4L12 16l-3.5-4Z"/>',
  crate: '<path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16Z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5v8"/>',
  wrench: '<path d="M14.5 6.5a4.2 4.2 0 0 1 5.6-4L17.5 5l1 3 2.8.8a4.2 4.2 0 0 1-5.5 3.7L7 21.3a2 2 0 0 1-2.8-2.8l8.8-8.8a4.2 4.2 0 0 1 1.5-3.2Z"/>',
  medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="m12 11.8 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3Z"/><path d="M8.5 9.8 5.5 3h4l1 2.2M15.5 9.8 18.5 3h-4l-1 2.2"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 5.5H4a3 3 0 0 0 3.2 4M17 5.5h3a3 3 0 0 1-3.2 4M12 14v3.5M8.5 20.5h7M10 17.5h4l.7 3H9.3Z"/>',
  crown: '<path d="m3.5 18 1.8-9 4.2 3.5L12 5l2.5 7.5L18.7 9l1.8 9Z"/><path d="M4.5 21h15"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.8c-.8-1-2-1.5-3.5-1.5-2.2 0-3.7 1.1-3.7 2.7 0 3.8 7.4 2 7.4 4.9 0 1.6-1.7 2.7-3.9 2.7-1.5 0-2.8-.5-3.6-1.6M12 5.5v13"/>',
  gem: '<path d="M7 4h10l3.5 5L12 20 3.5 9Z"/><path d="M3.5 9h17M12 20 8.5 9 12 4l3.5 5Z"/>',
  gift: '<rect x="4" y="10" width="16" height="4"/><path d="M6 14v7h12v-7M12 10v11M12 10a3 3 0 1 1 3-3c0 2-3 3-3 3ZM12 10a3 3 0 1 0-3-3c0 2 3 3 3 3Z"/>',
  ticket: '<path d="M3.5 8a2.5 2.5 0 0 0 0 5v3h17v-3a2.5 2.5 0 0 1 0-5V5h-17Z"/><path d="M14 5v2M14 10.5v3M14 16.5V19"/>',
  dice: '<rect x="4" y="4" width="16" height="16"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  heart: '<path d="M12 20s-7-4.3-9-9C1.8 8 3.6 4.5 6.8 4.5c2.2 0 4 1 5.2 3 1.2-2 3-3 5.2-3 3.2 0 5 3.5 3.8 6.5-2 4.7-9 9-9 9Z"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2.5-5H21"/>',
  drop: '<path d="M12 3.5s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11Z"/>',
  wave: '<path d="M2.5 9c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3-2 4-1.5M2.5 15c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3-2 4-1.5"/>',
  magnet: '<path d="M6 3.5v8a6 6 0 0 0 12 0v-8M6 3.5h4v5H6ZM14 3.5h4v5h-4Z"/>',
  bot: '<rect x="5" y="8.5" width="14" height="10.5"/><path d="M12 8.5V4.5M8.5 4.5h7M9 13h.01M15 13h.01M9.5 16.5h5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.5 2"/>',
  music: '<path d="M9 18.5V6l10-2v11.5"/><circle cx="6.5" cy="18.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  burst: '<path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M5.5 5.5l2.8 2.8M15.7 15.7l2.8 2.8M18.5 5.5l-2.8 2.8M8.3 15.7l-2.8 2.8"/><circle cx="12" cy="12" r="2.4"/>',
  sound: '<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5Z"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  vibrate: '<rect x="8" y="3.5" width="8" height="17"/><path d="M11 17.8h2M4.5 8.5v7M19.5 8.5v7"/>',
  phone: '<rect x="7.5" y="2.5" width="9" height="19"/><path d="M11 18.8h2"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.9 1.8-1.8 0-1 .8-1.7 1.8-1.7H18a3.5 3.5 0 0 0 3.5-3.5C21.5 7.4 17.2 3.5 12 3.5Z"/><path d="M7.5 10h.01M11 7h.01M15.5 8.5h.01"/>',
  broom: '<path d="m14.5 3.5 6 6M13 7l4 4-3.5 3.5-4-4Z"/><path d="M11 12.5 4 20.5M8.5 14l-3 5M11.5 16.5l-4.5 4"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h12l-2.5 3.8 2.5 3.7h-12"/>',
  circuit: '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M6 8.2V15a3 3 0 0 0 3 3h6.8M15.8 6H11a3 3 0 0 0-3 3v1"/>',
  layers: '<path d="m12 3.5 9 4.5-9 4.5-9-4.5Z"/><path d="m3.5 12.5 8.5 4.2 8.5-4.2M3.5 16.5 12 20.7l8.5-4.2"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4ZM9 4v14M15 6v14"/>',
  pin: '<path d="M12 21s6.5-5.6 6.5-11A6.5 6.5 0 0 0 5.5 10C5.5 15.4 12 21 12 21Z"/><circle cx="12" cy="10" r="2.3"/>',
  snow: '<path d="M12 2.5v19M4 7l16 10M20 7 4 17M12 2.5 9.5 5M12 2.5 14.5 5M12 21.5 9.5 19M12 21.5l2.5-2.5"/>',
  wind: '<path d="M3 8h10a2.8 2.8 0 1 0-2.8-2.8M2 12.5h15a2.8 2.8 0 1 1-2.8 2.8M4 17h7"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19"/>',
  meteor: '<circle cx="16.5" cy="16.5" r="4"/><path d="m13.5 13.5-9-9M16 11l-7.5-7.5M11 16 3.5 8.5"/>',
  blackhole: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-18 12 12)"/>',
  chest: '<path d="M4 10.5h16V20H4Z"/><path d="M4 10.5a8 4.5 0 0 1 16 0M12 10.5V20M10 13.5h4v3h-4Z"/>',
  hand: '<path d="M8 12V6a1.6 1.6 0 0 1 3.2 0V5a1.6 1.6 0 0 1 3.2 0v1a1.6 1.6 0 0 1 3.2 0v6.5c0 4.5-2.8 8-7 8-3.2 0-5-1.6-6.8-5L2.6 12c-.5-1.2.8-2.3 1.9-1.6L8 12.8"/>',
  offline: '<path d="M4 4l16 16M9.5 6.2A10 10 0 0 1 19 9M5 9a10 10 0 0 1 2.6-2M8.2 12.5a5.5 5.5 0 0 1 7.6 0M12 16.5h.01"/>',
  party: '<path d="M5 21 8.5 10 14 15.5Z"/><path d="M13 4.5c2 0 3.5.5 5 2M17 3v3M20.5 7h-3M15.5 8l2-2"/>',
  devil: '<path d="M6 3.5C6 6 7 7.5 9 8M18 3.5c0 2.5-1 4-3 4.5"/><path d="M7.5 8.5h9V14a4.5 4.5 0 0 1-9 0Z"/><path d="M10 12h.01M14 12h.01M10.5 16.5c1 .7 2 .7 3 0"/>',
  detective: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5M8 10.5h.01M13 10.5h.01"/>',
  boomerang: '<path d="M4 5c6 1 12 6 15 14l-4.5-.5C12 13 8 9.5 3.5 8Z"/>',
  pill: '<rect x="4" y="9" width="16" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="m9 8 6 7"/>',
  tornado: '<path d="M4 4.5h16M6.5 8.5h11M8.5 12.5h7M10.5 16.5h3.5M11.5 20h1.5"/>',
  orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-24 12 12)"/>',
  chevL: '<path d="m14.5 4.5-7.5 7.5 7.5 7.5"/>',
  chevR: '<path d="m9.5 4.5 7.5 7.5-7.5 7.5"/>',
  transparency: '<rect x="3.5" y="3.5" width="12" height="12"/><rect x="8.5" y="8.5" width="12" height="12"/><path d="M8.5 8.5h7v7"/>',
  trident: '<path d="M12 21v-9M6 3.5V9a6 6 0 0 0 12 0V3.5M6 3.5 4.5 6M6 3.5 7.5 6M18 3.5 16.5 6M18 3.5 19.5 6M12 8V4"/>'
};

function NeonIcon(name, cls) {
  const inner = NEON_ICON_PATHS[name] || NEON_ICON_PATHS.hex;
  return '<svg class="neon-icon nicon' + (cls ? " " + cls : "") +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    inner + "</svg>";
}

// Expand {{icon:name}} tokens in HTML-bound strings.
function NeonIconExpand(str) {
  return String(str == null ? "" : str).replace(/\{\{icon:([a-z0-9-]+)\}\}/g,
    (m, name) => NeonIcon(name));
}

// Plain-text contexts (toast/modal/canvas): drop icon tokens and
// any pictographic emoji so text stays clean and thematic.
const NEON_EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF\uFE0F]/gu;
function NeonStripIcons(str) {
  return String(str == null ? "" : str)
    .replace(/\{\{icon:[a-z0-9-]+\}\}/g, "")
    .replace(NEON_EMOJI_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^ +| +$/gm, "");
}

// Hydrate static [data-icon] placeholders (index.html).
function NeonIconHydrate(root) {
  const scope = root || (typeof document !== "undefined" ? document : null);
  if (!scope || !scope.querySelectorAll) return 0;
  let n = 0;
  scope.querySelectorAll("[data-icon]").forEach(el => {
    const name = el.getAttribute("data-icon");
    if (!name || el.dataset.iconDone) return;
    el.innerHTML = NeonIcon(name, el.getAttribute("data-icon-cls") || "");
    el.dataset.iconDone = "1";
    n++;
  });
  return n;
}

if (typeof window !== "undefined") {
  window.NeonIcon = NeonIcon;
  window.NeonIconExpand = NeonIconExpand;
  window.NeonStripIcons = NeonStripIcons;
  window.NeonIconHydrate = NeonIconHydrate;
  window.NEON_ICON_PATHS = NEON_ICON_PATHS;
  // DOM above the loader already exists; hydrate static icons.
  try { NeonIconHydrate(document); } catch (e) { /* icons optional */ }
}
