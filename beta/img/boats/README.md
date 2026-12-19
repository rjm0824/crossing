# Boat pictures for the map marker

`js/tripmap.js` draws the boat on every trip map (Live, the family tracking page) from one of
these pictures, one per boat type (Batch 12b, Dec 19, 2026). The list of types, each picture
and its scale is in `js/boaticons.js`; the boat type saved in Setup picks one (`iconFor()` in
`js/setup.js`), and no type (or one it can't place) gets the walkaround.

| type | file | size | scale |
|---|---|---|---|
| Center console | `center-console.png` | 256 | 1.00 |
| Sportfish | `sportfish.png` | 384 | 1.02 |
| Walkaround (the generic) | `walkaround.png` | 384 | 1.00 |
| Express cruiser | `express-cruiser.png` | 384 | 1.00 |
| Trawler | `trawler.png` | 384 | 1.00 |
| Sailboat | `sailboat.png` | 384 | 1.18 |
| Power catamaran | `power-catamaran.png` | 384 | 1.01 |
| Sailing catamaran | `sailing-catamaran.png` | 384 | 1.25 |

## The alignment contract (every boat picture must follow it)

- A square PNG with a transparent background (256 or 384 px).
- The boat's centre line (middle of the stern to the tip of the nose) runs straight across,
  through the exact centre of the picture. Catamarans: the line between the hulls.
- The nose points right: the picture as saved shows the boat heading 90° (due east),
  hull side at the bottom.
- Don't crop, pad or re-centre a picture: the app turns it around its centre, so a picture
  that is off centre points the nose off the heading.

The app turns the picture by heading − 90°, flips it top to bottom when the boat heads west
(so the hull side never shows upside down), and draws the status stripe on the foredeck itself
(on the centre line, 70 to 86 % across at scale 1). Nothing about status goes in the picture.

## Scale

The marker's box is 44 px (`BOAT_ICON_PX` in `js/tripmap.js`) x the type's scale, rounded, and
anchored at its centre, so every boat is about the same length on the map: a sailboat's picture
has room around it for the sails, so its box is bigger. The stripe shrinks to match
(x from 50 + 20/scale to 50 + 36/scale, width 2.8/scale, in a 100-wide box).

## Adding a boat type

1. Save the picture here, following the contract above.
2. Add one line to `BOAT_ICONS` in `js/boaticons.js` (its picture and scale), and its chip name
   to `BOAT_TYPES`; add any words that should pick it to `ICON_WORDS` in `js/setup.js`.
3. Add the file to `FILES` in `sw.js` (so it shows with no signal).
