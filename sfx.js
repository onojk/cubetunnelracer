// sfx.js -- Cube Tunnel Racer sound effects, all synthesized live with WebAudio (no sample files).
// Every effect goes through one master bus with a compressor, so stacks of blaster bolts never clip the music.
let ctx = null, bus = null, noiseBuf = null, eng = null, pitHum = null;
const last = {};                                   // rate limits per effect name
const now = () => ctx.currentTime;
const ok = (name, gap) => { if (!ctx) return false; const t = now(); if (last[name] && t - last[name] < gap) return false; last[name] = t; return true; };

export function init(audioCtx) {
  if (ctx || !audioCtx) return;
  ctx = audioCtx;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.15;
  bus = ctx.createGain(); bus.gain.value = 0.55;
  bus.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

function noise(dur, t0 = now()) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05); return s; }
function env(g, t0, a, peak, dur, curve = 'exp') {
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + a);
  if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); else g.gain.linearRampToValueAtTime(0, t0 + dur);
}
function filt(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; }

// ---- blaster: a short descending "pew" with a plasma crackle; higher, richer and wider per gun level
export function laser(level = 1, guns = 1) {
  if (!ok('laser', 0.06)) return;
  const t = now(), base = [0, 1500, 1750, 2000, 2300][level] * (0.96 + Math.random() * 0.08);
  const g = ctx.createGain(); env(g, t, 0.004, 0.16 + 0.03 * guns, 0.17);
  const lp = filt('lowpass', 4200, 1.2); chain(g, lp, bus);
  for (let k = 0; k < Math.min(2, guns); k++) {
    const o = ctx.createOscillator(); o.type = k ? 'square' : 'sawtooth';
    o.frequency.setValueAtTime(base * (k ? 1.505 : 1), t); o.frequency.exponentialRampToValueAtTime(base * 0.11, t + 0.15);
    o.detune.value = k ? 12 : 0; o.connect(g); o.start(t); o.stop(t + 0.18);
  }
  const ng = ctx.createGain(); env(ng, t, 0.002, 0.07, 0.05);
  chain(noise(0.06, t), filt('highpass', 3000), ng, bus);
}

// ---- engine + afterburner: a constant low hum that follows your speed, a roaring burner that swells when you boost,
// and a bright blue-flame hiss on top when you're supercharged
export function engine({ playing, speed = 40, boosting = false, burnPow = 1, superCharged = false, dead = false }) {
  if (!ctx) return;
  if (!eng) {
    eng = {};
    eng.hum = ctx.createOscillator(); eng.hum.type = 'sawtooth'; eng.hum.frequency.value = 48;
    eng.humF = filt('lowpass', 220, 2); eng.humG = ctx.createGain(); eng.humG.gain.value = 0;
    chain(eng.hum, eng.humF, eng.humG, bus); eng.hum.start();
    eng.roar = ctx.createBufferSource(); eng.roar.buffer = noiseBuf; eng.roar.loop = true;
    eng.roarF = filt('lowpass', 500, 0.9); eng.roarG = ctx.createGain(); eng.roarG.gain.value = 0;
    chain(eng.roar, eng.roarF, eng.roarG, bus); eng.roar.start();
    eng.rumble = ctx.createOscillator(); eng.rumble.type = 'triangle'; eng.rumble.frequency.value = 38;
    eng.rumbleG = ctx.createGain(); eng.rumbleG.gain.value = 0; chain(eng.rumble, eng.rumbleG, bus); eng.rumble.start();
    eng.hiss = ctx.createBufferSource(); eng.hiss.buffer = noiseBuf; eng.hiss.loop = true;
    eng.hissF = filt('bandpass', 5200, 1.4); eng.hissG = ctx.createGain(); eng.hissG.gain.value = 0;
    chain(eng.hiss, eng.hissF, eng.hissG, bus); eng.hiss.start();
  }
  const t = now(), on = playing && !dead, k = 0.08;
  eng.hum.frequency.setTargetAtTime(38 + speed * 0.55, t, k);
  eng.humF.frequency.setTargetAtTime(160 + speed * 4, t, k);
  eng.humG.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.15);
  const burn = on && boosting;
  eng.roarG.gain.setTargetAtTime(burn ? 0.12 + 0.08 * (burnPow - 1) : 0, t, burn ? 0.05 : 0.35);
  eng.roarF.frequency.setTargetAtTime(burn ? 900 + 1400 * (burnPow - 1) : 400, t, 0.1);
  eng.rumbleG.gain.setTargetAtTime(burn ? 0.14 : 0, t, burn ? 0.06 : 0.4);
  eng.hissG.gain.setTargetAtTime(burn && superCharged ? 0.05 : 0, t, 0.12);
}

