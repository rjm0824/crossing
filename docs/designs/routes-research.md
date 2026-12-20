# Routes and destinations: what other boating apps do (research, Dec 20, 2026)

Step 1 of RJ's Dec 19 plan: research first, then brainstorm, then a design note.
Nothing here is decided. Planning aid, never navigation.

## The short version

1. **Every good app starts from "where are you going?", not "draw a line".**
   Search a place (or tap one on the map), then the app offers a route. Drawing
   point by point is the fallback for people who want control.
2. **Saved places and saved routes do most of the work after the first trip.**
   Orca's newest update (Dec 2026) lets the start and end come from saved spots,
   nearby marinas, recent searches, the home harbour or "where I am now".
3. **Getting a route off your own plotter is still clumsy everywhere.** The
   common, reliable path is: plotter → memory card → computer. The phone-only
   paths are the makers' own apps over boat Wi-Fi, and then the phone's
   Share button to send a `.gpx` file on.
4. **Our app is a web page, and that limits one thing:** on iPhone, a web page
   cannot appear in the Share sheet ("Open in Crossing" is not possible without
   a real App Store app). A web page **can** offer a "Load a route file" button
   that opens the iPhone Files app, which is where AirDropped, emailed and
   maker-app files end up.

## How the apps take a route or destination

| App | Search a place | Tap the map | Auto route | Saved / recent | Import a GPX on the phone |
|---|---|---|---|---|---|
| **Navionics Boating** (Garmin) | Tap a marina/point, then "Boat to" | Yes, manual route | Dock-to-dock Autorouting (paid); flags shallow legs in red; "planning only" | My Data: routes, tracks, markers | Yes, open the file from email or messages (paid feature) |
| **Savvy Navvy** | Search by name, coordinates, dropped pin or "current location" | Tap destination and stops; a dashed draft line, then "Plot route" | Yes, uses weather, tide, depth | Saved routes | Export GPX (import not clear) |
| **Aqua Map** | Not confirmed | Yes, route editor | Route Planner (NOAA charts only; ignores tide) | Archive of tracks/routes | Yes: Files app → Share → Aqua Map; also via its web account |
| **Orca** | Search, saved spots, nearby marinas and anchorages, recent searches, Home Harbor, current position | Yes; drag stops to reorder | Yes, recalculates after each change | "Spots & Routes", synced across devices | Yes: Share sheet → Orca, shows the contents before importing |
| **iNavX** | No | Yes | No | Route list | Yes: hold the file in an email or Files → "Open in iNavX" |
| **C-MAP** | Saved favourite destinations | Yes | Autorouting to favourite places, then 5-day weather along it | Saved routes | Yes, GPX import and export (free tier) |
| **Windy route planner** | No | Yes, click points | No (straight legs) | Saved routes | Website only (drag a file in); the phone app has only a distance tool. Routes made on the website show on the phone |
| **Garmin ActiveCaptain** (ideas only; stays out of our app) | Search marinas by name, then "Navigate to" | "Route To", tap points | Auto Guidance+ (needs Navionics+) | Synced with the plotter | Opens GPX from email/Files |

**Patterns worth copying**
- One clear entry point: a destination box ("Where to?") with search, saved places and the map behind it.
- A draft line first, then confirm (Savvy Navvy's dashed line, Navionics' blue line).
- Show a short summary right away: distance, time at your speed, fuel.
- A preview before importing a file (Orca).
- Remember the last few destinations and the home port, so the second trip is two taps.

**Patterns to avoid for us**
- Auto routing around shallows: that is navigation, needs chart data we don't license, and every maker warns it must be checked. We keep presets, tapped points and imported files.
- Hiding import behind a paid tier or a separate website (Windy, Navionics).

## Getting a route off your own plotter, onto a phone

| Maker | Phone-only way (no computer) | Card / USB way | Notes |
|---|---|---|---|
| **Garmin** | ActiveCaptain app: pair over the plotter's Wi-Fi, "Sync with plotter", then "Export to GPX file" and Share (save to Files, AirDrop, email) | Manage Data → Data Transfer → file type **GPX** → memory card | Older units save Garmin's own ADM files, which need converting. ActiveCaptain is fine for the captain to use; it just isn't built into our app |
| **Simrad / B&G / Lowrance** (one software family) | C-MAP app or B&G app syncs routes with the plotter over its Wi-Fi hotspot (newer units, QR pairing); then the app's GPX export | Waypoints, routes and trails → Export → choose **GPX** (not the maker's own format) → card or USB | Some older units only save their own USR format |
| **Raymarine** (Axiom) | The Raymarine app backs up routes and sends them to the phone as GPX; Orca also syncs routes with Axiom over Wi-Fi (2025) | My data → Import/export → card, standard GPX | Up to 250 routes of 500 points each |
| **Furuno** (TZtouch) | Not found in public docs | USB or SD (FAT32, 32 GB or less) → file type **GPX** | No region-only export |

