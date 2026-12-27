# Thief Simulator: Greenview Terrace

An isometric 3D stealth heist game that runs in the browser. Case six houses on a suburban street, break in, carry the loot to your van and get out before the police arrive. Built with TypeScript, Vite and Three.js (WebGL2). Models, textures and sounds are generated in code.

## Run it

```bash
npm install
npm run dev      # http://localhost:5190
npm run build    # type check and production build in dist/
npm run preview  # serve the production build
npm test
```

Use a browser with WebGL2 and hardware acceleration. If the frame rate is low, reduce the quality in Settings.

## How to play

1. Watch a house and learn its routine. What you see goes in the notebook.
2. Get in by picking a lock, cutting glass, forcing an opening or finding an easier way.
3. Fill the backpack. Large items need both hands and go in the van.
4. Drive out through the gate at the east end of the street. A police roadblock closes it.
5. Sell the loot in the hideout, take contracts and buy better gear for the harder houses.

Progress is saved in the browser's local storage.

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` or arrows | Move, drive |
| `Shift` | Sprint |
| `C` or `Ctrl` | Crouch |
| `E` | Interact |
| `Space` or left click | Use the selected tool |
| `1` to `6` | Select a tool |
| `F` / `N` | Flashlight / night vision |
| `G` | Drop what you are carrying |
| `Q` / `R`, mouse wheel | Rotate the camera, zoom |
| `Tab` / `J` / `M` / `I` | Notebook / contracts / map / backpack |
| `T` | Wait |
| `H` | Horn |
| `Esc` | Pause or close |

## Development

[ARCHITECTURE.md](ARCHITECTURE.md) describes the subsystems, the coordinate system and the debug hooks.

- `node scripts/shot.mjs out.png "G.teleport(48, 0)"` captures a frame.
- `node scripts/playtest/heists.mjs 1` plays a scripted heist with real key events.
- `node scripts/perf.mjs out.json` measures frame times on a GPU.
