(() => {
  'use strict';

  // c1 fixes these indices independently of the order of the UI controls.
  const scales = ['D major', 'F major', 'E minor', 'C minor'];
  const voices = [null, 'bell', 'pluck', 'pad'];

  function validSettings({ scene, bpm, scale, surf }) {
    return Number.isInteger(scene) && scene >= 0 && scene <= 3 &&
      Number.isInteger(bpm) && bpm >= 55 && bpm <= 120 &&
      Number.isInteger(surf) && surf >= 0 && surf <= 100 &&
      scales.includes(scale);
  }

  // Three settings bytes, 32 bytes of notes, and a check byte for typos.
  // Exactly 36 bytes produce 48 base64 characters without any padding.
  function checksum(bytes) {
    let sum = 0;
    for (let i = 0; i < 35; i++) sum += bytes[i];
    return sum & 255;
  }

  function encode(state) {
    if (!validSettings(state) || !Array.isArray(state.cells) || state.cells.length !== 128) {
      throw new RangeError('Invalid Cove score');
    }

    const bytes = new Uint8Array(36);
    bytes[0] = (state.scene << 4) | scales.indexOf(state.scale);
    bytes[1] = state.bpm;
    bytes[2] = state.surf;
    for (let i = 0; i < 128; i++) {
      const voice = voices.indexOf(state.cells[i]);
      if (voice < 0) throw new RangeError('Unknown Cove voice');
      bytes[3 + (i >> 2)] |= voice << ((i % 4) * 2);
    }
    bytes[35] = checksum(bytes);
    const data = btoa(String.fromCharCode(...bytes));
    return 'c1-' + data.replace(/\+/g, '-').replace(/\//g, '_');
  }

  // A person or text-only agent can write a melody directly in a URL.
  // Each track has 16 eighth notes, lowest pitch 0, highest 7, rest ".".
  function readTracks(tracks) {
    const cells = Array(128).fill(null);
    for (const [voice, line] of tracks.entries()) {
      for (let step = 0; step < 16; step++) {
        if (line[step] === '.') continue;
        const index = step * 8 + Number(line[step]);
        if (cells[index]) return null;
        cells[index] = voices[voice + 1];
      }
    }
    return { scene: 0, bpm: 78, scale: 'D major', surf: 22, cells };
  }

  function decode(code) {
    if (typeof code !== 'string') return null;
    const score = /^#?score=([0-7.]{16}(?:\/[0-7.]{16}){0,2})$/.exec(code);
    if (score) return readTracks(score[1].split('/'));
    const match = /^#?c1-([A-Za-z0-9_-]{48})$/.exec(code);
    if (!match) return null;

    const data = atob(match[1].replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(data, ch => ch.charCodeAt(0));
    if (bytes[35] !== checksum(bytes)) return null;
    const state = {
      scene: bytes[0] >> 4,
      scale: scales[bytes[0] & 15],
      bpm: bytes[1],
      surf: bytes[2],
      cells: []
    };
    if (!validSettings(state)) return null;
    for (let i = 3; i < 35; i++) {
      for (let shift = 0; shift < 8; shift += 2) {
        state.cells.push(voices[(bytes[i] >> shift) & 3]);
      }
    }
    return state;
  }

  const api = { encode, decode };
  if (typeof window !== 'undefined') window.CoveLink = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
