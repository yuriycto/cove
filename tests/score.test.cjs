const test = require('node:test');
const assert = require('node:assert/strict');
const { scales, presets, generate, events } = require('../score.js');

function checkGrid(cells) {
  assert.equal(cells.length, 128);
  assert.deepEqual(new Set(cells), new Set([null, 'bell', 'pluck', 'pad']));
}

test('all scales have two bass rows and a pentatonic octave', () => {
  for (const [name, notes] of Object.entries(scales)) {
    const intervals = notes.map(note => note - notes[0]);
    assert.deepEqual(intervals, name.endsWith('major')
      ? [0, 7, 12, 14, 16, 19, 21, 24]
      : [0, 7, 12, 15, 17, 19, 22, 24]);
  }
});

test('preset notes play in order at the right pitch within one loop', () => {
  for (const { cells, bpm, scale, surf } of presets) {
    checkGrid(cells);
    assert.ok(bpm >= 55 && bpm <= 120 && surf >= 0 && surf <= 1);
    const notes = events(cells, bpm, scale);
    assert.equal(notes.length, cells.filter(Boolean).length);
    let last = -1;
    for (const { column, pitch, midi, voice, time, duration, velocity } of notes) {
      assert.equal(midi, scales[scale][pitch]);
      assert.equal(voice, cells[column * 8 + pitch]);
      assert.equal(time, column * (30 / bpm));
      assert.ok(time >= last && time < 480 / bpm);
      assert.ok(duration > 0 && velocity > 0 && velocity <= 1);
      last = time;
    }
  }
});

test('seeds reproduce editable variations with a melody and bass in both bars', () => {
  for (const seed of [0, 1, 1024, 0x80000000, 0xffffffff]) {
    const cells = generate(seed);
    checkGrid(cells);
    assert.deepEqual(cells, generate(seed));
    assert.notEqual(cells, generate(seed));
    assert.notDeepEqual(cells, generate((seed + 1) >>> 0));
    for (const bar of [cells.slice(0, 64), cells.slice(64)]) {
      assert.equal(bar.filter(v => v === 'bell').length, 4);
      assert.equal(bar.filter(v => v === 'pad').length, 2);
      assert.ok(bar.includes('pluck'));
    }
  }
});

test('a sustained note releases on the next attack across the loop boundary', () => {
  const cells = Array(128).fill(null);
  assert.deepEqual(events(cells, 60, 'D major'), []);
  cells[0] = 'pluck';
  cells[15 * 8] = 'pad';
  cells[15 * 8 + 1] = 'pad';
  const [, repeated, sustained] = events(cells, 60, 'D major');
  assert.equal(repeated.duration, 0.5);
  assert.equal(sustained.duration, 2);
  assert.equal(events(cells, 120, 'D major')[1].duration, 0.25);
});