// ---- impacts
export function crash() {                           // nose into a wall: heavy thud + debris crunch
  if (!ok('crash', 0.15)) return;
  const t = now();
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.35);
  const g = ctx.createGain(); env(g, t, 0.003, 0.5, 0.45); chain(o, g, bus); o.start(t); o.stop(t + 0.5);
  const ng = ctx.createGain(); env(ng, t, 0.002, 0.35, 0.4);
  const f = filt('lowpass', 2400); f.frequency.exponentialRampToValueAtTime(300, t + 0.4);
  chain(noise(0.45, t), f, ng, bus);
}
export function bump() {                            // rubbing / bumping a rival
  if (!ok('bump', 0.12)) return;
  const t = now(), ng = ctx.createGain(); env(ng, t, 0.002, 0.25, 0.18);
  chain(noise(0.2, t), filt('bandpass', 700, 1.5), ng, bus);
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.12);
  const g = ctx.createGain(); env(g, t, 0.002, 0.08, 0.14); chain(o, g, bus); o.start(t); o.stop(t + 0.16);
}
export function blast(n = 1) {                      // your bolt knocks cubes out of an obstacle
  if (!ok('blast', 0.035)) return;
  const t = now(), ng = ctx.createGain(); env(ng, t, 0.001, Math.min(0.3, 0.12 + 0.04 * n), 0.09);
  chain(noise(0.1, t), filt('bandpass', 1800 + Math.random() * 1200, 1.1), ng, bus);
  const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(420 + Math.random() * 120, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
  const g = ctx.createGain(); env(g, t, 0.001, 0.08, 0.09); chain(o, g, bus); o.start(t); o.stop(t + 0.1);
}
export function hitRival() {                        // your bolt tags a rival ship: metallic clang
  if (!ok('hitRival', 0.05)) return;
  const t = now(), g = ctx.createGain(); env(g, t, 0.001, 0.14, 0.3); chain(g, bus);
  for (const f of [523, 785, 1180]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f * (0.98 + Math.random() * 0.04); o.connect(g); o.start(t); o.stop(t + 0.32); }
}
export function explode() {                         // the ship blows apart into cubes
  const t = now(); if (!ctx) return;
  const ng = ctx.createGain(); env(ng, t, 0.005, 0.7, 1.8);
  const f = filt('lowpass', 3000); f.frequency.exponentialRampToValueAtTime(120, t + 1.6);
  chain(noise(1.9, t), f, ng, bus);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(22, t + 1.2);
  const g = ctx.createGain(); env(g, t, 0.004, 0.7, 1.3); chain(o, g, bus); o.start(t); o.stop(t + 1.4);
  for (let k = 0; k < 7; k++) { const tk = t + 0.1 + Math.random() * 0.9, c = ctx.createGain(); env(c, tk, 0.001, 0.12, 0.08); chain(noise(0.1, tk), filt('bandpass', 1500 + Math.random() * 2500, 2), c, bus); }
}
export function breakThrough() {                    // smashing through the end wall
  explode();
  const t = now();
  [523, 659, 784, 1047, 1319].forEach((f, k) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = ctx.createGain(); env(g, t + 0.25 + k * 0.07, 0.01, 0.12, 0.9); chain(o, g, bus); o.start(t + 0.25 + k * 0.07); o.stop(t + 1.3 + k * 0.07);
  });
}

