// Optional UI checks. Requires playwright-core and Chrome. See README.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { decode } = require('../link.js');
const { pack } = require('../tools/pack.cjs');

const root = resolve(__dirname, '..');
const app = pathToFileURL(resolve(root, 'index.html')).href;
let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => browser?.close());

async function open(t, options = {}, url = app) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  if (url) await page.goto(url);
  return page;
}

test('one drag creates one undo entry and keyboard edits persist per scene', async t => {
  const page = await open(t);
  const dots = page.locator('.cell[data-voice]');
  assert.equal(await dots.count(), 21);
  await page.click('#clear');
  await page.click('.chip[data-voice=pluck]');
  const box = await page.locator('#grid').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 5, box.y + 12);
  await page.mouse.up();
  assert.equal(await dots.count(), 16);
  assert.equal(await page.locator('.cell[data-voice=pluck]').count(), 16);
  await page.click('#undo');
  assert.equal(await dots.count(), 0);
  await page.click('#redo');
  assert.equal(await dots.count(), 16);
  await page.locator('.cell[data-index="7"]').focus();
  for (const key of ['ArrowDown', '3', 'Enter']) await page.keyboard.press(key);
  assert.equal(await page.locator('.cell[data-index="6"]').getAttribute('data-voice'), 'pad');
  await page.click('#next');
  await page.click('#new');
  assert.ok(await dots.count() >= 18);
  await page.reload();
  assert.equal(await page.textContent('#title'), 'Morning Mist');
  await page.click('#previous');
  assert.equal(await dots.count(), 17);
  await page.click('#help');
  await page.click('#restore');
  assert.equal(await dots.count(), 21);
  await page.click('#undo');
  assert.equal(await dots.count(), 17);
});

test('play, pause, restart, focus mode and all four scenes', async t => {
  const page = await open(t, { reducedMotion: 'reduce' });
  await page.keyboard.press('Space');
  await page.waitForSelector('#play[aria-label=Pause]');
  await page.waitForSelector('.cell.hit');
  await page.waitForFunction(() => parseFloat(document.querySelector('#head').style.left) > 5);
  await page.click('#focus');
  await page.click('#focus-play');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#play[aria-label=Play]');
  await page.click('#rewind');
  assert.equal(await page.isHidden('#head'), true);
  for (const name of ['Morning Mist', 'Blue Hour', 'Midnight', 'Golden Hour']) {
    await page.click('#next');
    assert.equal(await page.textContent('#title'), name);
  }
});

test('browser agents can edit a directly focused gridcell and share the result', async t => {
  const page = await open(t, {}, app + '#score=2.45.6.5.4.3.2..');
  const cell = page.getByRole('gridcell', { name: /^Step 1, D5,/ });
  const empty = page.getByRole('gridcell', { name: 'Step 1, D5, empty' });
  assert.equal(await empty.count(), 1);
  await page.getByRole('button', { name: 'Pad', exact: true }).click();
  await cell.press('Enter');
  assert.equal(await cell.getAttribute('aria-label'), 'Step 1, D5, pad');
  await cell.evaluate(el => el.click());
  assert.equal(await empty.count(), 1);
  await cell.click();
  assert.equal(await cell.getAttribute('aria-selected'), 'true');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const shared = decode(await page.getByRole('textbox', { name: 'Your loop' }).inputValue());
  assert.equal(shared.cells[7], 'pad');
  assert.equal(shared.cells[2], 'bell');
  assert.equal(shared.cells[4], null);
});

test('each instrument is audible during playback, even on an empty grid', async t => {
  const page = await open(t);
  // Tap the actual master output. With no notes or surf any energy here
  // must come from the selected instrument, even while the clock is running.
  await page.evaluate(() => {
    const unlock = CoveSound.prototype.unlock;
    CoveSound.prototype.unlock = async function () {
      await unlock.call(this);
      if (window.meter) return;
      window.meter = this.ctx.createAnalyser();
      this.master.connect(window.meter);
      window.peak = () => {
        const samples = new Float32Array(window.meter.fftSize);
        window.meter.getFloatTimeDomainData(samples);
        return Math.max(...samples);
      };
    };
  });
  await page.click('#clear');
  await page.click('#waves');
  assert.ok(await page.isDisabled('#apply-all'));
  for (const voice of ['bell', 'pluck', 'pad']) {
    await page.click('#play');
    await page.waitForFunction(() => window.meter && window.peak() < .002);
    await page.click('.chip[data-voice=' + voice + ']');
    await page.waitForFunction(() => window.peak() > .025);
    assert.equal(await page.getAttribute('#play', 'aria-label'), 'Pause');
    assert.equal(await page.locator('.cell[data-voice]').count(), 0);
    await page.click('#play');
  }
});

