# Roadmap — Jonathan's design notes (Dec 2026)

## Next up
1. **Rival ships, F-Zero style** — a field of other art-cube ships. Only **3 are serious contenders** for 1st place; the rest are stragglers, and some of them are genuinely annoying (weaving, blocking the safe line) so winning takes skill and patience. Collisions with any ship knock blocks off yours. Every rival has **brake lights and headlamps**, which also help light the dark tunnels. Race position shown (1st/2nd/…).
1b. **Weapons — classic Space Invaders style**, all made of art cubes:
   - **Blasters (X / F)**: Star Wars-style plasma bolts (red glow sheath, white-hot core), one short blast each, not a beam. **Hold to rapid-fire** (12 volleys/s). A **plasma magazine** (red bar under the turbo meter) drains while you fire (about 6 s of continuous fire) and refills fast when you ease off; run it dry and the guns lock until it's back to 35%. (Changed Dec 14 from the original one-shot-at-a-time rule.)
   - **Phaser upgrades come from beacon buoys** (updated Dec 14): 1 to 4 wide. Upgrades show up as **glowing, spinning 3D "X2" / "X3" / "X4" signs made of art cubes** (the number is what you'll have after grabbing it). Every **blue** one adds a gun (single, double, triple, **QUAD**), the rare **gold beacon** adds two. Blue beacons come about every 16 s. Grabbing one also **rebuilds the whole ship** (full energy, every cube back). You keep your guns until you take a hit: each wall crash or rival bump costs one gun level.
   - **Bunker shields**: a little bunker of cubes guards your tail and **erodes block by block** as it absorbs hits; pit stops rebuild it.
   - **Enemy shots** use the three classic bomb types: slow straight **plunger**, side-to-side **zigzag**, fast **rolling** shot (the 3 contenders fire these).
   - **Mystery ship**: a cube saucer occasionally streaks along the far wall; hit it for a bonus (full turbo, bunker rebuild, or points) and it drops a beacon you have to catch before it's gone.
   - **Straggler packs** move in formation like invader rows, and get faster and twitchier as you pick them off.
   - Every hit knocks cubes off whatever it strikes.
   - **Blast through obstacles — if you plan ahead**: every phaser hit blows a few cubes out of an obstacle wall; a ship-sized hole takes several hits through three layers. With one shot in the air at a time (and flight time to the wall), you have to start firing as soon as an obstacle begins assembling out of the tunnel wall — **no last-minute blasting**. Any cube still on your line hits you. Double/triple phasers make it more practical.
1c. **Points everywhere, live** — the score ticks up in real time with little popups where each point came from: blasting cubes (bonus for clearing a full hole), close dodges, near misses with rivals, hitting rivals and the saucer, grabbing beacons, long turbo burns; combos multiply it all.
   - **Hidden bonus obstacles**: some "obstacles" are really bonus caches disguised as walls, given away only to perceptive eyes (a faint shimmer, a pulse slightly off the beat, a seam in the art tiles). Ram one on purpose and it bursts into bonus points instead of damage. Sometimes the tell is obvious, sometimes barely there, and sometimes a real obstacle **fakes the tell** to trick you.
   - **End-of-level upgrade shop**: after you break through the end wall, bonus points convert into upgrades for the next level (phaser level, stronger bunker, turbo capacity, hull repair).
2. **Ramps** — launch you airborne over obstacles; you land with a thud (camera shake, sparks).
3. **Open-sky half-shell sections** — BUILT Dec 14 (first version): once or twice a song (~13 s, away from dark sections and pit stops) the roof of the tube peels away. The floor half stays solid; the exposed half becomes a **see-through cage of art-cube bars**, so you watch the scenery through it. A few rare **holes** in the cage (no bars, so you can see them coming) sit well up on the roof: drive onto one and you fall out and die. No wall obstacles inside the open stretch; pickups, beacons and pits sit on the floor half; rivals stay on the floor half.
   - **Each song has its own scenery** (picked from the song): Art City (towers), Floating Isles (tumbling cubes), Colonnade (pillars and arches), Helix (spiralling strands), Pyramids (stepped mountains), each with its own sky colour.
   - Still to do from the original idea: **wind** pushing the ship and moving the scenery, cages that disappear at random, and flying off the edge -> respawn **blinking with a time penalty** instead of dying.
   - Original notes: **Half-pipe levels** — open half-tunnels instead of a full tube:
   - **Wind** that pushes the ship around, and also moves the scenery on the half-pipes.
   - Different scenery from the tube levels.
   - **Cages** arch over the top in places and act as a barrier against flying off; they often disappear at random, leaving fully open shells.
   - You **can fly off course** (unlike tubes, going "over the top" is out). You reappear **blinking**, with a **time penalty**, and rivals pass you; the blinking stops once you've been back on the track for a moment.

## Rules already decided
- In full tunnels there is **no "upside down"**: the camera always makes wherever the ship is the floor. Only half-pipe levels have an "off the edge".
- Everything is made of the art cubes.
- Brake slows the ship but never stops it.

## Done\n- Turbo afterburner (A): own meter, hot-orange flame that quiets, lockout recharge, overcharge to 200% for a stronger blue burn.\n- Camera roll lag: holds while you steer, then makes your spot the floor.
- Art-cube tunnel, ship, obstacles, pickups; tracks built from songs (beats, energy, twists).
- Survive and Time Trial modes; per-song top-10 tables with 3-letter initials.
- Damage: cubes break off (wing tips first), back of ship tints red, sputter, explode into blocks.
- Pit stops that beam energy and rebuild the ship.
- Turbo pitch (L1/R1) with momentum; boost; brake.
- Dark sections + headlights (Y); mirror-block wall patches that reflect the ship's underside.
- End-of-tunnel wall you smash through into the next level (next song).
- Controller setup screen for non-standard pads; instrumentals soundtrack filter.

## Campaign (Dec 14)
- [x] CAMPAIGN mode (D-pad left/right on the menu): 8 levels, each its own song and scenery; finish in the top 3 to pass, clear all 8 to beat the game. Progress saved.
- [x] Rivals shoot back — green bolts; a hit costs energy and one gun level. Contenders fire more than stragglers; later levels fire more and race faster.
- [x] Three new open-sky sceneries: CRYSTAL SPIRES, HOOPS, ART OCEAN (8 total, one per level); every song gets at least one open-sky stretch.
