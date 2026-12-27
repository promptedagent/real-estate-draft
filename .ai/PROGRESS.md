# AKACAN interactive residence: progress

Speculative commercial demo by Prompted Agency. Not an official Akacan website.

## Reference plan (from the 11 supplied images, read locally only, never copied into the repo)

Exterior photo (block A, seen from the street):
- Ground floor + 10 residential floors + roof terrace. Floor 9 is taller, with a blank white wall above its windows.
- 12 bays visible; the left end is cropped, so one extra bay is assumed there.
- White render walls, continuous charcoal slab bands, frameless glass balustrades on paired black clamps, black-framed sliders with sheer curtains.
- Bay 4 is a stack of recessed loggias on floors 3 to 6. The right end is an open corner loggia with white columns on floors 3 to 5.
- Steps: terraces on the right at floors 6, 7 and 8, on the left at floor 8. Penthouse is narrower, with a dark louvred pergola on its right.
- Street side: charcoal gate beam with silver lettering, white portal leg with a slot, white guard house with a checkerboard counter, slatted gate, black and white kerbs, grey pavers with white dots, elephant-ear planting.

Apartment photos (2+1):
- Living room with grey L sofa, floral cushions, black round table, distressed rug, black TV console, aubergine tub chair, large black-framed sliders to a loggia with cream outdoor sofa and slatted table, zebra blind on the side window.
- Tray ceiling with warm LED cove. L kitchen: sage uppers, black base units, black stone, steel hood, black fridge.
- Hall with tinted mirror wardrobes and washing machine; bathroom at its end: brown-grey stone, black-framed shower, white veined marble, backlit mirror.
- Bedroom 1: grey tufted headboard, mountain view. Bedroom 2: charcoal channelled headboard, sea view. White marble-look floor throughout.

Assumed, not documented: building sides, rear, courtyard, pool, floor plates, unit mix, exact room sizes.

## Architecture decisions
- One continuous world. The demo apartment is built inside floor 4 of the building, so the tour looks out at the real courtyard and nothing is swapped mid-flight.
- Building geometry is merged per material with a floor index per vertex. Lift, dissolve, section cut and highlight run in shaders from small uniform arrays.
- Interior light is baked offline by our own small path tracer (scripts/bake.ts) for day and night, then crossfaded.
- No drei: camera rig, picking and materials are custom. No backend, no external requests, self-hosted fonts.

## Demo apartment data (second set of references, received during the build)
- A published advertisement: Block B, floor 3, 2+1, 1 bath, 100 m2, furnished, Yukari Girne (Kyrenia), GBP 220,000 (about TRY 14,553,000), let at GBP 1,300 a month.
- The photographed and modelled building is Block A ("A BLOK" sign). The tour apartment therefore sits on floor 3 of the model (A-301) and the card says that the listing figures belong to Block B.
- The advertiser's phone number is not stored anywhere in the project. WhatsApp and the form stay in demo mode until configured.

## Milestones
- [x] Preflight: write access, npm install (195 MB), WebGL on the real GPU in headless Edge
- [x] Procedural textures (`npm run textures`, about 0.7 MB)
- [x] Exterior: block A and B, gate, guard house, planting, pool, parking, town, sea, mountains, day and night
- [x] Camera rig, presets, floor picking and highlight, floor opening with generated 3D plans
- [ ] Interior of A-301, tour controls, entry and exit flights
- [ ] Interface, page, EN/TR copy, intro
- [ ] Baked light, performance governor
- [ ] Tests, QA at three viewports, production build, README
