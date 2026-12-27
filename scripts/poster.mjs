// Photographs the model: a still picture for devices without 3D and one for link previews.
//
//   npm run build && npm run poster && npm run build
import { stat } from 'node:fs/promises';
import sharp from 'sharp';
import { preview } from 'vite';
import { launch } from './lib/browser.mjs';

const PICTURES = [
  { file: 'public/poster.webp', view: 'arrival', width: 1600, height: 1000, insets: { left: 640, right: 0, top: 84, bottom: 0 } },
  { file: 'public/poster-narrow.webp', view: 'corner', width: 860, height: 1000, insets: { left: 0, right: 0, top: 130, bottom: 30 } },
  { file: 'public/share.jpg', view: 'arrival', width: 1200, height: 630, insets: { left: 0, right: 0, top: 20, bottom: 0 } },
];

const server = await preview({ preview: { port: 4184, strictPort: false }, logLevel: 'error' });
const browser = await launch({ width: 1600, height: 1000 });
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.goto(`${server.resolvedUrls.local[0]}?debug`);
await page.waitForFunction('window.__app?.getState().introDone', { timeout: 90000 });
await page.addStyleTag({ content: '#root > :not(.scene) { visibility: hidden !important; }' });

for (const { file, view, width, height, insets } of PICTURES) {
  // Twice the size, reduced afterwards: smoother edges.
  await page.setViewport({ width, height, deviceScaleFactor: 2 });
  await new Promise((r) => setTimeout(r, 1200));
  await page.evaluate((id, frame) => {
    window.__app.getState().set({ sharpness: 2 });
    window.__rig.setInsets(frame, true);
    window.__rig.cut(window.__framing.presetOrbit(id, { width: innerWidth, height: innerHeight }, frame));
    window.__stage.invalidate();
  }, view, insets);
  await new Promise((r) => setTimeout(r, 1500));
  const image = sharp(await page.screenshot({ type: 'png' })).resize(width, height);
  await (file.endsWith('.jpg') ? image.jpeg({ quality: 82, mozjpeg: true }) : image.webp({ quality: 76, effort: 6 })).toFile(file);
  console.log(`${file} ${((await stat(file)).size / 1024).toFixed(0)} kB`);
}
await browser.close();
await server.close();
process.exit(0);
