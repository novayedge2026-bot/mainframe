import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import http from 'node:http';

const OUT = '/downloads';
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJSON(path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: 9222, path }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout ' + method)); } }, 30000);
    });
  }
}

const chrome = spawn('google-chrome', [
  '--headless=new',
  '--remote-debugging-port=9222',
  '--user-data-dir=/tmp/chrome-mainframe',
  '--no-first-run',
  '--no-sandbox',
  '--hide-scrollbars',
  '--window-size=1440,900',
  '--force-device-scale-factor=1',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

let wsUrl;
for (let i = 0; i < 60; i++) {
  try {
    const v = await getJSON('/json/version');
    wsUrl = v.webSocketDebuggerUrl;
    break;
  } catch { await sleep(250); }
}
if (!wsUrl) { console.error('chrome did not start'); process.exit(1); }

const targets = await getJSON('/json/list');
const pageTarget = targets.find((t) => t.type === 'page');
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
const cdp = new CDP(ws);

await cdp.send('Page.enable');
await cdp.send('Runtime.enable');

const results = {};

async function setViewport(width, height, mobile) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
}

async function goto(url) {
  await cdp.send('Page.navigate', { url });
  await sleep(2500);
}

async function shot(name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const p = `${OUT}/${name}.png`;
  writeFileSync(p, Buffer.from(data, 'base64'));
  return p;
}

const evaluate = async (expr) => {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return { error: r.exceptionDetails.text };
  return r.result.value;
};

// ---------- MOBILE 390x844 ----------
await setViewport(390, 844, true);
await goto('http://127.0.0.1:4174/');
await sleep(900); // mid typing (~600ms delay + ~8 chars)
results.mobileMidTyping = await shot('mainframe-390-typing');

await sleep(4000);
results.mobileDone = await shot('mainframe-390-done');

results.mobileMetrics = await evaluate(`(() => {
  const bodyFont = getComputedStyle(document.body).fontFamily;
  const logo = document.querySelector('header span');
  const logoFont = getComputedStyle(logo).fontFamily;
  const fontsLoaded = [...document.fonts].map(f => ({ family: f.family, status: f.status }));
  const v = document.querySelector('video');
  return {
    bodyFont, logoFont, fontsLoaded,
    fontCheckBody: document.fonts.check('16px HelveticaNowDisplayW01-Rg'),
    fontCheckHeading: document.fonts.check('16px HelveticaNowDisplay-Medium'),
    video: { readyState: v.readyState, duration: v.duration, currentTime: v.currentTime, videoWidth: v.videoWidth, videoHeight: v.videoHeight, paused: v.paused },
    text: document.querySelectorAll('section p')[1].textContent,
    pills: [...document.querySelectorAll('section button')].map(b => b.textContent.trim()),
    navLinks: [...document.querySelectorAll('header nav a')].map(a => a.textContent),
  };
})()`);

// hamburger open
await evaluate(`document.querySelector('button[aria-label="Toggle menu"]').click()`);
await sleep(600);
results.mobileMenuOpen = await shot('mainframe-390-menu-open');
results.mobileMenuState = await evaluate(`(() => {
  const ov = document.querySelector('div[class*="z-[9]"]');
  return { opacity: getComputedStyle(ov).opacity, pointerEvents: getComputedStyle(ov).pointerEvents };
})()`);
await evaluate(`document.querySelector('button[aria-label="Toggle menu"]').click()`);
await sleep(500);

// scrub test on mobile viewport
results.scrubMobile = await evaluate(`(() => {
  const v = document.querySelector('video');
  return { before: v.currentTime, duration: v.duration, readyState: v.readyState };
})()`);
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 60, y: 400, button: 'none' });
for (let x = 60; x <= 380; x += 20) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: 400, button: 'none' });
  await sleep(30);
}
await sleep(800);
results.scrubMobileAfter = await evaluate(`document.querySelector('video').currentTime`);
results.mobileAfterScrub = await shot('mainframe-390-scrubbed');

// ---------- DESKTOP 1440x900 ----------
await setViewport(1440, 900, false);
await goto('http://127.0.0.1:4174/');
await sleep(5000);
results.desktopDone = await shot('mainframe-1440-done');

results.desktopMetrics = await evaluate(`(() => {
  const v = document.querySelector('video');
  const h = document.querySelector('header');
  return {
    bodyFont: getComputedStyle(document.body).fontFamily,
    logoFont: getComputedStyle(document.querySelector('header span')).fontFamily,
    fontCheckBody: document.fonts.check('16px HelveticaNowDisplayW01-Rg'),
    fontCheckHeading: document.fonts.check('16px HelveticaNowDisplay-Medium'),
    headerPos: getComputedStyle(h).position,
    video: { readyState: v.readyState, duration: v.duration, currentTime: v.currentTime, videoWidth: v.videoWidth },
    viewport: { w: innerWidth, h: innerHeight },
    navLinks: [...document.querySelectorAll('header nav a')].map(a => a.textContent),
    cta: document.querySelector('header > a') ? document.querySelector('header > a').textContent : null,
    pillRects: [...document.querySelectorAll('section button')].map(b => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) }; }),
    labelBlur: getComputedStyle(document.querySelector('section p')).filter,
    labelFontSize: getComputedStyle(document.querySelector('section p')).fontSize,
  };
})()`);

// desktop scrub
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200, y: 500, button: 'none' });
for (let x = 200; x <= 1200; x += 40) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: 500, button: 'none' });
  await sleep(25);
}
await sleep(1000);
results.scrubDesktopAfter = await evaluate(`document.querySelector('video').currentTime`);
results.desktopScrubbed = await shot('mainframe-1440-scrubbed');

// scrub backwards
for (let x = 1200; x >= 300; x -= 40) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: 500, button: 'none' });
  await sleep(25);
}
await sleep(1000);
results.scrubBack = await evaluate(`document.querySelector('video').currentTime`);

console.log(JSON.stringify(results, null, 2));
chrome.kill('SIGKILL');
process.exit(0);