// ---- pickups and moves
export function upgrade(level, gold) {              // grabbed an X2 / X3 / X4 sign: rising arpeggio, brighter for gold
  if (!ctx) return;
  const t = now(), notes = gold ? [523, 659, 784, 1047, 1319, 1568] : [523, 659, 784, 1047];
  notes.forEach((f, k) => {
    const o = ctx.createOscillator(); o.type = gold ? 'square' : 'triangle'; o.frequency.value = f * (1 + 0.06 * (level - 2));
    const g = ctx.createGain(), tk = t + k * 0.055; env(g, tk, 0.005, gold ? 0.08 : 0.12, 0.3); chain(o, filt('lowpass', 5000), g, bus); o.start(tk); o.stop(tk + 0.32);
  });
}
export function cube() {                            // picked up an art cube
  if (!ok('cube', 0.04)) return;
  const t = now(), o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(1320, t); o.frequency.exponentialRampToValueAtTime(1980, t + 0.06);
  const g = ctx.createGain(); env(g, t, 0.002, 0.07, 0.12); chain(o, g, bus); o.start(t); o.stop(t + 0.14);
}
export function dash(dir) {                         // L1 / R1 turbo pitch: a quick whoosh
  if (!ok('dash', 0.1)) return;
  const t = now(), f = filt('bandpass', 400, 2.2); f.frequency.exponentialRampToValueAtTime(2600, t + 0.22);
  const g = ctx.createGain(); env(g, t, 0.02, 0.22, 0.28);
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (pan) { pan.pan.value = dir * 0.6; chain(noise(0.3, t), f, g, pan, bus); } else chain(noise(0.3, t), f, g, bus);
}
export function gunEmpty() {                        // plasma magazine ran dry
  if (!ok('empty', 0.5)) return;
  const t = now();
  [220, 165].forEach((f, k) => { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; const g = ctx.createGain(); env(g, t + k * 0.09, 0.002, 0.08, 0.08); chain(o, g, bus); o.start(t + k * 0.09); o.stop(t + k * 0.09 + 0.1); });
}
export function lights(on) {                        // headlights click on / off
  if (!ctx) return;
  const t = now(), o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = on ? 1800 : 1200;
  const g = ctx.createGain(); env(g, t, 0.001, 0.05, 0.03); chain(o, g, bus); o.start(t); o.stop(t + 0.04);
}
export function pit(inPit) {                        // pit-stop repair beams: a warm pulsing hum while you're on the runway
  if (!ctx) return;
  if (!pitHum) {
    pitHum = { o: ctx.createOscillator(), o2: ctx.createOscillator(), g: ctx.createGain(), lfo: ctx.createOscillator(), lg: ctx.createGain() };
    pitHum.o.frequency.value = 330; pitHum.o2.frequency.value = 495; pitHum.o.type = pitHum.o2.type = 'sine';
    pitHum.lfo.frequency.value = 7; pitHum.lg.gain.value = 0.03; pitHum.g.gain.value = 0;
    pitHum.lfo.connect(pitHum.lg); pitHum.lg.connect(pitHum.g.gain);
    pitHum.o.connect(pitHum.g); pitHum.o2.connect(pitHum.g); pitHum.g.connect(bus);
    pitHum.o.start(); pitHum.o2.start(); pitHum.lfo.start();
  }
  pitHum.g.gain.setTargetAtTime(inPit ? 0.06 : 0, now(), 0.12);
}
export function openShell() {                     // the roof peels away: a rising whoosh of wind
  if (!ok('open', 2)) return;
  const t = now(), f = filt('bandpass', 300, 0.8); f.frequency.exponentialRampToValueAtTime(1800, t + 2.2);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
  chain(noise(3.1, t), f, g, bus);
  [392, 523, 659].forEach((fr, k) => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; const og = ctx.createGain(); env(og, t + 0.8 + k * 0.18, 0.2, 0.05, 1.6); chain(o, og, bus); o.start(t + 0.8 + k * 0.18); o.stop(t + 2.6 + k * 0.18); });
}
export function enemyLaser(gap = 30) {               // a rival fires: lower, buzzier pew, quieter the further away
  if (!ok('elaser', 0.08)) return;
  const t = now(), vol = Math.max(0.03, 0.13 * (1 - Math.abs(gap) / 100)), base = 620 * (0.95 + Math.random() * 0.1);
  const g = ctx.createGain(); env(g, t, 0.004, vol, 0.2); chain(g, filt('lowpass', 2600, 1.4), bus);
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 0.25, t + 0.18); o.connect(g); o.start(t); o.stop(t + 0.22);
}
export function zapped() {                           // a rival's bolt hits you: electric crackle + thump
  if (!ok('zapped', 0.12)) return;
  const t = now(), ng = ctx.createGain(); env(ng, t, 0.002, 0.3, 0.25);
  chain(noise(0.3, t), filt('bandpass', 2600, 3), ng, bus);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.2);
  const g = ctx.createGain(); env(g, t, 0.002, 0.18, 0.24); chain(o, g, bus); o.start(t); o.stop(t + 0.26);
}
function tone(f, t, dur, vol, type = 'square') {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f;
  env(g, t, 0.01, vol, dur); chain(o, filt('lowpass', 3200), g, bus); o.start(t); o.stop(t + dur + 0.05);
}
export function finalMinute() {                      // final minute: two-tone klaxon, three times
  if (!ok('finalMin', 5)) return; const t = now();
  for (let k = 0; k < 3; k++) { tone(660, t + k * 0.42, 0.18, 0.16); tone(495, t + k * 0.42 + 0.2, 0.18, 0.16); }
}
export function outOfTop3() {                        // you just dropped out of the top 3: falling warning
  if (!ok('out3', 1.5)) return; const t = now();
  [587, 466, 370].forEach((f, k) => tone(f, t + k * 0.13, 0.14, 0.15, 'sawtooth'));
}
export function intoTop3() {                         // back into the top 3: quick rising chirp
  if (!ok('in3', 1.5)) return; const t = now();
  [523, 659, 784].forEach((f, k) => tone(f, t + k * 0.09, 0.12, 0.13));
}
export function podium() {                           // finished in the top 3: fanfare
  if (!ok('podium', 3)) return; const t = now();
  [523, 659, 784, 1047].forEach((f, k) => tone(f, t + 0.35 + k * 0.14, k === 3 ? 0.7 : 0.16, 0.15, 'triangle'));
  [523, 659, 784].forEach(f => tone(f, t + 0.35 + 4 * 0.14, 0.8, 0.08, 'triangle'));
}
export function missed() {                           // finished outside the top 3: sad trombone-ish slide
  if (!ok('missed', 3)) return; const t = now() + 0.35;
  [392, 370, 349].forEach((f, k) => tone(f, t + k * 0.3, 0.26, 0.13, 'sawtooth'));
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t + 0.9); o.frequency.linearRampToValueAtTime(300, t + 1.7);
  env(g, t + 0.9, 0.02, 0.13, 0.8); chain(o, filt('lowpass', 1800), g, bus); o.start(t + 0.9); o.stop(t + 1.8);
}
export function holeWarn() {                       // hole in the cage dead ahead: urgent double beep
  if (!ok('holeWarn', 0.7)) return; const t = now();
  [0, 0.12].forEach(d => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 1180;
    env(g, t + d, 0.004, 0.11, 0.08); chain(o, filt('lowpass', 3000), g, bus); o.start(t + d); o.stop(t + d + 0.1); });
}
export function setVolume(v) { if (bus) bus.gain.value = 0.55 * v; }
export function silence() { engine({ playing: false }); pit(false); }
