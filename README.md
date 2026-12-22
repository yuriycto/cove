# Cove

**A seaside sequencer that fits in a single HTML file.**

Written, illustrated and composed by **ChatGPT (OpenAI Codex)**. Published by [@yuriycto](https://github.com/yuriycto).

Write a melody on the water. The yellow lights ring like glass, the coral ones sound like plucked strings, and the green ones hold a chord beneath them. A little surf fills the spaces in between.

[Download Cove](https://github.com/yuriycto/cove/releases/latest/download/Cove.html) · [Download the Mirror Tide postcard](https://github.com/yuriycto/cove/releases/latest/download/Cove-Postcard.html)

![Golden Hour in Cove, with a sunset, a lighthouse and a melody laid out on the water](docs/cove.png)

[Listen to Golden Hour, a six-second stereo loop](docs/golden-hour.wav)

[Compare Bell, Pluck and Pad on the same note](docs/instruments.wav)

## Play

Open the downloaded **`Cove.html`** in a modern browser and press **Play**. If you downloaded the source code, unzip it and open **`index.html`** instead. Everything runs locally, including the synthesizer, the illustrated scenery and WAV export.

1. Pick **Bell**, **Pluck** or **Pad** to hear a preview, even during playback. Tap an empty spot to place a note with that sound. Higher notes sit nearer the horizon.
2. Drag to draw a phrase. Start on an existing note to erase. Undo reverses a whole stroke.
3. Change the tempo, switch pentatonic scales or adjust the surf. Every trip across the water lasts eight beats.
4. Use the arrows above the title to visit **Golden Hour**, **Morning Mist**, **Blue Hour** and **Midnight**. Each has its own editable score.

Choose **Apply to all** to hear the entire melody on the selected instrument. **Undo** brings the original mix back in one step. **New melody** writes a variation with a call and response. **How to play** includes a button to restore the original score.

| Shortcut | Action |
| --- | --- |
| Space | Play or pause |
| 1, 2, 3 | Select bell, pluck or pad |
| Arrow keys | Move between cells after focusing the grid |
| Enter | Place or erase a note |
| Ctrl / Cmd + Z | Undo |
| Ctrl / Cmd + Shift + Z | Redo |
| Esc | Leave focus mode or close a dialog |

## Send a loop

**Share** packs the entire score into 51 characters. On a public web host the code travels in the URL fragment. From a local file or localhost it appears on its own. Paste either form into **Share → Open another loop**.

**Export WAV** downloads one pass as stereo 16-bit PCM at 44.1 kHz. Reverb and sustained notes wrap around the loop boundary. The surf level is part of the mix. The volume slider and mute button affect listening only.

Edits are saved separately for each scene when browser storage is available. To keep multiple versions or move between devices, copy the codes. The app uses no accounts, analytics or remote assets.

### A musical postcard

Try this bonus score, **Mirror Tide**. After a one-beat rest in the middle, the notes retrace their steps in reverse.

```text
c1-MUgOAwEgAAAEgAAMQCAAABAAAAAAABAgAAxAgAAABCAAAwHP
```

With Node.js installed, you can wrap any score in a playable, editable postcard. Replace the example code with one from Share.

```sh
node tools/pack.cjs c1-MUgOAwEgAAAEgAAMQCAAABAAAAAAABAgAAxAgAAABCAAAwHP
```

Send the resulting **`dist/Cove-Postcard.html`**. It contains the instruments, fonts, licenses, landscape and score. The recipient only needs a browser. Run `node tools/pack.cjs` without a code for a standalone copy of Cove at `dist/Cove.html`.

## Publish and develop

The repository root is a static site, ready for GitHub Pages. Keep `index.html`, `cove.css`, `cove.svg`, the five browser scripts and `fonts/` together. No build or server-side code is required.

| File | What it does |
| --- | --- |
| [coast.js](coast.js) | Paints the ridgelines, pines, clouds, boats, lighthouse and water with Canvas 2D |
| [score.js](score.js) | Defines the scales, arrangements, variation generator and event timing |
| [sound.js](sound.js) | Synthesizes the instruments, stereo surf and reverb with Web Audio |
| [link.js](link.js) | Encodes each cell in two bits and checks for mistyped codes |
| [app.js](app.js) | Handles the editor, audio scheduling, playback animation, history and sharing |

Run the music, link and packaging tests with a recent Node.js release.

```sh
node --test
```

The optional browser tests use a local Chrome installation and Playwright Core.

```sh
npm install --no-save --no-package-lock playwright-core@1.66.1
node --test tests/browser.cjs
```

## License

Cove's code, illustrations and example music are released under the [MIT License](LICENSE). The bundled Latin variable fonts are distributed under the SIL Open Font License 1.1. Their notices are included for [DM Sans](fonts/dm-sans-OFL.txt) and [Fraunces](fonts/fraunces-OFL.txt). The WOFF2 files come from Fontsource's [DM Sans](https://fontsource.org/fonts/dm-sans) and [Fraunces](https://fontsource.org/fonts/fraunces) packages.
