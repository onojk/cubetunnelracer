# Cube Tunnel Racer

A very fast 3D tunnel racer where **everything is made of art cubes** — the tunnel, the ship, the obstacles, the pickups. Every cube face is a tile cut from Jonathan Kendall's digital art, and every track is built from a song: the tunnel twists harder in loud sections, obstacles assemble out of the walls on the beats, and pit stops sit in the calm stretches.

Runs in Chrome with [three.js](https://threejs.org/) — thousands of instanced cubes at 60+ fps on a laptop.

## Play

```bash
python3 make_assets.py     # builds atlas.jpg + songs.json from your art and music (paths inside)
./play.sh                  # serves the game locally and opens it full-screen in Chrome
```

## Racing

You race a field of 12 art-cube ships: **3 serious contenders** (they glow magenta, cyan and gold) and 9 stragglers — some of them deliberate blockers who drift into your line. Bumping anyone knocks cubes off both ships. Everyone has brake lights and headlamps, which help light the dark sections.

**Phasers (X / F)**: one shot per gun in the air at a time, Space Invaders style. Grab a blue **beacon buoy** for double phasers, a rare gold one for triple. Shots chip cubes out of obstacle walls — start early enough and you can blast a hole to fly through. Damage steps you back down. Points pop up live for dodges, blasts, hits, close passes, beacons and burns.

## Modes

- **Survive the Song** — make it to the end of the track; score from distance, dodges and pickup combos.
- **Time Trial** — race to the end of the tunnel as fast as you can.

Every tunnel ends in a solid checkered wall of art cubes: smash through it, the blocks spill and tumble past you, and START takes you to the next level (the next song's tunnel).

Each song keeps its own top-10 table (fastest times / high scores) with arcade-style 3-letter initials.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Steer | ← / → | D-pad / left stick |
| Turbo afterburner (own meter; locks out when emptied until it recharges; wait and it overcharges to 200% for a stronger, longer, blue burn) | Space | A |
| Brake | Shift | B |
| Turbo pitch (sideways kick with momentum — taps stack) | Q / E | L1 / R1 |
| Fire phasers | F | X |
| Headlights on / off | L | Y |
| Pause / start | Esc / Enter | START |
| Pick song · switch mode | ↑ ↓ · ← → | D-pad |
| Controller setup (press-each-button) | C | — |
| Wall brightness | - / = | — |
| Instrumentals only / all songs | I | — |
| Mirror blocks on / off | M | — |

Any controller works: non-standard pads get a one-time setup screen, and the layout is saved.

## Damage and pit stops

Some stretches of the course go **dark** — hit the headlight button and the ship's nose throws a white beam; you race inside your own light.

Patches of the tunnel wall are **mirror blocks** that reflect the live tunnel around them — fly over one and you see the underside of your ship.

Hits knock real cubes off the ship — wing tips first — and the back of the ship tints red as it breaks, and a badly damaged ship shakes, flickers and sputters before it blows apart into its blocks. Fly along a green **pit** runway to beam energy in and rebuild the ship cube by cube.

## Your own art and music

`make_assets.py` expects an art atlas at `~/cubebots/build/atlas.png` (a 64×64 grid of tiles, six per cube) and music in `~/radio/music/<album>/<track>.mp3`. Point it at your own to make the game yours. `vocal_scan.py` (optional, needs [Demucs](https://github.com/facebookresearch/demucs)) marks instrumental albums.

## License

Code: MIT (see `LICENSE`). three.js (vendored in `vendor/`) is MIT, © three.js authors.
The art and music are **not** included in this repository and are not covered by the code license.
