# Boat pictures for the map marker

`js/tripmap.js` draws the boat on every trip map (Live, the family tracking page) from one of
these pictures. `center-console.png` is RJ's center console (Dec 19, 2026).

## The alignment contract (every boat picture must follow it)

- 256 x 256 px PNG with a transparent background.
- The boat's centre line (middle of the stern to the tip of the nose) runs straight across,
  through the exact centre of the picture (y = 128).
- The nose points right: the picture as saved shows the boat heading 90° (due east),
  hull side at the bottom.
- Don't crop, pad or re-centre a picture: the app turns it around its centre, so a picture
  that is off centre points the nose off the heading.

The app turns the picture by heading − 90°, flips it top to bottom when the boat heads west
(so the hull side never shows upside down), and draws the status stripe on the foredeck itself
(70 to 86 % across, on the centre line). Nothing about status goes in the picture.

## Adding a boat type

1. Save the picture here, following the contract above.
2. Add one line to `BOAT_ICONS` in `js/tripmap.js`, e.g. `'Sportfish': 'img/boats/sportfish.png'`.
3. Add the file to `FILES` in `sw.js` (so it shows with no signal).
4. A picture with parts sticking out (outriggers) may need a bigger box: `BOAT_ICON_PX`.