**What a captain can do in about a minute, with no computer**
- **Newer Garmin, Raymarine, Simrad/B&G:** open the maker's app on the boat's Wi-Fi, sync, pick the route, tap Share → **Save to Files** (or AirDrop to their own iPhone). Then in our app: **Load a route file** → pick it. Realistic: 1 to 3 minutes the first time.
- **A friend or marina sends a `.gpx`** by email, Messages or AirDrop: tap Save to Files, then Load a route file. Under a minute.
- **Older plotters, Furuno, or a card only:** an SD card reader for iPhone (a few dollars) opens the card in the Files app. Possible, but not "a minute". Otherwise it's a computer job.

## What this means for our app (inputs for the brainstorm, not decisions)

- **One "Where to?" place** that works the same before and during a trip:
  ready-made routes, my saved routes, recent trips, "draw a new route", and
  "load a route file".
- **"Load a route file"** with a standard file picker. Read `<rte>` (a route),
  `<trk>` (a track, e.g. RJ's Garmin line) and `<wpt>` (loose points). Show a
  preview on the map and the summary before saving. Don't rely on the picker
  hiding non-GPX files (iPhone ignores that filter for odd file types); check
  the file's contents instead.
- **Our 12-point limit** on "My route" is too small for imported tracks
  (plotter tracks can have hundreds of points). Imports probably need the same
  split we already use for presets: a few named points (for the weather and
  the "Stream" rule) plus a longer line to draw.
- **No auto routing,** no course to steer. The imported line is the captain's
  own; we show it and the weather along it.
- **Privacy:** a loaded file stays on the phone (nothing new sent) unless it
  is shared to the family page as the planned route. Check `privacy.html` if
  anything new leaves the phone.
- **Bimini presets** still need RJ's chart check (list below).

### Bimini waypoints for RJ to check against a chart (`beta/js/routes.js`)

**Fort Lauderdale → Bimini**
1. Port Everglades Inlet: 26.0936 N, 80.1085 W
2. Port Everglades sea buoy: 26.0930 N, 80.0870 W
3. Gulf Stream (mid): 25.9100 N, 79.7200 W
4. Bimini approach (outside): 25.7050 N, 79.3150 W
5. Bimini (Alice Town): 25.7260 N, 79.2980 W

**Miami → Bimini**
1. Government Cut: 25.7625 N, 80.1265 W
2. Miami sea buoy: 25.7600 N, 80.0900 W
3. Gulf Stream (mid): 25.7400 N, 79.7000 W
4. Bimini approach (outside): 25.7050 N, 79.3150 W
5. Bimini (Alice Town): 25.7260 N, 79.2980 W

Both still need a NOAA tide station on the Florida side and a trip-home plan.

## Sources

Route input in apps
- Navionics Dock-to-dock Autorouting: [boot Düsseldorf news](https://www.boot.com/en/Media_News/Navionics_Boating_app_offers_Dock-to-dock_Autorouting_-_Uniquely_creates_routes_even_through_narrow_waterways), [i-Marine Apps](http://i-marineapps.blogspot.com/2015/11/navionics-autorouting.html), [Garmin: Navionics Boating app](https://www.garmin.com/en-US/garmin-technology/marine-technology/charts-and-maps/navionics-boating-app/)
- Navionics GPX import/export: [Navionics blog](https://www.navionics.com/fin/blog/post/new-gpx-import-export-and-more-for-sharing-in-the-boating-app), [Navionics features](https://navionics.com/usa/features/gpx-import-export)
- Savvy Navvy: [help: plotting a route](https://help.savvy-navvy.com/en/article/plotting-a-smart-safe-route-3fxzwx/), [App Store](https://apps.apple.com/us/app/savvy-navvy-the-boating-app/id1479182650)
- Aqua Map: [Waterway Guide: auto-routing](https://www.waterwayguide.com/knowledge-center/news-post/12604/aqua-map-now-features-auto-routing), [Waterway Guide: importing GPX](https://www.waterwayguide.com/knowledge-center/news-post/12314/downloading-importing-gpx-routes-in-your-favorite-boating-apps), [Aqua Map route editor](https://www.aquamap.app/blog/5-did-you-know/58-route-editor), [GEC account](https://www.globalaquamaps.com/blog/Aqua_Map_GEC_Account.html)
- Orca: [help: import/export GPX](https://help.getorca.com/en/articles/9065249-how-do-i-import-or-export-gpx-files-in-orca), [Orca 2026.47.1 saved marinas and route edits](https://www.marine-review.com/2026/12/software-updates/orca-2026-47-1-adds-saved-marinas-and-easier-route-edits/)
- iNavX: [Routes help](https://inavx.com/h/inavx/routes.htm), [GPS Tracklog review](https://gpstracklog.com/2012/07/inavx-marine-navigation-for-ios-review.html)
- C-MAP: [C-MAP app](https://www.c-map.com/app), [App Store](https://apps.apple.com/us/app/c-map-boating/id967289980)
- Windy: [route planner](https://www.windy.com/route-planner/boat), [community: importing GPX](https://community.windy.com/topic/27511/importing-gpx-files), [community: how to use](https://community.windy.com/topic/9596/how-to-use-a-route-planner?page=8)
- Garmin ActiveCaptain (ideas only): [planning tool](https://support.garmin.com/en-GB/?faq=GKbnfSX4LU18vdfNhFiNF9), [common questions](https://www.garmin.com/en-US/blog/marine/common-questions-new-activecaptain-users/), [Ranger Tugs: Auto Guidance](https://www.rangertugs.com/blog/how-to-set-auto-guidance-on-garmin)

Routes off a plotter
- Garmin: [GPSMAP file type for routes](https://www8.garmin.com/manuals/webhelp/gpsmap800-1000/EN-US/GUID-217163D9-1476-4D77-989D-380EA660C06A.html), [echoMAP backup](https://support.garmin.com/en-IE/?faq=3BW4SnceKn5w6o1KHL56d5), [ActiveCaptain sync (forum)](https://www.thehulltruth.com/marine-electronics-forum/899007-homeport-activecaptain-synch.html), [ActiveCaptain on Google Play](https://play.google.com/store/apps/details?id=com.garmin.android.marine&hl=en&gl=US)
- Simrad/B&G/Lowrance: [Sail with Manta: Simrad GPX export](https://sailwithmanta.com/guides/simrad-export-gpx), [B&G app](https://www.bandg.com/en-gb/bandg-app/), [C-MAP X-generation sync](https://www.c-map.com/all-charts/x-generation-of-charts/), [Hull Truth: Simrad app](https://www.thehulltruth.com/marine-electronics-forum/1227673-simrad-mobile-app.html)
- Raymarine: [Axiom manual: routes](https://www.manualslib.com/manual/1304648/Raymarine-Axiom.html?page=53), [Raymarine app (App Store)](https://apps.apple.com/us/app/raymarine/id1502278726), [Raymarine + Orca route sharing](https://www.raymarine.com/en-au/about-raymarine/newsroom/raymarine-links-with-orca-navigation-app), [Panbo](https://panbo.com/raymarine-links-with-orca-navigation-app-for-real-time-route-sharing/)
- Furuno: [Exporting and importing points, routes, tracks (PDF)](https://www.furunousa.com/-/media/sites/furuno/document_library/technical_info/miscellaneous_documents/public_tech_info/navnet_tzt2_tzt3_exporting_and_importing_points_routes_tracks_and_settings.pdf), [file formats](https://www.furunousa.com/en/knowledge_base/technical/what_file_formats_are_available_for_exporting_and_importing_gps_waypoints_and_routes)

iPhone web page limits
- Share sheet target not supported on iPhone for web apps: [iOS PWA limitations 2026](https://tappwa.com/blog/ios-pwa-limitations-2026), [Web Share Target](https://progressivewebapps.com/capabilities/share-target/)
- File picker filter unreliable on iPhone: [WebKit bug 190982](https://bugs.webkit.org/show_bug.cgi?id=190982), [caniuse: accept](https://www.caniuse.com/input-file-accept)

**Caveats:** many sources are forum posts or several years old; menu names
differ by model and software version. Nothing here was tried on a real plotter.

## Follow-up research (Dec 20, after RJ's first answers)

**Phone on the boat's NMEA network with no extra box.** Some plotters
stream NMEA over their own Wi-Fi: B&G Zeus 3S users report "NMEA over TCP"
(port 10110) built in, one way only. Garmin and Raymarine don't appear to
offer this to other apps. RJ's plotter is a Garmin GPSMAP 1242xsv: it has
NMEA 0183 sentences for routes (RTE, WPL) and lists the NMEA 2000 route
message (PGN 129285), but Garmin's manuals disagree on whether it sends or
only receives it, and its Wi-Fi is for ActiveCaptain only. A phone can't
plug into NMEA 2000 directly; it needs a gateway.
Sources: [B&G Zeus 3S over Wi-Fi (Meltemus)](https://www.meltemus.com/index.php/en/forum/qtvlm-application/659-get-nmea-data-from-b-g-zeus-3s-to-qtvlm-over-wifi),
[NMEA over Wi-Fi guide](https://logbook-app.com/en/knowledge/guides/connect-nmea),
[NMEAconnect (no Garmin/Raymarine Wi-Fi)](https://mwm.ai/apps/nmeaconnect/770189983),
[GPSMAP 1222/1242 PGN list](https://www8.garmin.com/manuals/webhelp/GUID-1D10BCD0-0E11-47B4-A319-12BED4E1FF9E/EN-US/GUID-0C4B3FAB-3E41-438C-B31E-9B5489790913.html),
[GPSMAP 10x2/12x2 PGN list](https://www8.garmin.com/manuals/webhelp/GUID-BF1B0D74-52BF-4F5B-938B-9A7556F36E8C/EN-US/GUID-0C4B3FAB-3E41-438C-B31E-9B5489790913.html),
[GPSMAP 1242xsv manual](https://manualzz.com/doc/55790897/garmin-gpsmap%C2%AE-1242xsv-touch-owner-s-manual).

**Licensing guidebook routes.** No public prices: both are "contact us" deals.
Explorer Charts (Bahamas) are licensed to Aqua Map, i-Boating and OpenCPN
(o-charts); Navionics reportedly didn't get a licence. Their routes are
drawn on the charts. Waterway Guide licenses its data to Raymarine, Savvy
Navvy, Aqua Map, iNavX and SEAiq (Aqua Map by API) and posts free GPX
routes with its navigation alerts; Bob423's ICW tracks are a separate
blogger's.
Sources: [Explorer for OpenCPN](https://twitter.com/OpenCPN_org/status/1176881799118630912),
[Explorer in i-Boating (Dec 2025)](https://blog.gpsnauticalcharts.com/2025/12/explorer-charts-for-bahamas-now.html),
[Rose Point on Explorer licensing](https://community.rosepoint.com/t/explorer-charts-for-the-bahamas/1069),
[Waterway Guide data partners](https://www.waterwayguide.com/media-kit/data-delivery-partners),
[Waterway Guide + Savvy Navvy](https://www.savvy-navvy.com/news/waterway-guide-and-marine-tech-company-savvy-navvy-enter-partnership),
[Waterway Guide GPX routes](https://www.waterwayguide.com/knowledge-center/news-post/12314/downloading-importing-gpx-routes-in-your-favorite-boating-apps),
[Bob423 ICW tracks](http://bobicw.blogspot.com/p/how-to-download-tracks_28.html).

**OpenSeaMap.** The sea-mark layer of OpenStreetMap: buoys, lights,
harbours, mapped by volunteers. Data under the ODbL (commercial use OK with
credit; changed data shared back under the same licence); tiles CC BY-SA
2.0 on a donation-run server with no clear use policy, so a commercial app
should use downloaded extracts, not their tiles. Not checked by any
hydrographic office. Bahamas and Florida coverage not yet checked.
Sources: [OpenSeaMap FAQ](https://openseamap.org/index.php?L=1&amp=&id=faq),
[Wikipedia](https://en.wikipedia.org/wiki/OpenSeaMap),
[ODbL](https://en.wikipedia.org/wiki/Open_Database_License),
[seamap (accuracy note)](https://github.com/openwatersio/seamap),
[weekly seamark extracts](https://github.com/mogpft/etmar-seezeichen).
