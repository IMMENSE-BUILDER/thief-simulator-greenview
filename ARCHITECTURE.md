# Architecture

TypeScript, Vite and Three.js. All assets are generated in code. `npm run dev`, `npm run build`, `npm test`.

`src/core` holds contracts and simulation shared by everything; `src/data` holds the six authored houses and catalogs. Four subsystems implement the services declared in `core/types.ts` and are wired up in `src/main.ts` through `GameContext`.

| Directory | Factory | Owns |
| --- | --- | --- |
| `src/world` | `createView` | Street, houses, furniture, materials, sky and day cycle, light rendering, camera, cutaway, player flashlight beam, night vision post effect, breaker box / keypad / safe meshes, door and window animation |
| `src/characters`, `src/ai` | `createCharacter`, `createAi` | Articulated people and dog, resident routines, perception, guards, CCTV and laser meshes and cones, vision cones, sound rings, alarms, police |
| `src/heist` | `createHeist` | `E` interactions, tools, minigames, loot props, backpack, heavy carry, vehicles and trunk |
| `src/ui`, `src/audio`, `src/economy` | `createUi`, `createAudio`, `createEconomy` | HUD, panels, map, title, hideout, shop, contracts, busted flow, all sound |

## Space

Metres, y up, +x east, +z south. Yaw 0 faces +z and grows toward +x. Storeys are 3 m (`STORY_H`). The street runs along x at z = 0, from the turning circle (x = -56) to the exit gate (x = 88). Everything in `HOUSES` is already in world space. The collision, sight, sound and path queries are in `core/world.ts`; do not build a second collision system.

## Who does what where systems meet

- **Openings** (`Opening`): heist and AI set `open` / `locked` / `broken` and emit `openingChanged`. World eases `swing` and draws the leaf, the cut pane, or the damage.
- **Loot**: heist draws every `Loot` with `container === null` at its position, and contained loot once its furniture is `opened`. World never draws loot. A `wall_frame` is only a hanging point, so world draws nothing for it; the painting is loot. Taking or swinging aside a painting whose frame `conceals` a safe sets `moved` on the frame.
- **Containers**: heist sets `Furniture.opened` and emits `containerOpened`; world animates the safe door, case or drawer.
- **Power**: heist sets `houses[id].powerOff[group] = seconds` and emits `powerChanged`; AI counts it down, restores it and emits again, and sends someone to investigate. `ctx.lights.powered()` answers whether a group is live.
- **Alarms**: AI arms them by schedule, starts `entryDelay` when an exterior opening changes while armed, and trips them. A successful keypad hack in heist clears `alarmArmed` and `entryDelay` and emits `alarmDisarmed`.
- **Lights**: `ctx.lights` is the truth for what is lit; AI switches room lights with routines and fires motion lights; world renders them.
- **Stealth**: AI writes `player.visibility` and `player.light`. All sound goes through `makeNoise`; AI draws the rings and hears them.
- **Recon**: heist sets `player.scoping` and pans the view; AI logs residents and cameras in view to `houses[id].recon` / `securityKnown` and emits `reconLogged`.
- **Leaving**: heist calls `economy.enterHideout(hot)` when a driven vehicle passes `STREET.gateX`, unless `police.roadblock`. AI emits `playerCaught`; economy applies the penalty and moves to the hideout. `resetRun` in `core/state.ts` starts a new run, followed by `ai.reset()` and `heist.reset()`.
- **Minigames** mount inside `ui.overlay`, set `player.busy` and `input.captured`, and use the variables in `ui/theme.css`. The world keeps running behind them.

## Controls

`WASD` move or drive, `Shift` sprint, `C`/`Ctrl` crouch, `E` interact, `F` flashlight, `N` night vision, `G` drop, `Space` or left click use tool, `1`-`6` select tool, `Q`/`R` rotate camera, wheel zoom, `Tab` notebook, `J` contracts, `M` map, `I` pack, `T` wait, `H` horn.

## Playtesting

`?debug` exposes `window.__game` (see `main.ts`): `manual(true)`, `run(seconds)`, `teleport(x, z, level)`, `setHour(h)`. `node scripts/shot.mjs out.png "G.teleport(48, 0)"` captures a frame; set `SWIFTSHADER=1` on machines without a GPU.
