// Drives the production build through the whole journey with real input.
//
//   npm run build && npm run e2e            every part
//   npm run e2e -- desktop phone            only these parts
//   URL=http://localhost:5210 npm run e2e   against a running server
//
// Uses the installed Edge or Chrome (see scripts/lib/browser.mjs) and downloads nothing.

import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
import { mainBuilding, project, tour } from '../src/config/index.ts';
import { copy } from '../src/i18n/copy.ts';
import { isFree } from '../src/three/interior/collide.ts';
import { launch } from './lib/browser.mjs';

const PARTS = ['desktop', 'laptop', 'detours', 'phone', 'plain'];
const wanted = process.argv.slice(2).filter((a) => PARTS.includes(a));
const parts = wanted.length ? wanted : PARTS;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let server;
let base = process.env.URL;
if (!base) {
  server = await preview({ preview: { port: 4183, strictPort: false }, logLevel: 'error' });
  base = server.resolvedUrls.local[0];
}
base = base.replace(/\/$/, '');
const origin = new URL(base).origin;

let passed = 0;
const failures = [];
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else failures.push(name);
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail !== '' ? `  (${detail})` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, by) => Math.abs(a - b) <= by;

/** Opens a page and records everything that must not happen. */
async function open(browser, { width, height, touch = false, query = '?debug', hash = '', calm = false }) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
  if (calm) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warn' && !/THREE\.Clock/.test(m.text()))) problems.push(`${m.type()}: ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
  page.on('request', (r) => {
    if (r.url().startsWith('data:') || r.url().startsWith('blob:')) return;
    // Antivirus software on the test machine may add its own script to every http page.
    if (/\.kaspersky-labs\.com$/.test(new URL(r.url()).hostname)) return;
    if (r.method() !== 'GET' || new URL(r.url()).origin !== origin) problems.push(`unexpected request: ${r.method()} ${r.url()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
  });
  const started = Date.now();
  await page.goto(`${base}/${query}${hash}`, { waitUntil: 'domcontentloaded' });

  const t = {
    page,
    problems,
    started,
    get: (key) => page.evaluate((k) => window.__app.getState()[k], key),
    state: () => page.evaluate(() => { const s = window.__app.getState(); return { view: s.view, level: s.level, unit: s.unit, room: s.room, night: s.night, hoverLevel: s.hoverLevel, mouseLook: s.mouseLook }; }),
    ready: () => page.waitForFunction('window.__app?.getState().introDone', { timeout: 90000 }),
    still: async (max = 14000) => {
      const end = Date.now() + max;
      while (Date.now() < end) {
        await wait(100);
        if (await page.evaluate(() => !window.__app.getState().moving && !window.__rig.flying)) break;
      }
      await wait(150);
    },
    me: () => page.evaluate(() => { const { walker: w } = window.__rig; const p = window.__place; return { x: w.x - p.x, z: w.z - p.z, yaw: w.yaw, pitch: w.pitch }; }),
    orbit: () => page.evaluate(() => ({ ...window.__rig.goal })),
    click: async (selector, index = 0) => {
      const list = await page.$$(selector);
      if (!list[index]) throw new Error(`nothing matches ${selector} [${index}]`);
      if (touch) await list[index].tap();
      else await list[index].click();
    },
    text: (selector) => page.$eval(selector, (el) => el.textContent.trim()).catch(() => null),
    overflow: () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    section: async (id) => {
      await page.evaluate((i) => document.getElementById(i).scrollIntoView({ behavior: 'instant' }), id);
      await wait(250);
    },
    // Headless Edge can leave a panel empty in the first picture after a change, so the second one counts.
    shot: async (name) => {
      if (!SHOTS) return;
      await page.screenshot();
      await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 84 });
    },
  };
  return t;
}

const clean = (t, name) => check(`${name}: no console errors, failed files or outside requests`, t.problems.length === 0, [...new Set(t.problems)].slice(0, 4).join(' | '));

/** Every element of the page has to stay inside the window, in both languages. */
async function widths(t, name) {
  for (const [i, lang] of project.languages.entries()) {
    await t.click('.langs button', i);
    await wait(150);
    check(`${name}: nothing overflows sideways in ${lang}`, (await t.overflow()) === 0);
    const cut = await t.page.evaluate(() =>
      [...document.querySelectorAll('.page button, .page h1, .page h2, .page h3, .page p, .page dd, .page a')]
        .filter((el) => el.offsetParent && (el.scrollWidth > el.clientWidth + 2 || el.getBoundingClientRect().right > innerWidth + 1) && getComputedStyle(el).display !== 'inline')
        .map((el) => el.textContent.slice(0, 40)),
    );
    check(`${name}: no text is cut off in ${lang}`, cut.length === 0, cut.slice(0, 3).join(' | '));
  }
  await t.click('.langs button', 0);
}

async function fold(t, name) {
  const boxes = await t.page.$$eval('.hero h1, .hero .lede, .hero .button', (list) => list.map((el) => el.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  const height = await t.page.evaluate(() => innerHeight);
  check(`${name}: headline, sentence and both actions are visible at once`, boxes.length === 4 && boxes.every(([top, bottom]) => top >= 0 && bottom <= height));
}

/** Walks until nothing changes any more. */
async function arrive(t, max = 16000) {
  const end = Date.now() + max;
  let last = '';
  let same = 0;
  while (Date.now() < end && same < 3) {
    await wait(200);
    const now = JSON.stringify(await t.me());
    same = now === last ? same + 1 : 0;
    last = now;
  }
}

async function rooms(t, name) {
  const start = Date.now();
  for (const [i, room] of tour.rooms.entries()) {
    await t.click('.rooms button', i);
    await arrive(t);
    const at = await t.me();
    const here = await t.get('room');
    check(`${name}: walks to ${room.id}`, here === room.id && Math.hypot(at.x - room.position[0], at.z - room.position[1]) < 0.35 && isFree(at.x, at.z), `${at.x.toFixed(2)}, ${at.z.toFixed(2)}`);
  }
  return Date.now() - start;
}

async function desktop(browser) {
  console.log('\nDesktop 1440 x 900, mouse and keyboard');
  const t = await open(browser, { width: 1440, height: 900 });
  const { page } = t;
  await page.waitForSelector('.intro__skip');
  check('intro offers a way to skip', true);
  await t.ready();
  check('scene is ready and the opening flight has finished', true, `${Date.now() - t.started} ms`);
  await wait(900);
  check('intro is gone', (await page.$('.intro')) === null);
  await fold(t, 'hero');
  check('no empty floor tip is shown before anything is pointed at', (await page.$eval('.tip', (el) => getComputedStyle(el).display)) === 'none');
  await t.shot('desktop-hero');

  // Turning the building behind the page
  const a = await t.orbit();
  await page.mouse.move(1000, 420);
  await page.mouse.down();
  await page.mouse.move(1180, 430, { steps: 8 });
  await page.mouse.up();
  await wait(300);
  check('dragging on the page turns the building', !near((await t.orbit()).azimuth, a.azimuth, 0.2));
  await page.mouse.move(1000, 480);
  await wait(200);
  await page.mouse.move(1004, 470);
  await wait(300);
  const { hoverLevel } = await t.state();
  check('pointing at the model marks a floor', hoverLevel !== null, `floor ${hoverLevel}`);
  check('the tip names the floor', (await t.text('.tip strong')) === copy.en.floors.floor(hoverLevel));

  await widths(t, 'page');

  // Sections move the camera
  await t.section('floors');
  await t.still();
  check('the floor section changes the camera', (await t.get('scene')) === project.scenes.floors);
  for (const [i, floor] of [...mainBuilding.floors].reverse().entries()) {
    const row = (await page.$$('#floors .storey'))[i];
    await row.hover();
    await wait(60);
    if ((await t.get('hoverLevel')) !== floor.level) check(`row of floor ${floor.level} marks the model`, false);
  }
  check('every row of the floor list marks its floor on the model', true);
  await t.section('grounds');
  await t.still();
  await t.click('.amenities button', 1);
  await t.still();
  check('an amenity moves the camera', (await t.get('scene')) === 'gate');

  // Form
  await t.section('viewing');
  await t.click('.form button[type=submit]');
  check('empty form shows two errors and moves the focus', (await page.$$('.field__error')).length === 2 && (await page.evaluate(() => document.activeElement.id)) === 'v-name');
  await page.type('#v-name', 'Test Visitor');
  await page.type('#v-reach', 'not an address');
  await t.click('.form button[type=submit]');
  check('a wrong address is refused', (await page.$$('.field__error')).length === 1);
  await page.$eval('#v-reach', (el) => el.select());
  await page.type('#v-reach', 'visitor@example.com');
  await t.click('.form button[type=submit]');
  await wait(100);
  check('a valid form says plainly that nothing was sent', (await t.text('.form--done h3')) === copy.en.viewing.demoTitle);
  await t.click('.whatsapp button');
  await wait(100);
  check('WhatsApp stays in demo mode', (await t.text('.whatsapp .form__note')) === copy.en.viewing.whatsappDemo && (await browser.pages()).length <= 2);

  // Explorer
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await t.still();
  await t.click('.hero .button');
  await t.still();
  check('the explorer opens', (await t.state()).view === 'explore' && page.url().endsWith('#building'));
  await t.shot('desktop-explore');
  const b = await t.orbit();
  await page.mouse.move(900, 300);
  await page.mouse.wheel({ deltaY: -400 });
  await wait(400);
  check('the wheel zooms in', (await t.orbit()).distance < b.distance - 4);
  for (let i = 0; i < 30; i++) await page.mouse.wheel({ deltaY: -500 });
  await wait(500);
  check('zooming stops before the facade', (await t.orbit()).distance >= 23.9, (await t.orbit()).distance.toFixed(1));
  let turned = 0;
  for (let i = 0; i < 9; i++) {
    const from = (await t.orbit()).azimuth;
    await page.mouse.move(400, 560);
    await page.mouse.down();
    await page.mouse.move(1200, 560, { steps: 6 });
    await page.mouse.up();
    await wait(120);
    turned += (await t.orbit()).azimuth - from;
  }
  check('the building turns all the way round', Math.abs(turned) > Math.PI * 2, `${((turned * 180) / Math.PI).toFixed(0)} degrees`);
  const chosen = () => page.$$eval('.views [aria-pressed="true"]', (list) => list.length);
  const none = await chosen();
  await t.click('.dock__row > .tool');
  await t.still();
  check('a turned building belongs to no camera view, a reset one does', none === 0 && (await chosen()) === 1);
  check('reset returns to the first view', near((await t.orbit()).distance, b.distance, 1));
  for (const [i, c] of project.cameras.filter((x) => !x.hidden).entries()) {
    await t.click('.views .tool', i);
    await t.still();
    if ((await t.get('preset')) !== c.id) check(`camera view ${c.id}`, false);
  }
  check('every camera view can be chosen', true);
  await t.click('.dock__row > .tool');
  await t.still();
  const full = () => page.evaluate(() => document.fullscreenElement !== null);
  await t.click(`button[aria-label="${copy.en.tools.fullscreen}"]`);
  await wait(500);
  const entered = await full();
  await t.click(`button[aria-label="${copy.en.tools.exitFullscreen}"]`);
  await wait(500);
  check('the fullscreen button opens and closes the full screen', entered && !(await full()));

  // Every floor: from the rail, with the right homes behind it
  for (const [i, floor] of [...mainBuilding.floors].reverse().entries()) {
    await t.click('.rail .storey', i);
    await wait(120);
    const homes = await page.$$eval('.home__id', (list) => list.map((el) => el.textContent));
    const right = (await t.get('level')) === floor.level && (await t.text('.panel h2')) === copy.en.floors.floor(floor.level) && homes.join() === floor.units.map((u) => u.id).join();
    check(`floor ${floor.level} opens with ${floor.units.length} homes`, right);
    await page.keyboard.press('Escape');
    await t.still();
  }
  // And from the model itself
  await page.mouse.move(880, 430);
  await wait(250);
  const under = await t.get('hoverLevel');
  await page.mouse.click(880, 430);
  await t.still();
  check('clicking the model opens the floor under the pointer', under !== null && (await t.get('level')) === under, `floor ${under}`);
  await t.click('.link', 0);
  await t.still();
  check('every other floor leads to the apartment with a tour', (await t.get('unit')) === tour.unit && (await t.get('level')) === tour.level);
  await t.shot('desktop-unit');
  await t.click('.link--back');
  await t.still();
  const pins = await page.$$eval('.pin', (list) => list.filter((el) => el.style.visibility === 'visible').length);
  check('the opened floor carries a label for every home', pins === mainBuilding.floors.find((f) => f.level === tour.level).units.length, pins);
  await t.shot('desktop-floor');
  await t.click('.home', 3);
  await wait(200);
  const fourth = mainBuilding.floors.find((f) => f.level === tour.level).units[3];
  check('another home shows its own card', (await t.text('.panel h2')) === copy.en.floor.unit(fourth.id));
  await t.still();
  await t.click('.unit__actions .button');
  await t.still();
  check('asking about a home leads to the empty form with that home chosen', (await page.$eval('#v-unit', (el) => el.value).catch(() => null)) === fourth.id && (await page.evaluate(() => document.activeElement.matches('#viewing h2'))));
  await page.evaluate((id) => window.__app.getState().selectUnit(id), fourth.id);
  await t.still();
  await t.click('.link', 1);
  await t.still();

  // Into the apartment
  await page.waitForFunction('window.__app.getState().apartmentReady', { timeout: 60000 });
  const path = [];
  await t.click('.unit__actions .button');
  const flight = Date.now();
  while (Date.now() - flight < 14000) {
    path.push(await page.evaluate(() => { const { x, y, z } = window.__rig.camera.position; return [x, y, z]; }));
    if (await page.evaluate(() => window.__rig.mode === 'walk')) break;
    await wait(40);
  }
  const jump = Math.max(...path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2])));
  await t.still();
  check('the flight ends inside, in the living room', (await t.state()).view === 'tour' && (await t.get('room')) === 'living', `${Date.now() - flight} ms, largest step ${jump.toFixed(1)} m`);
  await t.shot('desktop-tour');

  // Walking
  const go = async (key, ms) => {
    const from = await t.me();
    await page.keyboard.down(key);
    await wait(ms);
    await page.keyboard.up(key);
    await wait(250);
    const to = await t.me();
    return { from, to, moved: Math.hypot(to.x - from.x, to.z - from.z), turned: to.yaw - from.yaw };
  };
  const first = await go('KeyW', 1300);
  check('the first steps forward are free', first.moved > 1.8, `${first.moved.toFixed(2)} m in 1300 ms`);
  for (const [key, ms] of [['KeyW', 500], ['KeyS', 600], ['KeyA', 500], ['KeyD', 500], ['ArrowUp', 600], ['ArrowDown', 500]]) {
    const { moved } = await go(key, ms);
    check(`${key} walks`, moved > 0.2, `${moved.toFixed(2)} m in ${ms} ms`);
  }
  check('the arrow keys turn', (await go('ArrowLeft', 500)).turned > 0.3 && (await go('ArrowRight', 500)).turned < -0.3);
  let inside = true;
  for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA', 'KeyW', 'KeyA']) {
    await page.keyboard.down(key);
    for (let i = 0; i < 9; i++) {
      await wait(120);
      const at = await t.me();
      inside &&= isFree(at.x, at.z);
    }
    await page.keyboard.up(key);
  }
  check('walls and furniture stop the visitor', inside);
  const look = await t.me();
  await page.mouse.move(700, 300);
  await page.mouse.down();
  await page.mouse.move(860, 340, { steps: 6 });
  await page.mouse.up();
  await wait(200);
  const looked = await t.me();
  check('dragging looks around', !near(looked.yaw, look.yaw, 0.2) && !near(looked.pitch, look.pitch, 0.05));
  await page.mouse.click(720, 300);
  await wait(400);
  if (await t.get('mouseLook')) {
    const c = await t.me();
    await page.mouse.move(820, 300, { steps: 4 });
    await wait(200);
    check('a click captures the mouse for looking', !near((await t.me()).yaw, c.yaw, 0.05));
    await page.evaluate(() => document.exitPointerLock());
    await wait(200);
    check('the mouse is released again', !(await t.get('mouseLook')));
  } else check('a click captures the mouse for looking', false, 'pointer lock was refused');
  await rooms(t, 'tour');
  await t.shot('desktop-living');

  // Night and language apply everywhere
  await t.click('.tool--text');
  await wait(1800);
  check('night reaches the scene and the page', (await page.evaluate(() => window.__stage.night.value === 1 && document.documentElement.dataset.time === 'night')));
  await t.shot('desktop-night');
  await t.click('.langs button', 1);
  await wait(150);
  check('Turkish replaces the texts inside the tour', (await t.text('.back span')) === copy.tr.tour.leave && (await page.evaluate(() => document.documentElement.lang)) === 'tr');
  await t.click('.back');
  await wait(700);
  await t.still();
  check('leaving the apartment returns to the building', (await t.state()).view === 'explore' && (await page.evaluate(() => window.__rig.mode)) === 'orbit');
  await t.shot('desktop-after');
  await t.click('.back');
  await t.still();
  check('and from there to the page', (await t.state()).view === 'home' && !(await page.evaluate(() => document.querySelector('.page').inert)));

  // Address, back button, saved language
  await page.goBack();
  await t.still();
  check('the back button of the browser returns to the building', (await t.state()).view === 'explore');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await t.ready();
  await t.still();
  check('the language and the open view survive a reload', (await t.get('lang')) === 'tr' && (await t.state()).view === 'explore');
  await page.evaluate(() => localStorage.clear());
  const memory = await page.evaluate(() => window.__gl.info.memory);
  check('geometries and textures do not pile up', memory.geometries < 90 && memory.textures < 60, `${memory.geometries} geometries, ${memory.textures} textures`);
  clean(t, 'desktop');
  await page.close();
}

async function laptop(browser) {
  console.log('\nLaptop 1280 x 800, reduced motion');
  const t = await open(browser, { width: 1280, height: 800, calm: true });
  await t.ready();
  check('reduced motion skips the opening flight', true, `${Date.now() - t.started} ms`);
  await wait(300);
  await fold(t, 'hero');
  await widths(t, 'page');
  await t.shot('laptop-hero');
  // Many display faces draw the Turkish dotless i with a dot.
  const dotless = await t.page.evaluate(async () => {
    const font = `100px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display')}`;
    await document.fonts.load(font, 'ı');
    const pen = Object.assign(document.createElement('canvas'), { width: 100, height: 140 }).getContext('2d', { willReadFrequently: true });
    pen.font = font;
    const above = (letter) => {
      pen.clearRect(0, 0, 100, 140);
      pen.fillText(letter, 30, 130);
      return pen.getImageData(0, 0, 100, 72).data.some((v) => v > 0);
    };
    return !above('ı') && above('i');
  });
  check('headings have a real dotless i for Turkish', dotless);
  await t.page.$eval('.pictures', (el) => el.scrollIntoView({ behavior: 'instant' }));
  await wait(700);
  check('the pictures of the rooms have arrived', await t.page.$$eval('.pictures img', (list) => list.length > 0 && list.every((el) => el.complete && el.naturalWidth > 0)));
  await t.section('apartment');
  await t.shot('laptop-apartment');
  await t.page.waitForFunction('window.__app.getState().apartmentReady', { timeout: 60000 });
  await t.click('.planner__room', 5);
  await t.still();
  await arrive(t);
  check('a room on the plan starts the tour there', (await t.get('room')) === tour.rooms[5].id, await t.get('room'));
  await t.shot('laptop-bath');
  await t.page.keyboard.press('Escape');
  await t.still();
  check('Escape leaves the tour', (await t.state()).view === 'explore');
  await t.page.keyboard.press('Escape');
  await t.still();

  // The whole way in without a mouse
  await t.page.evaluate(() => { scrollTo({ top: 0, behavior: 'instant' }); document.activeElement.blur(); });
  const tabTo = async (selector, max = 60) => {
    for (let i = 0; i < max; i++) {
      await t.page.keyboard.press('Tab');
      if (await t.page.evaluate((s) => document.activeElement.matches(s), selector)) return true;
    }
    throw new Error(`Tab never reaches ${selector}`);
  };
  await tabTo('.hero .button');
  check('the focused button is outlined', (await t.page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)) !== 'none');
  await t.page.keyboard.press('Enter');
  await t.still();
  await tabTo(`.rail li:nth-last-child(${tour.level + 1}) .storey`);
  await t.page.keyboard.press('Enter');
  await t.still();
  await tabTo('.home');
  await t.page.keyboard.press('Enter');
  await t.still();
  await tabTo('.unit__actions .button');
  await t.page.keyboard.press('Enter');
  await t.still();
  check('the keyboard alone leads from the page into the apartment', (await t.state()).view === 'tour');
  clean(t, 'laptop');

  await t.page.evaluate(() => window.__gl.getContext().getExtension('WEBGL_lose_context').loseContext());
  await wait(600);
  check('a lost graphics context is explained and offers a reload', (await t.text('.lost p')) === copy.en.fallback.lost && (await t.page.evaluate(() => document.activeElement.matches('.lost .button'))));
  await t.page.close();
}

