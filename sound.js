// Cove's voices are synthesized at playback time. Live playback and WAV
// rendering share the same instruments, stereo room and shoreline.
(() => {
  'use strict';

  const ROOM = 3;
  const RELEASE = 2.6;
  const RATE = 44100;
  const unit = value => Math.max(0, Math.min(1, value));

  function noise(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return seed / 2147483648;
    };
  }

  // Diffuse reflections. High frequencies die away before the low ones.
  function roomImpulse(ctx) {
    const sample = noise(811);
    const buffer = ctx.createBuffer(2, ROOM * ctx.sampleRate, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const out = buffer.getChannelData(channel);
      let filtered = 0;
      let energy = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / ctx.sampleRate;
        filtered += (sample() - filtered) * 0.55 / (1 + 0.8 * t);
        out[i] = filtered * unit((t - 0.025) / 0.05) * Math.exp(-7 * t / ROOM);
        energy += out[i] ** 2;
      }
      const scale = 0.22 / Math.sqrt(energy);
      for (let i = 0; i < out.length; i++) out[i] *= scale;
    }
    return buffer;
  }

  function instrument(ctx, impulse, output) {
    const dry = ctx.createGain();
    const room = ctx.createConvolver();
    room.normalize = false;
    room.buffer = impulse;
    dry.connect(output);
    dry.connect(room).connect(output);
    return dry;
  }

  // The low wash arrives first, followed by a brighter sweep of foam.
  // Overlap the extra samples at the start so the noise also loops cleanly.
  function shoreline(ctx, frames) {
    const rate = ctx.sampleRate;
    const overlap = Math.min(frames, Math.round(rate * 0.5));
    const buffer = ctx.createBuffer(2, frames, rate);
    const noiseSample = noise(331);
    const coefficient = hz => 1 - Math.exp(-2 * Math.PI * hz / rate);
    const bass = coefficient(70);
    const mid = coefficient(520);
    const high = coefficient(3400);
    for (let channel = 0; channel < 2; channel++) {
      const out = buffer.getChannelData(channel);
      let low = 0, wash = 0, foam = 0;
      let tideLevel = 0, foamLevel = 0;
      for (let i = 0; i < frames + overlap; i++) {
        // The swell changes slowly enough to update once per audio block.
        if (i % 128 === 0) {
          const t = i / rate - channel * 0.25;
          const swell = 0.5 + 0.5 * Math.sin(t * 1.24 + 0.6 * Math.sin(0.7 * t));
          const breaking = (0.5 + 0.5 * Math.sin(t * 1.24 - 0.9)) ** 3;
          tideLevel = 0.24 + 0.45 * swell;
          foamLevel = 0.04 + 0.16 * breaking;
        }
        const white = noiseSample();
        low += bass * (white - low);
        wash += mid * (white - wash);
        foam += high * (white - foam);
        const value = (wash - low) * tideLevel + (foam - wash) * foamLevel;
        if (i < frames) {
          out[i] = value;
        } else {
          const j = i - frames;
          const angle = Math.PI * j / (2 * overlap);
          out[j] = value * Math.cos(angle) + out[j] * Math.sin(angle);
        }
      }
    }
    return buffer;
  }

  function note(ctx, bus, voice, midi, when, duration, velocity = 0.8) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const position = Math.max(-0.3, Math.min(0.3, (midi - 62) / 48));
    const sustained = voice === 'pad';

    function partial(ratio, level, attack, decay, pan = 0, type = 'sine') {
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      const stereo = ctx.createStereoPanner();
      osc.type = type;
      osc.frequency.value = hz * ratio;
      if (voice === 'pluck') {
        osc.detune.setValueAtTime(38, when);
        osc.detune.setTargetAtTime(0, when, 0.012);
      }
      stereo.pan.value = position + pan;
      const gain = envelope.gain;
      const peak = level * unit(velocity);
      const hold = sustained ? Math.max(duration, attack) : attack;
      const end = when + hold + decay;
      gain.setValueAtTime(0, when);
      gain.linearRampToValueAtTime(peak, when + attack);
      if (sustained) gain.linearRampToValueAtTime(peak * 0.93, when + hold);
      gain.exponentialRampToValueAtTime(peak * 0.001, end);
      gain.linearRampToValueAtTime(0, end + 0.01);
      osc.connect(envelope).connect(stereo).connect(bus);
      osc.start(when);
      osc.stop(end + 0.01);
    }

    if (velocity <= 0) return;
    if (voice === 'pad') {
      // Keep a centered core while two softer, wider voices drift around it.
      const rise = Math.min(0.28, duration * 0.4);
      partial(1,      0.132, rise,        RELEASE);
      partial(0.9965, 0.072, rise * 0.85, RELEASE, -0.68, 'triangle');
      partial(1.0045, 0.07,  rise * 1.25, RELEASE,  0.68, 'triangle');
      partial(2,      0.045, rise * 1.45, 1.6);
    } else if (voice === 'pluck') {
      // A brief pick scrape, band-limited to the body of the instrument.
      const pick = ctx.createBufferSource();
      const rate = ctx.sampleRate;
      pick.buffer = ctx.createBuffer(1, Math.ceil(rate * 0.03), rate);
      const data = pick.buffer.getChannelData(0);
      const grain = noise(409 + midi);
      const high = 1 - Math.exp(-2 * Math.PI * 2800 / rate);
      const low = 1 - Math.exp(-2 * Math.PI * 550 / rate);
      let edge = 0, body = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / rate;
        const white = grain();
        edge += (white - edge) * high;
        body += (white - body) * low;
        data[i] = (edge - body) * unit(velocity) * 0.29 * unit(t * 2000) * Math.exp(-220 * t);
      }
      pick.connect(bus);
      pick.start(when);

      // A strong third harmonic gives the quickly damped string a hollow tone.
      const decay = Math.min(0.78, 0.43 + duration * 0.5);
      partial(1,     0.325, 0.003, decay);
      partial(2,     0.057, 0.002, 0.28);
      partial(3.002, 0.133, 0.002, 0.32);
      partial(5.01,  0.042, 0.001, 0.09);
    } else {
      // Two metal resonances beat three times per second at every pitch.
      // The brighter modes fade first, leaving the fundamental ringing.
      const ring = Math.min(RELEASE, 1.9 + duration);
      partial(1,              0.155, 0.012, ring);
      partial(2.003,          0.071, 0.008, ring * 0.86,  0.14);
      partial(2.756,          0.075, 0.003, ring * 0.54, -0.2);
      partial(2.756 + 3 / hz, 0.034, 0.003, ring * 0.42,  0.2);
      partial(5.405,          0.049, 0.002, ring * 0.23, -0.08);
      partial(8.93,           0.019, 0.002, 0.22);
    }
  }

  // All sources and the room response have finite tails. Render them once
  // past the loop boundary, then fold them onto the start before limiting.
  function encodeLoop(rendered, frames, volume) {
    const bytes = new ArrayBuffer(44 + frames * 4);
    const view = new DataView(bytes);
    function tag(offset, name) {
      for (let i = 0; i < name.length; i++) view.setUint8(offset + i, name.charCodeAt(i));
    }
    tag(0, 'RIFF');
    view.setUint32(4, bytes.byteLength - 8, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 2, true);
    view.setUint32(24, RATE, true);
    view.setUint32(28, RATE * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, frames * 4, true);
    for (let channel = 0; channel < 2; channel++) {
      const data = rendered.getChannelData(channel);
      for (let i = 0; i < frames; i++) {
        let sample = data[i];
        for (let j = i + frames; j < data.length; j += frames) sample += data[j];
        const pcm = Math.round(Math.tanh(sample) * volume * 32767);
        view.setInt16(44 + 4 * i + 2 * channel, pcm, true);
      }
    }
    return new Blob([bytes], { type: 'audio/wav' });
  }

  window.CoveSound = class CoveSound {
    constructor() {
      this.volume = 0.8;
      this.surf = 0;
      this.playing = false;
    }

    get time() {
      return this.ctx?.currentTime ?? 0;
    }

    async unlock() {
      if (!this.ctx) {
        const ctx = new AudioContext();
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(ctx.destination);
        const limiter = ctx.createWaveShaper();
        limiter.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh(3 * (i / 2048 - 1)));
        this.mix = ctx.createGain();
        this.mix.gain.value = 1 / 3;
        this.mix.connect(limiter).connect(this.master);
        this.backing = ctx.createGain();
        this.backing.connect(this.mix);
        this.impulse = roomImpulse(ctx);
        this.updateSurf();
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
    }

    setVolume(value) {
      this.volume = unit(value);
      this.master?.gain.setTargetAtTime(this.volume, this.time, 0.015);
    }

    setSurf(value) {
      this.surf = unit(value);
      this.updateSurf();
    }

    updateSurf() {
      if (!this.ctx) return;
      const amount = this.playing ? this.surf : 0;
      if (amount && !this.surfSource) {
        const source = this.ctx.createBufferSource();
        this.waves ??= shoreline(this.ctx, 16 * this.ctx.sampleRate);
        source.buffer = this.waves;
        source.loop = true;
        this.surfGain = this.ctx.createGain();
        this.surfGain.gain.value = 0;
        source.connect(this.surfGain).connect(this.backing);
        source.start();
        this.surfSource = source;
      }
      if (this.surfSource) {
        this.surfGain.gain.setTargetAtTime(amount, this.time, amount ? 0.3 : 0.035);
        if (!amount) {
          this.surfSource.stop(this.time + 0.3);
          this.surfSource = null;
        }
      }
    }

    start() {
      this.stopPreview();
      this.playing = true;
      this.updateSurf();
    }

    stop() {
      this.stopPreview();
      this.playing = false;
      this.updateSurf();
      // Fade the whole room, including scheduled notes. A quick restart or
      // a preview while paused gets a fresh room without the old echoes.
      if (this.bus) {
        const old = this.output;
        old.gain.setTargetAtTime(0, this.time, 0.012);
        setTimeout(() => old.disconnect(), 160);
        this.bus = null;
      }
    }

    play(voice, midi, when, duration, velocity) {
      if (!this.ctx) return;
      if (!this.bus) {
        this.output = this.ctx.createGain();
        this.output.connect(this.backing);
        this.bus = instrument(this.ctx, this.impulse, this.output);
      }
      note(this.ctx, this.bus, voice, midi, Math.max(when, this.time), duration, velocity);
    }

    // A button preview shares the master volume, but has its own fade so
    // quick comparisons never layer several different instruments together.
    preview(voice, midi) {
      this.stopPreview();
      const now = this.time;
      const output = this.previewOutput = this.ctx.createGain();
      output.connect(this.mix);
      note(this.ctx, output, voice, midi, now, voice === 'pad' ? .82 : .48, .96);

      // Make room for the attack without pausing the sequencer or its clock.
      const gain = this.backing.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(.23, now, .008);
      gain.setTargetAtTime(1, now + (voice === 'pad' ? .78 : .43), .14);
    }

    stopPreview() {
      if (!this.previewOutput) return;
      const old = this.previewOutput;
      const now = this.time;
      old.gain.setTargetAtTime(0, now, .009);
      setTimeout(() => old.disconnect(), 120);
      this.previewOutput = null;
      this.backing.gain.cancelScheduledValues(now);
      this.backing.gain.setTargetAtTime(1, now, .02);
    }

    async renderWav({ events, length, volume = this.volume, surf = this.surf }) {
      const frames = Math.round(length * RATE);
      const longest = events.reduce((max, event) => Math.max(max, event.duration), 0);
      const tail = Math.ceil((longest + RELEASE + ROOM + 0.1) * RATE);
      const ctx = new OfflineAudioContext(2, frames + tail, RATE);
      const bus = instrument(ctx, roomImpulse(ctx), ctx.destination);
      for (const event of events) {
        note(ctx, bus, event.voice, event.midi, event.time, event.duration, event.velocity);
      }
      if (surf > 0) {
        const source = ctx.createBufferSource();
        source.buffer = shoreline(ctx, frames);
        const level = ctx.createGain();
        level.gain.value = unit(surf);
        source.connect(level).connect(ctx.destination);
        source.start();
      }
      return encodeLoop(await ctx.startRendering(), frames, unit(volume));
    }
  };
})();
