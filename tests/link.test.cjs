const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { encode, decode } = require('../link.js');

const score = { scene: 2, scale: 'F major', bpm: 78, surf: 22, cells: Array(128).fill(null) };
score.cells.splice(0, 8, null, 'bell', 'pluck', 'pad', 'pad', 'pluck', 'bell', null);
score.cells[127] = 'pad';
const fixture = 'c1-IU4W5BsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMBE';

test('c1 links stay readable across releases and exclude listener volume', () => {
  assert.equal(encode({ ...score, volume: 0.3 }), fixture);
  assert.deepEqual(decode(fixture), score);
  assert.deepEqual(decode('#' + fixture), score);
});

test('the agent guide example plays three tracks and converts to a compact link', () => {
  const guide = fs.readFileSync(require.resolve('../llms.txt'), 'utf8');
  const example = guide.split(/\r?\n/).find(line => line.startsWith('https://yuriycto.github.io/cove/#score='));
  const loop = decode(new URL(example).hash);
  assert.equal(loop.cells.filter(Boolean).length, 18);
  assert.equal(loop.cells[0], 'pad');
  assert.equal(loop.cells[2], 'bell');
  assert.equal(loop.cells[9], 'pluck');
  assert.deepEqual(decode(encode(loop)), loop);
  assert.equal(decode('score=7...............').cells[7], 'bell');
  assert.equal(decode('score=................/...............4').cells[124], 'pluck');
});

test('text scores reject collisions, out-of-range notes and incomplete tracks', () => {
  const track = '2.45.6.5.4.3.2..';
  for (const bad of [track + '/' + track, '8...............', track.slice(1), track + '0',
    '................'.repeat(4), Array(4).fill('................').join('/'), track + '/']) {
    assert.equal(decode('#score=' + bad), null);
  }
});

test('all voices round-trip at every cell, including minimum and maximum settings', () => {
  const scales = ['D major', 'F major', 'E minor', 'C minor'];
  const voices = [null, 'bell', 'pluck', 'pad'];
  for (const scene of [0, 1, 2, 3]) {
    const cells = Array.from({ length: 128 }, (_, i) => voices[(i + scene) % 4]);
    const state = { scene, scale: scales[scene], bpm: scene % 2 ? 55 : 120, surf: scene % 2 ? 0 : 100, cells };
    const code = encode(state);
    assert.match(code, /^c1-[A-Za-z0-9_-]{48}$/);
    assert.deepEqual(decode(code), state);
  }
});

test('dense scores use the URL-safe alphabet', () => {
  const state = { ...score, cells: Array(128).fill('pad') };
  state.cells[1] = 'pluck';
  const code = encode(state);
  assert.match(code, /-_/);
  assert.deepEqual(decode(code), state);
});

test('works as a classic browser script without Node globals', () => {
  const context = { window: {}, btoa, atob };
  vm.runInNewContext(fs.readFileSync(require.resolve('../link.js'), 'utf8'), context);
  const links = context.window.CoveLink;
  assert.equal(links.encode(score), fixture);
  assert.deepEqual(structuredClone(links.decode(fixture)), score);
});

test('bad input, unknown versions, and mistyped links fail safely', () => {
  for (const bad of [null, undefined, 42, {}, [], '', '##' + fixture, fixture + '=',
    fixture.slice(1), fixture.slice(0, -1), fixture.replace('c1-', 'c2-'), fixture.replace('A', '+')]) {
    assert.equal(decode(bad), null);
  }
  for (let i = 3; i < fixture.length; i++) {
    const typo = fixture[i] === 'A' ? 'B' : 'A';
    assert.equal(decode(fixture.slice(0, i) + typo + fixture.slice(i + 1)), null);
  }
});

test('out-of-range settings are rejected even with a matching check byte', () => {
  for (const [field, value] of [[0, 0x40], [0, 0x04], [1, 54], [1, 121], [2, 101]]) {
    const bytes = Buffer.from(fixture.slice(3), 'base64url');
    bytes[35] += value - bytes[field];
    bytes[field] = value;
    assert.equal(decode('c1-' + bytes.toString('base64url')), null);
  }
});

test('encoding cannot silently truncate a malformed score', () => {
  for (const invalid of [{ bpm: 60.5 }, { scene: 4 }, { surf: -1 }, { scale: 'A' },
    { cells: [] }, { cells: Array(128) }, { cells: Array(128).fill('oboe') }]) {
    assert.throws(() => encode({ ...score, ...invalid }), RangeError);
  }
});
