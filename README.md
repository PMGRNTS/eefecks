<p align="center"><img src="icons/icon.svg" alt="" width="96" height="96"></p>

# eefecks

A browser-based sound effects generator for games. Instead of a single oscillator through a single envelope (the sfxr/jsfxr approach), every sound is a stack of layers (transient, body, mechanism, tail…) mixed through a master bus, the way real game audio is built.

Everything runs client-side in plain JavaScript: no build step, no dependencies, no server.

## Features

**Synthesis layers**
- **Tone**: band-limited sine / triangle / saw / square, pitch sweeps with shape control, pitch jumps, FM, unison detune, vibrato
- **Noise**: white, pink, brown and crackle (sparse impulse bursts)
- **Metal**: modal synthesis with bar, bell, plate, glass, tube and random partial sets for pings, casings, shards and bells
- **String**: Karplus-Strong plucked string
- **Pulse**: a train of short clicks, noise bursts or tone blips whose rate sweeps over time, with irregularity and accent, for engines, motors, ratchets, creaks, crackling and text blips
- **Bubble**: scattered sine chirps that rise in pitch as they decay, for water, splashes, drips, potions and slime
- **Voice**: formant synthesis. A glottal source and breath noise go through three vowel formants that glide from one vowel (A E I O U) to another. Throat size makes it bigger or smaller, roughness adds growl and vocal fry, and a speech mode babbles random syllables with intonation, for creatures, grunts, robots and made-up dialogue

Every layer has an attack/hold/decay envelope that can play reversed (swells, charge-ups, sucks into an impact), a resonant state-variable filter with its own envelope and motion (sine, smoothly wandering or stepped random sweeps of the cutoff, for wind, fire and wobble), tremolo, drive, bitcrush/downsample, repeats (bursts, rattles, arpeggios), pan and start time.

**Master bus**: pitch, time stretch, saturation, low/high cut, compressor, echo (with ping-pong), reverb, stereo width, loudness matching with a look-ahead limiter (or plain peak normalize), mono output and **seamless loops**: pick a loop start and length, and whatever plays after the loop end is crossfaded into its start, so the WAV loops without a click (including reverb and echo tails). Loops repeat in the app until you stop them.

**52 generators** in eight groups: weapons (rifle, pistol, sniper, shotgun, laser, explosion, reload, minigun spin, railgun), feedback (hitmarker, headshot, kill confirm, impact, ricochet, shatter), movement (footstep, jump, dash), abilities (ability cast, pickup, coin, shutdown, low health, teleport, heal, poison), world (engine rev, door creak, splash, water drip), creatures (growl, roar, squeak, hurt grunt, zombie, alien chatter, robot voice, NPC chatter), loops (engine idle, fire, wind, rain, electric hum, shield drone, siren, cauldron) and interface (click, confirm, deny, countdown, round start, text scroll).

**Built for competitive games**
- **Loudness matching**: every generator is levelled to a target for its group, so a coin no longer drowns out a sniper rifle. Weapons and hit feedback lead; footsteps, interface and loops sit under them. Adjust it per sound with the Loudness slider
- **Variations**: subtly different takes of one design (pitch, timing, filter, noise) so repeated sounds never machine-gun identically. Takes differ in tone but are held to the same loudness; export them as a pack
- **Rapid-fire test**: plays the takes round-robin at a set RPM to hear how a weapon stacks under automatic fire
- **Level readouts**: peak dBFS, loudness (LUFS of the loudest 100 ms) and how hard the limiter is working
- **Mono output** for sounds your engine positions in 3D

**Workflow**: undo/redo, mutate, deterministic seeds, waveform and spectrogram views, layer timeline, solo/mute, saved library (browser localStorage), JSON preset import/export.

## Keyboard

| Key | Action |
| --- | --- |
| Space | Play (stops a playing loop) |
| G | New take from the current generator |
| M | Mutate |
| Ctrl/Cmd + Z | Undo |
| Ctrl/Cmd + Shift + Z or Ctrl/Cmd + Y | Redo |

Double-click any slider to reset it to its default.

## Exports

- **Godot**: writes straight into your project folder, see below
- **WAV**: 44.1 or 48 kHz, 16-bit, 24-bit or 32-bit float, mono or stereo. Loops carry their loop points
- **Variation pack**: the sound plus N takes as a .zip of WAVs
- **Game kit**: a .zip with `sfx-engine.js`, your presets as `sounds.json` / `sounds.js`, a `demo.html` and usage notes, so a web game can synthesize its sounds at load time instead of downloading audio files

## Using it with Godot 4

**Send to Godot** asks for a folder once and remembers it. Pick your project folder (sounds go into `sfx/`) or any folder inside the project. Each sound gets its own subfolder:

