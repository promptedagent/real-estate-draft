# AKACAN interactive residence: progress

Speculative commercial demo by Prompted Agency. Not an official Akacan website. How to run, deploy and adapt it: `README.md`.

## State on 2026-12-27
The journey is complete and works in the production build: page, opening flight, turning the building, opening any of the 10 floors, choosing a home, flight into apartment A-301, walking with collisions, return to the building and to the page. Day and night, English and Turkish, form and WhatsApp in demo mode, version without WebGL.

- [x] Exterior: block A and B, gate, guard house, planting, pool, parking, town, sea, mountains, day and night
- [x] Camera rig, presets, floor picking and highlight, floor opening with generated 3D plans
- [x] Furnished apartment A-301, light computed in advance for day and night, mirrors and reflections
- [x] Tour: WASD, arrows, mouse capture, dragging, touch stick, walks to a room, small map
- [x] Page, explorer, floor panel, cards, texts in two languages, intro with real progress and skip
- [x] Detail adapts to the speed of the device, rooms are built on a worker
- [x] Unit tests, end-to-end checks at 1440x900, 1280x800 and 390x844, README
- [ ] Not done here: other browsers than Edge, real phones, a native reader for the Turkish texts, deployment

## What was checked and how
- `npm test`: configuration, texts, routes, collisions, geometry, age of the stored light.
- `npm run e2e`: the production build in headless Edge with real mouse, keyboard and touch input. Every floor, every room, form, fullscreen, lost graphics context, links, interrupted flights, resizing in flight, console errors, outside requests, overflow in both languages.
- GPU time per frame at 1440x900 on the integrated Radeon of the build machine, high quality: 8 to 12 ms per view.
- Frame intervals in a visible Edge window (1275x679 at 150 % scaling, same machine): median 16.7 to 20.2 ms in every scene, 50 to 60 frames a second. Single long frames: up to 424 ms at the first click on "Explore" with an empty browser profile, about 120 ms with a used one, 55 to 138 ms at the first opening of a floor. Headless Edge caps its frame rate, so its intervals say nothing.
- Memory over eight rounds of the whole journey (floor, card, tour, bathroom, day and night, language, back to the page): 789 DOM nodes, 216 listeners, 61 geometries, 28 textures and 61 shader programs after every round. The heap after garbage collection goes from 19.3 to 20.0 MB and levels off.
- A clean clone installs with `npm ci`, passes the tests and builds a `dist` that is identical byte by byte.

## Architecture decisions
- One continuous world. The apartment stands inside floor 3 of the building, so the flight in needs no cut and the windows show the real surroundings.
- Building geometry is merged per material with a floor index per vertex. Lift, dissolve, section cut and highlight run in shaders from small uniform arrays.
- Interior light and exterior shade are computed offline (`scripts/bake.ts`). Fingerprints of the geometry in `scripts/bake.json` make `npm test` fail when they are out of date.
- Frames are drawn on demand. Whatever changes outside a frame calls `stage.invalidate()`.
- Solids are drawn from near to far (`src/three/order.ts`), which halved the cost of the rooms.
- No drei, no backend, no external requests, own fonts and textures.
- The display face is a corrected copy of Tenor Sans, because the original breaks Turkish (`scripts/font.py`).

## Sources of the content
- Exterior: one street photograph of block A. Ground floor, 10 residential floors, roof terrace; the left end is cropped there, so one bay is assumed. Sides, rear, courtyard, pool, floor plates and the mix of homes are assumed.
- Interior: photographs of a furnished 2+1 apartment. Room sizes are estimated.
- Price, rent, size, services and distances: one published advertisement for a home in block B, floor 3. The page says that the model shows block A.
- The photographs stay outside the repository. The advertiser's phone number is stored nowhere; WhatsApp and the form stay in demo mode until configured.

## Good to know
- Antivirus software on the build machine adds its own script to every http page. It is not part of the site.
- Five design rules of the Hallmark check are waived on purpose, with reasons, at the top of `src/styles/index.css`.
