// Each column lasts an eighth note. The first two rows are a low root and
// fifth. The upper six cover a pentatonic octave, including both roots.
(function (root) {
  'use strict';

  const scales = {
    'D major': [50, 57, 62, 64, 66, 69, 71, 74],
    'F major': [53, 60, 65, 67, 69, 72, 74, 77],
    'E minor': [52, 59, 64, 67, 69, 71, 74, 76],
    'C minor': [48, 55, 60, 63, 65, 67, 70, 72],
  };

  // Read each line left to right. Digits give the row, dots are rests.
  function arrangement(bell, pluck, pad) {
    const cells = Array(128).fill(null);
    for (const [voice, line] of Object.entries({ bell, pluck, pad })) {
      [...line.replaceAll(' ', '')].forEach((digit, column) => {
        if (digit !== '.') cells[column * 8 + Number(digit)] = voice;
      });
    }
    return cells;
  }

  const presets = [
    {
      name: 'Golden Hour', bpm: 78, scale: 'D major', surf: 0.22,
      cells: arrangement(
        '4.56 ..5. 3.57 ..6.',
        '.2.. 342. .21. 43.2',
        '0... 1... 0... 1...'
      ),
    },
    {
      name: 'Morning Mist', bpm: 94, scale: 'F major', surf: 0.16,
      cells: arrangement(
        '.57. 6.5. .54. 3..5',
        '2..4 .2.3 1..2 .41.',
        '0... 2... 0... 1...'
      ),
    },
    {
      name: 'Blue Hour', bpm: 70, scale: 'E minor', surf: 0.28,
      cells: arrangement(
        '7..6 .5.. 4..5 .3..',
        '.3.. 2.31 .2.. 4.1.',
        '0... 1... 2... 0...'
      ),
    },
    {
      name: 'Midnight', bpm: 62, scale: 'C minor', surf: 0.34,
      cells: arrangement(
        '..5. ...6 ..5. ..3.',
        '3... 21.. .3.. 4..1',
        '0... ..2. .... 1...'
      ),
    },
  ];

  // A call and a related answer share a rhythmic shape. Vary the cadence
  // and let the harp fill the gaps, leaving room at the ends of phrases.
  function generate(seed) {
    function pick(options) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return options[Math.floor((seed / 4294967296) * options.length)];
    }

    const rhythms = [[0, 2, 3, 6], [0, 1, 4, 6], [0, 2, 4, 5], [1, 3, 4, 6], [0, 3, 5, 6]];
    const [call, answer] = pick([
      ['4565', '4575'], ['5435', '5432'], ['3576', '3565'],
      ['7653', '5654'], ['4356', '4357'], ['6534', '6535'],
    ]);
    const rhythm = pick(rhythms);
    const reply = pick([true, true, false]) ? rhythm : pick(rhythms);
    const bell = Array(16).fill('.');
    const pluck = Array(16).fill('.');
    const pad = Array(16).fill('.');
    for (let i = 0; i < 4; i++) {
      bell[rhythm[i]] = call[i];
      bell[8 + reply[i]] = answer[i];
    }

    const bass = pick(['0101', '0121', '0201', '1021', '0102']);
    let previous;
    for (let column = 0; column < 16; column++) {
      if (column % 4 === 0) pad[column] = bass[column / 4];
      if (bell[column] !== '.') continue;
      if (column % 8 === 7 && pick([true, false])) continue;

      // Avoid doubling the bass or immediately repeating a nearby note.
      const avoid = [
        previous, bass[Math.floor(column / 4)],
        bell[(column + 15) % 16], bell[(column + 1) % 16],
      ];
      const choices = ['1', '2', '3', '4', '5'].filter(row => !avoid.includes(row));
      previous = pick(choices);
      pluck[column] = previous;
    }
    return arrangement(bell.join(''), pluck.join(''), pad.join(''));
  }

  const voices = {
    bell:  { steps: 1.8, velocity: 0.82 },
    pluck: { steps: 1.1, velocity: 0.76 },
    pad:   { steps: 4, velocity: 0.66 },
  };

  function events(cells, bpm, scale) {
    const eighth = 30 / bpm;
    const notes = [];
    for (let column = 0; column < 16; column++) {
      const chord = cells.slice(column * 8, column * 8 + 8);
      const count = chord.filter(Boolean).length;
      const accent = [1.12, 0.88, 1, 0.88][column % 4];
      const gain = accent * Math.sqrt(2 / Math.max(2, count));
      chord.forEach((voice, pitch) => {
        if (!voice) return;
        let steps = voices[voice].steps;
        // Release before the next attack on this row, even across the seam.
        for (let offset = 1; offset < steps; offset++) {
          if (cells[((column + offset) % 16) * 8 + pitch]) steps = offset;
        }
        notes.push({
          voice, column, pitch, midi: scales[scale][pitch],
          time: column * eighth,
          duration: steps * eighth,
          velocity: voices[voice].velocity * gain,
        });
      });
    }
    return notes;
  }

  const score = { scales, presets, generate, events };
  if (typeof module !== 'undefined' && module.exports) module.exports = score;
  else root.CoveScore = score;
})(globalThis);
