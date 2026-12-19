// ---------- The boat pictures for the map marker, one per boat type (Batch 12b; RJ, Dec 19) ----------
// Every picture follows the same contract (img/boats/README.md): transparent, nose pointing right
// (heading 90°, due east), the stern-to-bow centre line through the exact centre (catamarans: between
// the hulls), hull side at the bottom. scale keeps every boat the same length on the map: the marker's
// box is BOAT_ICON_PX (tripmap.js, 44) x scale, rounded. The keys are the Setup chip names in lower
// case with hyphens ('Power catamaran' -> 'power-catamaran'); setup.js turns any saved type into a key.
// Plain script (a global) for the pages; module.exports for the Node checks.
var BOAT_ICONS = {
  'center-console':    { src: 'img/boats/center-console.png',    scale: 1.00 },
  'sportfish':         { src: 'img/boats/sportfish.png',         scale: 1.02 },
  'walkaround':        { src: 'img/boats/walkaround.png',        scale: 1.00 },
  'express-cruiser':   { src: 'img/boats/express-cruiser.png',   scale: 1.00 },
  'trawler':           { src: 'img/boats/trawler.png',           scale: 1.00 },
  'sailboat':          { src: 'img/boats/sailboat.png',          scale: 1.18 },
  'power-catamaran':   { src: 'img/boats/power-catamaran.png',   scale: 1.01 },
  'sailing-catamaran': { src: 'img/boats/sailing-catamaran.png', scale: 1.25 }
};
// No type saved, or one the matcher can't place (RJ's choice).
var GENERIC_ICON = 'walkaround';
// The Setup chips, in order (each one's key: lower case, spaces to hyphens).
var BOAT_TYPES = ['Center console', 'Sportfish', 'Walkaround', 'Express cruiser', 'Trawler', 'Sailboat', 'Power catamaran', 'Sailing catamaran'];

if (typeof module !== 'undefined' && module.exports) module.exports = { BOAT_ICONS: BOAT_ICONS, GENERIC_ICON: GENERIC_ICON, BOAT_TYPES: BOAT_TYPES };
