// Photographs the model: a still picture for devices without 3D, one for link previews and
// the rooms shown on the page.
//
//   npm run build && npm run poster && npm run build
import { mkdir, stat } from 'node:fs/promises';
import sharp from 'sharp';
import { preview } from 'vite';
import { tour } from '../src/config/index.ts';
import { launch } from './lib/browser.mjs';

const PICTURES = [
  { file: 'public/poster.webp', view: 'arrival', width: 1600, height: 1000, insets: { left: 640, right: 0, top: 84, bottom: 0 } },
  { file: 'public/poster-narrow.webp', view: 'corner', width: 860, height: 1000, insets: { left: 0, right: 0, top: 130, bottom: 30 } },
  { file: 'public/share.jpg', view: 'arrival', width: 1200, height: 630, insets: { left: 0, right: 0, top: 20, bottom: 0 } },
];

const server = await preview({ build: { outDir: process.env.DIST ?? 'dist' }, preview: { port: 4184, strictPort: false }, logLevel: 'error' });
const browser = await launch({ width: 1600, height: 1000 });
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.goto(`${server.resolvedUrls.local[0]}?debug`);
await page.waitForFunction('window.__app?.getState().introDone', { timeout: 90000 });
await page.addStyleTag({ content: '#root > :not(.scene) { visibility: hidden !important; }' });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Drawn at twice the size and reduced afterwards: smoother edges. */
const resize = async (width, height) => {
  await page.setViewport({ width, height, deviceScaleFactor: 2 });
  await wait(1200);
};
async function take(file, width, height) {
  const image = sharp(await page.screenshot({ type: 'png' })).resize(width, height);
  await (file.endsWith('.jpg') ? image.jpeg({ quality: 82, mozjpeg: true }) : image.webp({ quality: 84, effort: 6 })).toFile(file);
  console.log(`${file} ${((await stat(file)).size / 1024).toFixed(0)} kB`);
}

for (const { file, view, width, height, insets } of PICTURES) {
  await resize(width, height);
  await page.evaluate((id, frame) => {
    window.__rig.setInsets(frame, true);
    window.__rig.cut(window.__framing.presetOrbit(id, { width: innerWidth, height: innerHeight }, frame));
    window.__stage.invalidate();
  }, view, insets);
  await wait(1500);
  await take(file, width, height);
}

await mkdir('public/rooms', { recursive: true });
await page.evaluate(() => window.__app.getState().enterTour());
await page.waitForFunction("window.__rig.mode === 'walk' && window.__app.getState().room && !window.__app.getState().moving", { timeout: 60000 });
for (const [i, id] of tour.pictures.entries()) {
  const [width, height] = i ? [800, 500] : [1300, 812];
  const { position, heading } = tour.rooms.find((r) => r.id === id);
  await resize(width, height);
  for (const time of ['day', 'night']) {
    await page.evaluate(([x, z], degrees, night) => {
      const { walker } = window.__rig;
      Object.assign(walker, { x: window.__place.x + x, z: window.__place.z + z, yaw: (degrees * Math.PI) / 180, pitch: -0.05 });
      window.__app.getState().set({ night });
      window.__stage.invalidate();
    }, position, heading, time === 'night');
    await wait(2600);
    await take(`public/rooms/${id}-${time}.webp`, width, height);
  }
}
await browser.close();
await server.close();
process.exit(0);
