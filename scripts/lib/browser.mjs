// Launches an already installed Edge or Chrome through puppeteer-core.
// Nothing is downloaded. Set BROWSER_PATH to use another Chromium build.
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

export function findBrowser() {
  const found = CANDIDATES.find((path) => existsSync(path));
  if (!found) throw new Error('No Edge or Chrome found. Set BROWSER_PATH.');
  return found;
}

export async function launch({ width = 1440, height = 900, args = [] } = {}) {
  return puppeteer.launch({
    executablePath: findBrowser(),
    headless: true,
    defaultViewport: { width, height, deviceScaleFactor: 1 },
    args: [
      '--use-angle=d3d11',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--disable-extensions',
      '--no-first-run',
      '--mute-audio',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      ...args,
    ],
  });
}
