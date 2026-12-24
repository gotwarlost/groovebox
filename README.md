# Groovebox · Pulse GB–08

An eight-track drum machine for the browser, written in [Blood](https://blood-lang.org/). 
Edit a 16-step loop while it plays, swap in your own samples and export a stereo WAV. 
Two WebAssembly modules handle the editor and audio. Everything runs locally.

"I" built Groovebox with OpenAI Codex (GPT-6.3 Astra Medium) to see how far we could push Blood in the browser. 
Codex wrote the drum synthesizers, built the sequencer UI and tested playback against the original JavaScript engine.

**[Play Groovebox in your browser](https://gotwarlost.github.io/groovebox/)**

![Pulse running Night drive with the mixer, step grid and playhead visible](preview.png)

## Run locally

Use a POSIX shell, Node.js 20 or later with npm, and Blood on your PATH. The tested toolchain is Blood 0.0.20 and Zig 0.13.0 on Apple Silicon. npm installs the linker for that platform. Elsewhere, install wasm-ld or Zig on your PATH. Set ZIG to an absolute executable path to select a specific Zig installation.

```sh
npm ci
npm run build
npm start
```

Open [localhost on port 4173](http://127.0.0.1:4173/) and press **Space**. Set PORT to change the port. The first build needs access to the Blood packages pinned in package.lock. Both build scripts keep the Blood cache in .tools and also look for a compiler in .tools/blood/bin.

Every push to main runs the [Pages workflow](.github/workflows/pages.yml). It builds both WASM modules, runs the Blood, Node and Chrome tests, then publishes only the contents of `dist/` to GitHub Pages.

For static hosting, publish the contents of **dist/** over HTTPS. Serve .wasm as application/wasm. All assets use relative paths, including the AudioWorklet. Opening index.html directly from disk will not work.

## Play

Try **Classic rock** and **Chicago shuffle** back to back. Watch how the offbeat moves while the grid stays at 16 steps. The picker contains 18 grooves grouped by style. Editing a pad changes the name to Custom until the pattern matches a groove again. Selecting the current groove preserves tempo and mixer edits.

| Action | Control |
| --- | --- |
| Start or stop | Space |
| Trigger a voice | Keys 1–8 or a track name |
| Toggle a step | Click, tap or press Enter on a focused pad |
| Paint or erase | Drag from a pad. On touch screens hold first, then drag |
| Move along a narrow timeline | Swipe horizontally or use the arrows. Follow returns to the playhead |
| Undo or redo | Ctrl/Cmd+Z or Ctrl/Cmd+Shift+Z |
| Adjust tempo | Drag the slider or enter 50–220 BPM and press Enter |
| Change swing | Set the amount and choose eighths or sixteenths |
| Replace a sound | Use ↑ on its track. The mixer moves below the grid on small screens |

Save writes a JSON project with mixer settings and embedded custom samples. Open restores that project. Export WAV renders one bar at 48 kHz, stereo, 16-bit PCM. The synthesized kit requires no audio downloads.

## How it works

```mermaid
flowchart LR
  UI["panel.wasm · Blood UI"] -->|commands| Host["Browser host"]
  Host -->|edits| Session["core.wasm · session"]
  Session -->|snapshot| Host
  Host -->|model and playhead| UI
  Host -->|settings and samples| Worklet["AudioWorklet · core.wasm"]
  Worklet -->|step times| Host
  Worklet --> Output["Stereo output"]
  Host --> Bounce["Offline core.wasm · WAV"]
```

Start with [app.js](app.js) and [engine.js](engine.js) for the WASM calls. Open [doc.html](doc.html) locally for a guided tour from a pad press to the output buffer, with an interactive swing calculator.

- [core/catalog.blood](core/catalog.blood) defines the grooves. Each row fits in one integer.
- [core/commands.blood](core/commands.blood) applies edits. [core/session.blood](core/session.blood) keeps 64 undo steps and groups a drag into one edit.
- [ui/](ui/) owns layout, controls, hit testing and the playhead. [browser/](browser/) exposes the Blood UI surface to the browser.
- [core/main.blood](core/main.blood) synthesizes the eight voices at startup. [core/render.blood](core/render.blood) schedules and mixes them for both playback and [WAV export](core/wav.blood).
- [prepare-host.mjs](prepare-host.mjs) adapts the locked Blood UI web host for Canvas2D. Edit the adapter and rebuild to change the generated web files.

## Check a change

Rebuild both modules after editing Blood source. The build runs Blood checks and tests. Then run the following from the project root.

```sh
npm test
npm run smoke
```

The Node tests check pad geometry, catalog data, swing timing, sample handling, project validation and audio parity. The smoke test uses installed Chrome through Playwright to drive the accessibility controls with keyboard, mouse and touch. It compares all 18 grooves at three tempos each against the JavaScript reference mixer, including WAV bytes.

Set TEST_LARGE_PROJECT=1 for a full sample bank round trip. Run `node tests/bench.mjs` for a local rendering benchmark or `node tests/live.mjs https://example.org/path/` to check a hosted build.

## License

[MIT](LICENSE). The generated distribution includes Blood runtime and UI code under its [MIT notice](LICENSE-BLOOD). The GitHub mark comes from [Octicons](https://github.com/primer/octicons) ([MIT](LICENSE-OCTICONS)).