test('preview keeps the mix, apply changes all notes, and one undo restores them', async t => {
  const page = await open(t);
  const score = () => page.locator('.cell[data-voice]').evaluateAll(dots =>
    dots.map(dot => [dot.dataset.index, dot.dataset.voice]));
  const original = await score();
  await page.click('#play');
  await page.click('.chip[data-voice=pluck]');
  assert.deepEqual(await score(), original);
  assert.ok(await page.isDisabled('#undo'));
  await page.click('#apply-all');
  assert.deepEqual(await score(), original.map(([index]) => [index, 'pluck']));
  assert.ok(await page.isDisabled('#apply-all'));
  await page.click('#undo');
  assert.deepEqual(await score(), original);
  assert.equal(await page.getAttribute('#play', 'aria-label'), 'Pause');
});

test('a muted listener can still export a full, non-silent stereo WAV before pressing play', async t => {
  const page = await open(t);
  await page.click('#mute');
  await page.click('#waves');
  await page.fill('#bpm', '120');
  await page.keyboard.press('Enter');
  const pending = page.waitForEvent('download');
  await page.click('#export');
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'cove-golden-hour-120bpm.wav');
  const wav = await readFile(await download.path());
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 44100);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.length, 44 + 4 * 44100 * 4);
  for (const channel of [0, 1]) {
    let peak = 0;
    for (let i = 44 + 2 * channel; i < wav.length; i += 4) {
      peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
    }
    assert.ok(peak > 1000 && peak < 32767);
  }
});

test('on a phone, tap to edit and share without disclosing a file path', async t => {
  const page = await open(t, { hasTouch: true, isMobile: true, viewport: { width: 360, height: 760 } });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.tap('.cell[data-index="7"]');
  await page.tap('#share');
  const code = await page.inputValue('#outgoing');
  assert.equal(decode(code).cells[7], 'bell');
  await page.tap('#sharing .close');
  await page.tap('#clear');
  await page.tap('#share');
  await page.fill('#incoming', 'invalid');
  await page.tap('#import button');
  assert.ok(await page.textContent('#share-error'));
  await page.fill('#incoming', code);
  await page.tap('#import button');
  assert.equal(await page.locator('.cell[data-voice]').count(), 22);
  await page.tap('#undo');
  assert.equal(await page.locator('.cell[data-voice]').count(), 0);
});

test('the illustration survives changing to portrait focus mode', async t => {
  const page = await open(t, { viewport: { width: 390, height: 844 } });
  await page.click('#focus');
  await page.waitForFunction(() => document.querySelector('canvas').height > 1000);
  const painted = await page.locator('canvas').evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    return !ctx.isContextLost() && ctx.getImageData(0, 0, 1, 1).data[3] === 255;
  });
  assert.equal(painted, true);
});

test('a packaged postcard loads its own instruments, score and fonts offline', async t => {
  const page = await open(t, {}, null);
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  const code = 'c1-MUgOAwEgAAAEgAAMQCAAABAAAAAAABAgAAxAgAAABCAAAwHP';
  await page.context().setOffline(true);
  await page.setContent(pack(code));
  assert.equal(await page.textContent('#title'), 'Midnight');
  assert.equal(await page.inputValue('#scale'), 'F major');
  assert.equal(await page.locator('.cell[data-voice]').count(), 18);
  await page.click('#play');
  await page.waitForSelector('.cell.hit');
  await page.click('#play');
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts, font => font.status);
  });
  assert.deepEqual(fonts, ['loaded', 'loaded']);
  assert.deepEqual(requests, []);
});

test('a hosted remix survives refresh and shares without query parameters', async t => {
  const page = await open(t, {}, null);
  // Virtual static host. All requests are fulfilled from this checkout.
  const origin = 'https://example.test/cove/';
  await page.route('**/*', route => {
    const file = new URL(route.request().url()).pathname.slice('/cove/'.length) || 'index.html';
    return route.fulfill({ path: resolve(root, file) });
  });
  await page.goto(origin + '?private=example');
  await page.click('#previous');
  await page.selectOption('#scale', 'E minor');
  await page.click('#share');
  const url = await page.inputValue('#outgoing');
  assert.ok(url.startsWith(origin + '#c1-'));
  await page.goto(url);
  assert.equal(await page.textContent('#title'), 'Midnight');
  assert.equal(await page.inputValue('#scale'), 'E minor');
  await page.click('#faster');
  assert.notEqual(page.url(), url);
  await page.reload();
  assert.equal(await page.inputValue('#bpm'), '63');
  await page.click('#clear');
  await page.click('#undo');
  assert.ok(await page.locator('.cell[data-voice]').count() > 0);
});
