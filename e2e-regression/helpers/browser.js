// e2e-regression/helpers/browser.js
import puppeteer from 'puppeteer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ARTIFACTS_DIR = path.resolve(__dirname, '../artifacts');

if (!fs.existsSync(ARTIFACTS_DIR)) {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

export async function launchBrowser() {
  const isHeaded = process.env.HEADED === '1';
  const chromePath =
    process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

  const launchOptions = {
    headless: isHeaded ? false : true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--window-size=1366,860',
    ],
    defaultViewport: {
      width: 1366,
      height: 860,
    },
  };

  if (fs.existsSync(chromePath)) {
    launchOptions.executablePath = chromePath;
  }

  return await puppeteer.launch(launchOptions);
}

export async function takeScreenshot(page, name) {
  const sanitized = name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${sanitized}.png`;
  const filePath = path.join(ARTIFACTS_DIR, filename);
  await page.screenshot({ path: filePath, fullPage: true });
  return filename;
}

export async function waitForCondition(
  checkFn,
  timeout = 12000,
  interval = 200,
  failureMessage = 'Timeout chờ điều kiện'
) {
  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    try {
      const res = await checkFn();
      if (res) return res;
    } catch {
      // Tiếp tục polling
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`${failureMessage} (sau ${timeout}ms)`);
}
