/* global CoveScore, CoveSound, CoveCoast, CoveLink */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const sound = new CoveSound();
  const voices = [...document.querySelectorAll('.chip')];
  const { scales, presets } = CoveScore;
  const cells = [], rows = [];
  const postcard = document.documentElement.dataset.postcard;
  let brush = 'bell';
  let toastTimer;

  function message(text) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').classList.add('show');
    toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600);
  }

  function label(button, text) {
    button.setAttribute('aria-label', text);
    button.title = text;
  }

  function icon(button, name) {
    button.querySelector('use').setAttribute('href', '#i-' + name);
  }

  // Each scene has an independent undo stack. The wire format doubles as a
  // small immutable snapshot, so undo never aliases the live array of notes.
  function original(scene) {
    const { bpm, scale, surf, cells } = presets[scene];
    return { scene, bpm, scale, surf: Math.round(surf * 100), cells: cells.slice() };
  }

  const storageKey = scene => 'cove.scene.' + scene;
  const activeKey = 'cove.activeScene';
  const scenes = presets.map((_, i) => {
    let saved;
    try { saved = CoveLink.decode(localStorage.getItem(storageKey(i))); } catch {}
    return { state: saved?.scene === i ? saved : original(i), undo: [], redo: [] };
  });
  let state = scenes[0].state;
  const current = () => scenes[state.scene];
  const snapshot = () => CoveLink.encode(state);
  function rememberScene() {
    try { localStorage.setItem(activeKey, state.scene); } catch {}
  }

  // Preserve the exact remix on refresh when the page was opened by link.
  // A fresh visit without a fragment opens the last locally selected scene.
  function refreshLink() {
    if (!location.hash && !postcard) return;
    try { history.replaceState(null, '', '#' + snapshot()); } catch {}
  }

  function persist() {
    refreshLink();
    try {
      localStorage.setItem(storageKey(state.scene), snapshot());
      rememberScene();
    } catch {
      $('storage-warning').hidden = false;
    }
  }

  function updateActions() {
    $('undo').disabled = !current().undo.length;
    $('redo').disabled = !current().redo.length;
    $('clear').disabled = !state.cells.some(Boolean);
    $('restore').disabled = snapshot() === CoveLink.encode(original(state.scene));
    $('apply-all').disabled = !state.cells.some(voice => voice && voice !== brush);
  }

  function commit(before, save = true) {
    if (before === snapshot()) return;
    const entry = current();
    entry.undo.push(before);
    if (entry.undo.length > 100) entry.undo.shift();
    entry.redo.length = 0;
    entry.state = state;
    if (save) persist();
    updateActions();
  }

  function edit(change) {
    finishStroke();
    const before = snapshot();
    change();
    commit(before);
    renderScore();
  }

  function travel(from, to) {
    finishStroke();
    const entry = current();
    if (!entry[from].length) return;
    entry[to].push(snapshot());
    state = entry.state = CoveLink.decode(entry[from].pop());
    persist();
    renderScore();
    if (playing && !state.cells.some(Boolean)) restart();
  }

  // Keep the audio clock in charge. The UI never triggers a scheduled note.
  let playing = false, timer, animation, nextStep = 0, nextTime = 0;
  let playingFrom, visualQueue = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const notes = () => CoveScore.events(state.cells, state.bpm, state.scale);
  const pitchAt = index => scales[state.scale][index % 8];

  function flash(index) {
    const cell = cells[index];
    clearTimeout(cell.fade);
    cell.classList.add('hit');
    cell.fade = setTimeout(() => cell.classList.remove('hit'), 695);
  }

  function schedule() {
    const step = 30 / state.bpm;
    const now = sound.time;
    // Skip elapsed steps if the browser throttled the tab while it was hidden.
    if (nextTime < now - step) {
      const elapsed = Math.ceil((now - nextTime) / step);
      nextStep = (nextStep + elapsed) % 16;
      nextTime += elapsed * step;
    }
    while (nextTime < now + .09) {
      const chord = notes().filter(note => note.column === nextStep);
      for (const { voice, midi, duration, velocity } of chord) {
        sound.play(voice, midi, nextTime, duration, velocity);
      }
      if (visualQueue.length >= 16) visualQueue.shift();
      visualQueue.push({ column: nextStep, at: nextTime, step, chord });
      nextTime += step;
      nextStep = (nextStep + 1) % 16;
    }
  }

  function animate() {
    const now = sound.time;
    let beat;
    while (visualQueue.length && visualQueue[0].at <= now) beat = visualQueue.shift();
    if (beat) {
      playingFrom = beat;
      for (const { column, pitch } of beat.chord) flash(column * 8 + pitch);
    }
    const { at, column, step } = playingFrom;
    const offset = reduced.matches ? 0 : Math.min(1, Math.max(0, (now - at) / step));
    const position = (column + .5 + offset) % 16;
    $('head').style.left = position * 6.25 + '%';
    animation = requestAnimationFrame(animate);
  }

  function run() {
    sound.start();
    nextTime = sound.time + .035;
    playingFrom = { column: nextStep, at: nextTime, step: 30 / state.bpm };
    $('head').hidden = false;
    schedule();
    timer = setInterval(schedule, 25);
    animate();
  }

  function halt() {
    clearInterval(timer);
    cancelAnimationFrame(animation);
    sound.stop();
    visualQueue = [];
  }

  function restart() {
    halt();
    nextStep = 0;
    $('head').hidden = true;
    if (playing) run();
  }

  let unlocking = false;
  async function togglePlayback() {
    if (unlocking) return;
    if (playing) {
      halt();
      nextStep = (playingFrom.column + 1) % 16;
      playing = false;
    } else {
      unlocking = true;
      try {
        await sound.unlock();
        run();
        playing = true;
      } catch {
        halt();
        message('Audio unavailable. Try a browser with Web Audio support.');
      } finally {
        unlocking = false;
      }
    }
    for (const button of [$('play'), $('focus-play')]) {
      icon(button, playing ? 'pause' : 'play');
      label(button, playing ? 'Pause' : 'Play');
      button.title += ' (Space)';
    }
  }

  async function audition(voice, midi, instrumentPreview = false) {
    // A drag can pass over many cells. During playback let the playhead
    // sound those notes, while always allowing deliberate button previews.
    if (!instrumentPreview && playing) return;
    if (instrumentPreview && !sound.volume) {
      message('Volume is muted. Turn it up to hear the instruments.');
      return;
    }
    try {
      await sound.unlock();
      if (instrumentPreview) sound.preview(voice, midi);
      else sound.play(voice, midi, sound.time, .48, .74);
    } catch {
      message('Preview unavailable. Check browser audio support.');
    }
  }

  // Accessible DOM grid over the water. Visual rows descend from the highest
  // pitch, but the score stays column-major with the low root at index zero.
  let cursor = 4;
  for (let pitch = 7; pitch >= 0; pitch--) {
    const row = rows[pitch] = document.createElement('div');
    row.className = 'row';
    row.setAttribute('role', 'row');
    for (let column = 0; column < 16; column++) {
      const index = column * 8 + pitch;
      const cell = cells[index] = document.createElement('div');
      cell.className = 'cell';
      cell.tabIndex = index === cursor ? 0 : -1;
      cell.setAttribute('role', 'gridcell');
      cell.dataset.index = index;
      row.append(cell);
    }
    $('grid').append(row);
  }

  function noteName(midi) {
    const names = state.scale === 'C minor'
      ? ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']
      : ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
    return names[midi % 12] + (Math.floor(midi / 12) - 1);
  }

  function renderCell(index) {
    const cell = cells[index];
    const voice = state.cells[index];
    if (voice) cell.dataset.voice = voice;
    else delete cell.dataset.voice;
    const name = noteName(pitchAt(index));
    cell.setAttribute('aria-label', 'Step ' + (1 + Math.floor(index / 8)) + ', ' + name + ', ' + (voice || 'empty'));
    cell.setAttribute('aria-selected', Boolean(voice));
  }

  function choose(voice, preview = true) {
    brush = voice;
    $('grid').style.setProperty('--brush', 'var(--' + voice + ')');
    for (const chip of voices) chip.setAttribute('aria-pressed', chip.dataset.voice === voice);
    updateActions();
    // Use the same middle root for a direct comparison of the three sounds.
    if (preview) audition(voice, pitchAt(2), true);
  }

  function mark(index, voice) {
    state.cells[index] = voice;
    renderCell(index);
    if (voice) {
      audition(voice, pitchAt(index));
      flash(index);
    }
  }

  function moveFocus(index, focus) {
    cells[cursor].tabIndex = -1;
    cursor = index;
    cells[index].tabIndex = 0;
    if (focus) cells[index].focus({ preventScroll: true });
  }

  let stroke;
  function paintTo(event) {
    if (event.pointerId !== stroke?.id) return;
    const bounds = $('grid').getBoundingClientRect();
    const x = Math.floor((event.clientX - bounds.left) * 16 / bounds.width);
    const y = 7 - Math.floor((event.clientY - bounds.top) * 8 / bounds.height);
    if (x < 0 || x >= 16 || y < 0 || y >= 8) return;
    const steps = Math.max(1, Math.abs(x - stroke.x), Math.abs(y - stroke.y));
    // Interpolate fast strokes so a swipe can't skip entire columns.
    for (let i = 1; i <= steps; i++) {
      const column = Math.round(stroke.x + (x - stroke.x) * i / steps);
      const pitch = Math.round(stroke.y + (y - stroke.y) * i / steps);
      const index = column * 8 + pitch;
      if (stroke.visited.has(index)) continue;
      stroke.visited.add(index);
      if (state.cells[index] !== stroke.voice) mark(index, stroke.voice);
    }
    stroke.x = x;
    stroke.y = y;
  }

  $('grid').addEventListener('pointerdown', event => {
    if (event.button !== 0 || stroke || !event.target.matches('.cell')) return;
    event.preventDefault();
    const index = Number(event.target.dataset.index);
    moveFocus(index, true);
    stroke = {
      id: event.pointerId, before: snapshot(), visited: new Set(),
      x: Math.floor(index / 8), y: index % 8, voice: state.cells[index] ? null : brush,
    };
    $('grid').setPointerCapture(event.pointerId);
    paintTo(event);
  });
  $('grid').addEventListener('pointermove', paintTo);
  function finishStroke() {
    if (!stroke) return;
    commit(stroke.before);
    stroke = null;
  }
  $('grid').addEventListener('lostpointercapture', event => {
    if (event.pointerId === stroke?.id) finishStroke();
  });
  // Assistive technology and browser agents can focus any cell directly.
  $('grid').addEventListener('focusin', event => {
    if (event.target.matches('.cell')) moveFocus(Number(event.target.dataset.index), false);
  });
  $('grid').addEventListener('click', event => {
    // Mouse and touch already painted the note on pointerdown.
    if (event.detail !== 0 || stroke || !event.target.matches('.cell')) return;
    const index = Number(event.target.dataset.index);
    moveFocus(index, true);
    edit(() => mark(index, state.cells[index] ? null : brush));
  });
  $('grid').addEventListener('keydown', event => {
    if (stroke) return;
    const x = Math.floor(cursor / 8), y = cursor % 8;
    const moves = {
      ArrowLeft: Math.max(0, x - 1) * 8 + y, ArrowRight: Math.min(15, x + 1) * 8 + y,
      ArrowDown: x * 8 + Math.max(0, y - 1), ArrowUp: x * 8 + Math.min(7, y + 1),
      Home: y, End: 120 + y,
    };
    if (Object.hasOwn(moves, event.key)) moveFocus(moves[event.key], true);
    else if (event.key === 'Enter') edit(() => mark(cursor, state.cells[cursor] ? null : brush));
    else if (event.key === 'Backspace' || event.key === 'Delete') edit(() => mark(cursor, null));
    else return;
    event.preventDefault();
  });

  // The drawing is independent of playback and uses the CSS horizon.
  function paint() {
    const stage = $('stage');
    const canvas = stage.querySelector('canvas');
    CoveCoast.paint(canvas, state.scene, $('glints').offsetTop);
  }
  // Faint, independently timed flecks of light along the reflection.
  for (let i = 0; i < 28; i++) {
    const fleck = document.createElement('i');
    fleck.style.left = 50 + 44 * Math.sin(i * 13) + '%';
    fleck.style.top = i * 3.5 + '%';
    fleck.style.width = 3 + (i * 7) % 16 + 'px';
    fleck.style.animationDelay = -i * .73 + 's';
    $('glints').append(fleck);
  }
  new ResizeObserver(paint).observe($('stage'));
  $('stage').querySelector('canvas').addEventListener('contextrestored', paint);

  function setLevel(id, value) {
    const input = $(id);
    input.value = value;
    input.title = value + '%';
    input.style.setProperty('--level', input.title);
    const button = $(id === 'surf' ? 'waves' : 'mute');
    button.classList.toggle('silent', !value);
    label(button, (value ? 'Mute ' : 'Unmute ') + id);
    if (id === 'surf') sound.setSurf(value / 100);
    else {
      icon(button, value ? 'volume' : 'mute');
      sound.setVolume(value / 100);
    }
  }

  function renderScore() {
    $('bpm').value = state.bpm;
    $('slower').disabled = state.bpm <= 55;
    $('faster').disabled = state.bpm >= 120;
    $('scale').value = state.scale;
    setLevel('surf', state.surf);
    rows.forEach((row, i) => { row.dataset.note = noteName(pitchAt(i)); });
    cells.forEach((_, i) => renderCell(i));
    updateActions();
  }

  function changeScene(index) {
    state = scenes[(index + scenes.length) % scenes.length].state;
    $('stage').dataset.scene = state.scene;
    $('title').textContent = presets[state.scene].name;
    $('number').textContent = '0' + (state.scene + 1);
    renderScore();
    paint();
    restart();
  }

  function stepScene(direction) {
    finishStroke();
    changeScene(state.scene + direction);
    rememberScene();
    refreshLink();
  }

  function focusMode(enabled) {
    document.body.classList.toggle('focused', enabled);
    $('focus').setAttribute('aria-pressed', enabled);
    label($('focus'), enabled ? 'Exit focus mode (Esc)' : 'Focus mode');
    icon($('focus'), enabled ? 'shrink' : 'expand');
  }

  for (const scale of Object.keys(scales)) $('scale').add(new Option(scale, scale));
  for (const chip of voices) chip.onclick = () => choose(chip.dataset.voice);
  $('apply-all').onclick = () => {
    sound.stopPreview();
    edit(() => { state.cells = state.cells.map(voice => voice ? brush : null); });
    message('All notes now use ' + brush + '. Undo restores the previous mix.');
  };
  $('play').onclick = $('focus-play').onclick = togglePlayback;
  $('rewind').onclick = restart;
  $('previous').onclick = () => stepScene(-1);
  $('next').onclick = () => stepScene(1);
  $('focus').onclick = () => focusMode(!document.body.classList.contains('focused'));
  $('undo').onclick = () => travel('undo', 'redo');
  $('redo').onclick = () => travel('redo', 'undo');
  $('new').onclick = () => {
    const previousPattern = state.cells.join();
    edit(() => {
      do {
        state.cells = CoveScore.generate(Math.floor(Math.random() * 4294967296));
      } while (state.cells.join() === previousPattern);
    });
    restart();
  };
  $('clear').onclick = () => {
    edit(() => state.cells.fill(null));
    restart();
  };
  $('slower').onclick = () => edit(() => state.bpm--);
  $('faster').onclick = () => edit(() => state.bpm++);
  $('bpm').onchange = () => edit(() => {
    const input = $('bpm').valueAsNumber;
    if (Number.isFinite(input)) state.bpm = Math.min(120, Math.max(55, Math.round(input)));
  });
  $('bpm').onkeydown = event => { if (event.key === 'Enter') $('bpm').blur(); };
  $('scale').onchange = () => edit(() => { state.scale = $('scale').value; });
  let previousSurf = 22, previousVolume = 80;
  $('surf').oninput = () => setLevel('surf', +$('surf').value);
  $('surf').onchange = () => edit(() => { state.surf = +$('surf').value; });
  $('volume').oninput = () => setLevel('volume', +$('volume').value);
  $('waves').onclick = () => edit(() => {
    if (state.surf) previousSurf = state.surf;
    state.surf = state.surf ? 0 : previousSurf;
  });
  $('mute').onclick = () => {
    const volume = +$('volume').value;
    if (volume) previousVolume = volume;
    setLevel('volume', volume ? 0 : previousVolume);
  };

  // Space should keep controlling the transport after mouse use. Retain
  // native Space activation when tabbing between buttons with a keyboard.
  document.addEventListener('click', event => {
    if (event.detail && event.target.matches('button')) event.target.blur();
  });
  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || stroke) return;
    if (event.key === 'Escape') focusMode(false);
    if (event.target.matches('input[type=number], select')) return;
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (!['z', 'y'].includes(key)) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) travel('redo', 'undo');
      else travel('undo', 'redo');
    } else if (event.code === 'Space' && !event.target.matches('button')) {
      event.preventDefault();
      if (!event.repeat) togglePlayback();
    } else if (['1', '2', '3'].includes(event.key) && !event.repeat) {
      choose(voices[Number(event.key) - 1].dataset.voice);
    }
  });

  // A file URL might contain a private path. Share only a short code offline.
  const hosted = ['https:', 'http:'].includes(location.protocol) &&
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  $('help').onclick = () => $('instructions').showModal();
  $('restore').onclick = () => {
    edit(() => { state = original(state.scene); });
    restart();
    $('instructions').close();
    message('Original scene restored');
  };
  for (const close of document.querySelectorAll('.close')) {
    close.onclick = () => close.closest('dialog').close();
  }
  $('share').onclick = () => {
    $('share-text').textContent = hosted
      ? 'This link holds the notes, scene, tempo, scale and surf. Anyone with the link can play and remix a copy.'
      : 'Copy this code and paste it into Share on any copy of Cove. Your notes, scene, tempo, scale and surf travel with it.';
    $('outgoing').value = hosted ? location.origin + location.pathname + '#' + snapshot() : snapshot();
    $('incoming').value = '';
    $('share-error').textContent = '';
    $('copy').textContent = 'Copy';
    $('sharing').showModal();
  };
  $('outgoing').onclick = () => $('outgoing').select();
  $('copy').onclick = async () => {
    $('outgoing').select();
    try {
      await navigator.clipboard.writeText($('outgoing').value);
      $('copy').textContent = 'Copied';
    } catch {
      $('share-error').textContent = 'Select the text above and copy it with Ctrl+C or ⌘C.';
    }
  };

  function openLoop(loop, save) {
    finishStroke();
    const entry = scenes[loop.scene];
    const before = CoveLink.encode(entry.state);
    entry.state = loop;
    changeScene(loop.scene);
    const changed = before !== snapshot();
    commit(before, save);
    if (save && !changed) persist();
    return changed;
  }
  $('import').onsubmit = event => {
    event.preventDefault();
    const loop = CoveLink.decode($('incoming').value.trim().split('#').pop());
    if (!loop) {
      $('share-error').textContent = 'Check the link or code. Use a c1- code or a score with 16 steps per track.';
      return;
    }
    const changed = openLoop(loop, true);
    $('sharing').close();
    message(changed ? 'Loop opened. Undo brings back your previous version.' : 'Loop opened');
  };

  $('export').onclick = async () => {
    if (!state.cells.some(Boolean) && !state.surf) {
      message('Place a note or turn up the surf before exporting.');
      return;
    }
    const button = $('export');
    const filename = 'cove-' + presets[state.scene].name.toLowerCase().replaceAll(' ', '-') + '-' + state.bpm + 'bpm.wav';
    button.disabled = true;
    button.querySelector('span').textContent = 'Rendering…';
    try {
      // The listener's volume is private, just as it is in a shared score.
      const blob = await sound.renderWav({ events: notes(), length: 480 / state.bpm, volume: 1, surf: state.surf / 100 });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      message('Stereo WAV ready');
    } catch {
      message('Could not render the loop. Try a browser with offline Web Audio.');
    } finally {
      button.disabled = false;
      button.querySelector('span').textContent = 'Export WAV';
    }
  };

  function readHash() {
    finishStroke();
    const loop = CoveLink.decode(location.hash || postcard);
    if (loop) openLoop(loop, false);
    else {
      let active = 0;
      try { active = Number(localStorage.getItem(activeKey)); } catch {}
      changeScene(Number.isInteger(active) && scenes[active] ? active : 0);
      if (location.hash) message('That loop code is incomplete. Open Share to try again.');
    }
  }
  choose('bell', false);
  setLevel('volume', 80);
  readHash();
  window.addEventListener('hashchange', readHash);
})();