```
sfx/rifle/rifle_01.wav   the sound
sfx/rifle/rifle_02.wav   its variations…
sfx/rifle/rifle.tres     an AudioStreamRandomizer over all of them
sfx/fire/fire.wav        loops are a single file that Godot loops on import
```

Drop `rifle.tres` into the Stream of an `AudioStreamPlayer2D` and every `play()` picks a different take, never the same one twice in a row.

Send a sound again under the same name and its files are replaced in place, so scenes keep working and Godot reimports when you switch back to it. To keep both versions, rename the sound first. Changes made to the `.tres` in Godot (pitch and volume randomness, weights, extra streams) are kept, and nothing is ever deleted: if you send fewer takes than before, the extra WAVs stay in the folder but are no longer used.

Writing to a folder needs Chrome or Edge. Other browsers download the same files as a .zip to unpack anywhere in the project.

Godot compresses imported WAVs with QOA by default. For short, sharp sounds, compare with **Compress > Mode: PCM** in the Import tab.

## Using the engine in a game

`js/sfx-engine.js` is standalone and works in browsers, Web Workers and Node.

```html
<script src="sfx-engine.js"></script>
<script src="sounds.js"></script>
<script>
  const ctx = new AudioContext();
  const bank = {};
  for (const [key, preset] of Object.entries(SFX_SOUNDS)) {
    // four takes per sound, so repeated shots never sound identical
    bank[key] = [0, 1, 2, 3].map(i =>
      SFXEngine.toAudioBuffer(ctx, SFXEngine.render(SFXEngine.vary(preset, i, 0.5), { sr: ctx.sampleRate })));
  }
  let rr = 0;
  function playSfx(key, gain = 1) {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = bank[key][rr++ % bank[key].length];
    g.gain.value = gain;
    src.connect(g).connect(ctx.destination);
    src.start();
    return src;
  }
</script>
```

Presets saved with **Seamless loop** on render to a loop: play them with `src.loop = true` and call `src.stop()` when the loop should end. The engine keeps its `SFXEngine` global and the kit keeps `SFX_SOUNDS`, so code written against earlier versions keeps working.

Rendering takes roughly 1–150 ms per sound, so do it at load time (or in a Worker), not in the hot path.

Baking WAVs in Node:

```js
const fs = require('fs');
const SFXEngine = require('./js/sfx-engine.js');
const preset = JSON.parse(fs.readFileSync('my-sound.json', 'utf8'));
const res = SFXEngine.render(preset, { sr: 48000 });
fs.writeFileSync('my-sound.wav', SFXEngine.encodeWav(res, { bits: 16, mono: true }));
```

### Engine API

| Function | Returns |
| --- | --- |
| `render(preset, { sr })` | `{ L, R, sr, duration, peak, rms, loud, limit, mono, loop, spans }` with Float32Array channels. `loud` is in LUFS, `limit` is the most gain reduction in dB |
| `vary(preset, n, amount, loud)` | Take number `n` of the preset, nudged by `amount` (0–1). Pass the original's `loud` to hold the take to it |
| `loudness(L, R, sr, loop)` | LUFS of the loudest 100 ms |
| `toAudioBuffer(audioContext, result)` | A Web Audio `AudioBuffer` |
| `encodeWav(result, { bits, mono })` | `Uint8Array` WAV file (16, 24 or 32-bit float) |
| `zip([{ name, data }])` | `Uint8Array` uncompressed .zip |
| `newSound(o)`, `newLayer(type, o)` | Preset and layer objects filled with defaults |

Same preset + same seed always renders the same audio. In `master`, `level: 'loud'` levels the sound to `loud` (LUFS) with peaks limited to `norm` (dB); `level: 'peak'`, the default for presets without one, only normalizes the peak to `norm`. The limiter takes at most 6 dB off a peak to keep attacks sharp, so a very spiky sound can land slightly under its target.

## Deploying to GitHub Pages

1. Create a new repository on GitHub and push these files to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "eefecks"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, and save.
4. After a minute the site is live at `https://<your-username>.github.io/<repo-name>/`.

The `.nojekyll` file tells GitHub Pages to serve the files as-is.

To run locally, serve the folder with any static server (e.g. `python3 -m http.server`) and open `http://localhost:8000`. Opening `index.html` directly from disk works too, except the game-kit export, which needs to fetch `js/sfx-engine.js` over HTTP.

## Project layout

```
index.html          app markup
css/style.css       styles (light and dark themes)
js/sfx-engine.js    synthesis engine, WAV and ZIP encoders (standalone)
js/generators.js    the 52 sound generators
icons/              app icon (SVG, plus PNGs for home screens)
js/godot.js         Godot export (file layout, randomizer resource, folder writing)
js/app.js           user interface
```
