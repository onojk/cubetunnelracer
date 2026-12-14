# Cube Tunnel Racer

A very fast 3D tunnel racer where **everything is made of art cubes** — the tunnel, the ship, the obstacles, the pickups. Every cube face is a tile cut from Jonathan Kendall's digital art, and every track is built from a song: the tunnel twists harder in loud sections, obstacles assemble out of the walls on the beats, and pit stops sit in the calm stretches.

Runs in Chrome with [three.js](https://threejs.org/) — thousands of instanced cubes at 60+ fps on a laptop.

## Play

```bash
python3 make_assets.py     # builds atlas.jpg + songs.json from your art and music (paths inside)
./play.sh                  # serves the game locally and opens it full-screen in Chrome
```

## Modes

- **Survive the Song** — make it to the end of the track; score from distance, dodges and pickup combos.
- **Time Trial** — race to the checkered finish line as fast as you can.

Each song keeps its own top-10 table (fastest times / high scores) with arcade-style 3-letter initials.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Steer | ← / → | D-pad / left stick |
| Boost (costs energy) | Space | A |
| Brake | Shift | B |
| Turbo pitch (sideways kick with momentum — taps stack) | Q / E | L1 / R1 |
| Pause / start | Esc / Enter | START |
| Pick song · switch mode | ↑ ↓ · ← → | D-pad |
| Controller setup (press-each-button) | C | — |
| Wall brightness | - / = | — |
| Instrumentals only / all songs | I | — |

Any controller works: non-standard pads get a one-time setup screen, and the layout is saved.

## Damage and pit stops

Hits knock real cubes off the ship — wing tips first — and a badly damaged ship shakes, flickers and sputters before it blows apart into its blocks. Fly along a green **pit** runway to beam energy in and rebuild the ship cube by cube.

## Your own art and music

`make_assets.py` expects an art atlas at `~/cubebots/build/atlas.png` (a 64×64 grid of tiles, six per cube) and music in `~/radio/music/<album>/<track>.mp3`. Point it at your own to make the game yours. `vocal_scan.py` (optional, needs [Demucs](https://github.com/facebookresearch/demucs)) marks instrumental albums.

## License

Code: MIT (see `LICENSE`). three.js (vendored in `vendor/`) is MIT, © three.js authors.
The art and music are **not** included in this repository and are not covered by the code license.
