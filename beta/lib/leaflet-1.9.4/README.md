# Leaflet 1.9.4, our own copy

The map library the app draws its maps with. It used to load from cdnjs.cloudflare.com
each time a page opened. Keeping the file here means nobody outside this repository can
change the code the app runs.

- **Source:** the official `leaflet` package, version 1.9.4, from npm (`npm pack leaflet@1.9.4`).
  These files are `dist/leaflet.js`, `dist/leaflet.css`, `dist/images/` and `LICENSE`, unchanged.
- **Check:** `test/page-files.test.js` compares the two files with their known fingerprints.
  They are the ones Leaflet lists for 1.9.4 in its own install instructions.
- **Licence:** BSD 2-Clause (see `LICENSE`).
- **To update:** put the new version in a new folder named for it, change the addresses in
  the pages, `js/where-to.js`, `js/onboard.js` and `sw.js`, and update the test.