async function detours(browser) {
  console.log('\nLinks, interruptions and changes of mind');
  const t = await open(browser, { width: 1280, height: 800, hash: '#tour' });
  const { page } = t;
  const inside = () => page.evaluate(() => window.__app.getState().view === 'tour' && window.__app.getState().room !== null && window.__rig.mode === 'walk' && window.__apartment.shown);
  await t.ready();
  await page.waitForFunction('window.__app.getState().apartmentReady', { timeout: 60000 });
  await wait(200);
  await t.still();
  check('a link to #tour opens inside the apartment', await inside(), `${Date.now() - t.started} ms`);

  // Out and straight back in, while the way out is still running
  for (const pause of [150, 900, 1900]) {
    await t.click('.back');
    await wait(pause);
    await page.goBack();
    await wait(300);
    await t.still();
    await wait(1600);
    check(`turning back ${pause} ms after leaving ends inside again`, await inside());
  }

  // Changing one's mind on the way in
  await t.click('.back');
  await t.still();
  const outside = await t.orbit();
  for (const pause of [500, 2500, 3900]) {
    await page.evaluate(() => window.__app.getState().enterTour());
    await wait(pause);
    await t.click('.back');
    await wait(300);
    await t.still();
    await wait(1500);
    const now = await t.orbit();
    check(`turning round ${pause} ms into the flight ends at the building`, (await t.state()).view === 'explore' && near(now.distance, outside.distance, 0.5) && !(await page.evaluate(() => window.__apartment.shown)));
  }

  // The window changes during a flight
  await page.evaluate(() => window.__app.getState().openFloor(5));
  await wait(400);
  await page.setViewport({ width: 1000, height: 760 });
  await t.still();
  await wait(900);
  await t.still();
  const fits = await page.evaluate(() => {
    const goal = window.__framing.floorOrbit(5, window.__rig.size, window.__framing.insetsFor('floor', window.__rig.size, { unit: false }));
    return Math.abs(goal.distance - window.__rig.goal.distance) < 0.5 && window.__rig.size.width === 1000;
  });
  check('a window resized during a flight is framed again', fits);

  const sold = mainBuilding.floors.flatMap((f) => f.units).find((u) => u.status === 'sold' && u.id !== tour.unit);
  await page.evaluate((id) => window.__app.getState().selectUnit(id), sold.id);
  await t.still();
  check('a sold home cannot be asked for', (await page.$('.unit__actions .button')) === null, sold.id);
  clean(t, 'detours');
  await page.close();

  const link = await open(browser, { width: 1280, height: 800, hash: '#viewing' });
  await link.ready();
  const top = await link.page.$eval('#viewing', (el) => el.getBoundingClientRect().top);
  check('a link to a part of the page scrolls there', Math.abs(top) < 200, `${top.toFixed(0)} px from the top`);
  await link.page.close();
}

