<img src="assets/icon.svg" width="72" height="72" alt="">

# RideSyd

**Know when yours leaves.** RideSyd shows live times, a moving map and a trip planner for getting around Sydney by train, metro, light rail, bus and ferry.

**[Website](https://ficcc.github.io/ride-syd/)** · **[Live demo](https://ridesyd.web.app/)** · **[Case study](https://ficcc.github.io/ridesyd-case-study/)**

![RideSyd's live map of Sydney Harbour, with the words: Know when yours leaves](assets/social.jpg)

This repository holds the website only. The app's own code isn't here.

RideSyd is an independent app, not made or endorsed by Transport for NSW.

## What the app does

- **See what leaves next.** Search for a stop, station or wharf. The next departures are at the top, with how late or early each one is running.
- **Follow it on the map.** Every train, metro, light rail, bus and ferry that is reporting its position, on one map. If one goes quiet, RideSyd says so.
- **Plan the way there.** Choose when to leave or arrive, and swap any part of the trip for a service you like better. When RideSyd can be sure of the Opal fare, it shows that too.

| Departures | Map | Trip |
|---|---|---|
| <picture><source media="(prefers-color-scheme: dark)" srcset="assets/stop-dark.webp"><img src="assets/stop-light.webp" width="260" alt="Departures at Circular Quay Station, each with its time"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="assets/map-dark.webp"><img src="assets/map-light.webp" width="260" alt="The map of Sydney, with vehicles on it"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="assets/trip-dark.webp"><img src="assets/trip-light.webp" width="260" alt="An example trip from Newtown Station to Manly Wharf"></picture> |

The times and trip in these pictures are examples. The map is © [OpenMapTiles](https://openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright).

The Android app isn't out yet. Until then, the [live demo](https://ridesyd.web.app/) runs in your browser, with no account needed.

## What the website does

Scrolling drives a toy 333 bus down a winding road, past a stop for each part of the app. The road then runs on into a 3D Sydney, where you can take the controls:

| To | Mouse or touch | Keyboard |
|---|---|---|
| Spin and tilt | Drag | Arrow keys |
| Zoom | Pinch or scroll | + and − |
| Ride along with a vehicle | Tap it | The "Follow another" button |
| Go back to the page | "Back to the page" | Escape |

The bus and the 3D city are examples, not live.

It's made to work for everyone:

- **Light and dark.** It follows your device, and the button at the top changes it.
- **Less motion.** If your device asks for less motion, the film waits for you and the traffic stands still.
- **Keyboard, screen reader, high contrast and large text** are all catered for.
- **Saving data.** If your browser is set to save data, the film waits for you, and the 3D city loads only when you scroll to it.
- **No 3D, or no JavaScript?** Every word, picture and link is still there.

**Privacy:** no cookies, no visitor counting, and nothing loaded from other websites. If you change between light and dark, your browser remembers it on your device only.

## How it's built

Plain HTML, CSS and JavaScript, with no build step and nothing to install. [GitHub Pages](https://pages.github.com/) serves this folder as it is.

| File | What it does |
|---|---|
| `index.html` | Every word on the page |
| `styles.css` | The look, in light, dark and high contrast |
| `js/theme.js` | The light and dark button |
| `js/start.js` | The first screen's film, the flipping letters and the video player |
| `js/route.js` | Works out where the road goes and where the bus is |
| `js/road.js` | Draws the road and drives the bus as you scroll |
| `js/world.js` | Builds the 3D city |
| `js/city.js` | The ride through the city |
| `js/controls.js` | Taking the controls |
| `js/three.*.js` | Three.js, the 3D drawing library, unchanged |
| `assets/` | Pictures, films, lettering and the city's map shapes |

To see it on your own computer, download this folder and serve it with any simple web server. For example, with Python:

```sh
python -m http.server 8000
```

Then open `http://localhost:8000`. Opening `index.html` directly shows the page without its moving parts, because browsers don't run this kind of script from a file.

## Whose work is in here

Made by [ficcc](https://github.com/ficcc). The website's films and its 3D city are drawn from:

- **Map shapes** in `assets/city.bin`: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), by way of [Protomaps](https://protomaps.com/), under the [Open Database License](https://opendatacommons.org/licenses/odbl/).
- **Route lines** in `assets/city.bin`: [Transport for NSW](https://opendata.transport.nsw.gov.au/), under [Creative Commons Attribution](https://creativecommons.org/licenses/by/4.0/).
- **3D drawing**: [Three.js](https://threejs.org/), under the [MIT License](js/three-LICENSE.txt).
- **Lettering**: [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), by the Braille Institute, under the [SIL Open Font License](assets/fonts/OFL.txt).
- **Bell sound** in the video: [Kenney](https://kenney.nl/). The music is original, made for RideSyd.

The [website's credits](https://ficcc.github.io/ride-syd/#credits) name everyone else.