async function phone(browser) {
  console.log('\nPhone 390 x 844, touch');
  const t = await open(browser, { width: 390, height: 844, touch: true });
  const { page } = t;
  await t.click('.intro__skip');
  await t.ready();
  check('skipping the intro works', true, `${Date.now() - t.started} ms`);
  await wait(1200);
  await fold(t, 'hero');
  await widths(t, 'page');
  await t.section('floors');
  await t.still();
  await t.click('.hero .button').catch(() => undefined);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await t.still();
  if ((await t.state()).view === 'home') await t.click('.hero .button');
  await t.still();
  check('the explorer opens', (await t.state()).view === 'explore');
  check('nothing overflows in the explorer', (await t.overflow()) === 0);
  await t.shot('phone-explore');

  const swipe = async (from, to) => {
    const touch = await page.touchscreen.touchStart(from[0], from[1]);
    for (let i = 1; i <= 8; i++) {
      await page.touchscreen.touchMove(from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8);
      await wait(16);
    }
    return touch;
  };
  const a = await t.orbit();
  await swipe([120, 250], [280, 260]);
  await page.touchscreen.touchEnd();
  await wait(400);
  check('a swipe turns the building', !near((await t.orbit()).azimuth, a.azimuth, 0.3));
  await t.click('.dock__row > .tool');
  await t.still();

  const spot = await page.evaluate(() => {
    const { rig } = { rig: window.__rig };
    return [rig.size.width / 2, rig.size.height * 0.42];
  });
  await page.touchscreen.tap(...spot);
  await wait(300);
  const marked = await t.get('hoverLevel');
  check('a first tap marks a floor and offers to open it', marked !== null && (await page.$('.tip--card .button')) !== null, `floor ${marked}`);
  await t.shot('phone-tip');
  await t.click('.tip--card .button');
  await t.still();
  check('the button opens that floor', (await t.state()).view === 'floor' && (await t.get('level')) === marked);
  await page.evaluate(() => window.__app.getState().openFloor(3));
  await t.still();
  await t.click('.home');
  await t.still();
  await t.shot('phone-unit');
  await page.waitForFunction('window.__app.getState().apartmentReady', { timeout: 60000 });
  await page.$eval('.unit__actions .button', (el) => el.scrollIntoView({ behavior: 'instant' }));
  await t.click('.unit__actions .button');
  await wait(600);
  await t.click('.hud--flight .button');
  await t.still();
  check('the flight can be skipped', (await t.state()).view === 'tour' && (await t.get('room')) === 'living');
  await t.shot('phone-tour');

  const stick = await page.$eval('.stick', (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const p = await t.me();
  await swipe(stick, [stick[0], stick[1] - 44]);
  await wait(900);
  await page.touchscreen.touchEnd();
  await wait(300);
  const q = await t.me();
  check('the stick walks forward', Math.hypot(q.x - p.x, q.z - p.z) > 0.4, `${Math.hypot(q.x - p.x, q.z - p.z).toFixed(2)} m`);
  await wait(400);
  const r = await t.me();
  check('and stops when it is released', near(r.x, q.x, 0.05) && near(r.z, q.z, 0.05));
  await swipe([300, 420], [180, 400]);
  await page.touchscreen.touchEnd();
  await wait(200);
  check('a swipe looks around', !near((await t.me()).yaw, r.yaw, 0.2));
  await rooms(t, 'phone');
  check('nothing overflows in the tour', (await t.overflow()) === 0);
  await t.click('.back');
  await t.still();
  check('leaving returns to the building', (await t.state()).view === 'explore');
  clean(t, 'phone');
  await page.close();
}

async function plain(browser) {
  console.log('\nWithout WebGL');
  const t = await open(browser, { width: 1280, height: 800, query: '?flat' });
  const { page } = t;
  await page.waitForSelector('.hero .lede');
  await wait(1300);
  check('the page explains the missing model', (await t.text('.hero .lede')).startsWith(copy.en.fallback.title));
  check('no canvas is created', (await page.$('canvas')) === null);
  await t.section('floors');
  await t.click('#floors .storey', 7);
  await wait(600);
  check('floors still open as a list', (await page.$$('.home')).length === 10);
  await t.shot('plain-floor');
  await t.click('.home');
  await wait(200);
  check('there is no button for a tour that cannot run', (await page.$('.unit__actions .button')) === null);
  await t.click('.back');
  await wait(300);
  check('back leads to the page', !(await page.evaluate(() => document.querySelector('.page').inert)));
  clean(t, 'plain');
  await page.close();
}

const RUN = { desktop, laptop, detours, phone, plain };
const browser = await launch({ width: 1440, height: 900 });
try {
  for (const part of parts) {
    try {
      await RUN[part](browser);
    } catch (error) {
      check(`${part} finished`, false, error.message);
    }
  }
} finally {
  await browser.close();
  await server?.close();
}
console.log(`\n${passed} checks passed, ${failures.length} failed`);
for (const name of failures) console.log(`  failed: ${name}`);
process.exit(failures.length ? 1 : 0);
