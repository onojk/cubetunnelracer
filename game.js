// Cube Tunnel Racer -- every cube is a tile of Jonathan Kendall's art.
// Fly a cube ship through a winding tunnel of art cubes, built from (and timed to) a song.
import * as THREE from 'three';
import * as sfx from './sfx.js';

// ------------------------------------------------------------------ constants
const SP = 1.06, RAD = 5.2, NA = 31, NR = 120, BEHIND = 4 * SP, LEN = NR * SP;
const SHIP_R = RAD - 1.15, SHIP_HALF = 0.17;
const OBS_MAX = 1000, PK_MAX = 90, TRAIL_MAX = 90, DEBRIS_MAX = 220;
const PHYS_DT = 1 / 120, LEAD = 2.2;
const qs = new URLSearchParams(location.search);
const TEST = qs.has('test');            // headless test mode: no audio, synthetic beats, auto-steer
// replays: ?rec logs your inputs per physics tick (cheap, so the game keeps full speed); ?film=replays/x.json re-renders
// that exact race frame by frame on a virtual clock (film.mjs screenshots each frame) -- smooth 60 fps footage on any machine
const REC = qs.has('rec'), FILM = qs.get('film');
const TICKED = REC || !!FILM;
const SFX_ON = !TEST && !FILM;                // sound effects (sfx.js) -- silent in headless tests and when filming
const fx = (name, ...a) => { if (SFX_ON) try { sfx[name](...a); } catch (e) {} };
let simSeed = 1;                        // gameplay randomness (rivals, obstacle cubes) comes from this seeded stream only
function simRand() { simSeed = (simSeed + 0x6D2B79F5) | 0; let t = simSeed; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }

// ------------------------------------------------------------------ renderer + scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(qs.has('hq') ? Math.min(devicePixelRatio, 1.5) : (matchMedia('(pointer: coarse)').matches ? Math.min(devicePixelRatio, 1.75) : 1));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const FOG = new THREE.Color(0.02, 0.014, 0.04);
scene.background = FOG;
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 400);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ------------------------------------------------------------------ art atlas + instanced cubes
let ATLAS = { grid: 64, tiles: 3456 };
try { ATLAS = Object.assign(ATLAS, await (await fetch('atlas.json')).json()); } catch (e) {}
const tex = await new THREE.TextureLoader().loadAsync('atlas.jpg');
tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true;
tex.minFilter = THREE.LinearMipmapLinearFilter;

const geo = new THREE.BoxGeometry(1, 1, 1);
const faceId = new Float32Array(geo.attributes.position.count);
for (let i = 0; i < faceId.length; i++) faceId[i] = Math.floor(i / 4);
geo.setAttribute('faceId', new THREE.BufferAttribute(faceId, 1));

const N_WALL = NR * NA, I_OBS = N_WALL, I_PK = I_OBS + OBS_MAX, I_SHIP = I_PK + PK_MAX;
const SHIP_CELLS = [];
{ // the ship: a little delta of art cubes (x = right, y = forward, z = up)
  const c = 0.44;
  for (const y of [4, 3, 2, 1, 0, -1]) SHIP_CELLS.push([0, y * c, 0]);
  for (const x of [1, 2, 3]) for (const s of [-1, 1]) SHIP_CELLS.push([s * x * c, -c, 0]);
  for (const x of [1, 2]) for (const s of [-1, 1]) SHIP_CELLS.push([s * x * c, 0, 0]);
  for (const s of [-1, 1]) SHIP_CELLS.push([s * c, c, 0]);
  SHIP_CELLS.push([0, -c, c], [0, -2 * c, c], [0, c, c * 0.9]);
  for (const s of [-1, 1]) SHIP_CELLS.push([s * c, -2 * c, 0]);
}
const END_CELLS = [];
for (const layer of [0, 1]) for (const [ri, rr] of [0, 1.05, 2.1, 3.15, 4.2, 5.0].entries()) {
  const n = rr === 0 ? 1 : Math.round(2 * Math.PI * rr / 1.0);
  for (let k = 0; k < n; k++) END_CELLS.push({ layer, ri, rr, ang: k * 2 * Math.PI / n + layer * 0.3, k });
}
const SHIP_N = SHIP_CELLS.length, PIT_MAX = 150, BEAM_MAX = 60, FIN_MAX = END_CELLS.length;
// rival ships: a smaller delta of art cubes; the last two cells are brake lights, the first is the headlamp nose
const RC = 0.42, RIVAL_CELLS = [[0, 2 * RC, 0], [0, RC, 0], [0, 0, 0], [0, -RC, 0], [RC, 0, 0], [-RC, 0, 0], [RC, -RC, 0], [-RC, -RC, 0],
  [2 * RC, -RC, 0], [-2 * RC, -RC, 0], [0, -RC, RC], [RC, -1.7 * RC, 0], [-RC, -1.7 * RC, 0]];
const RIV_N = 12, RCN = RIVAL_CELLS.length, SHOT_MAX = 48, ESHOT_MAX = 32, BCN_SHOWN = 4, BCN_CELLS = 20, BEACON_MAX = BCN_SHOWN * BCN_CELLS;
const I_TRAIL = I_SHIP + SHIP_N, I_DEB = I_TRAIL + TRAIL_MAX, I_PIT = I_DEB + DEBRIS_MAX, I_BEAM = I_PIT + PIT_MAX, I_FIN = I_BEAM + BEAM_MAX, I_RIV = I_FIN + FIN_MAX, I_SHOT = I_RIV + RIV_N * RCN, I_ESHOT = I_SHOT + SHOT_MAX * 2, I_BCN = I_ESHOT + ESHOT_MAX * 2, I_SCN = I_BCN + BEACON_MAX, SCN_N = 900, N_ALL = I_SCN + SCN_N;
// ship cubes come off outermost first (wing tips, fins), the spine goes last
const NOSE_CELLS = [...SHIP_CELLS.keys()].filter(j => SHIP_CELLS[j][1] >= 2.9 * 0.44 && SHIP_CELLS[j][0] === 0);
const DETACH_ORDER = [...SHIP_CELLS.keys()].sort((i, j) => {
  const r = ([x, y, z]) => Math.abs(x) * 1.4 + Math.abs(y - 0.7) * 0.5 + Math.abs(z) * 1.2;
  return r(SHIP_CELLS[j]) - r(SHIP_CELLS[i]);
});

const aTile = new Float32Array(N_ALL), aGlow = new Float32Array(N_ALL), aTint = new Float32Array(N_ALL * 3), aWall = new Float32Array(N_ALL);
for (let i = 0; i < N_WALL; i++) aWall[i] = 1;
// neon streaks: 5 glowing rails of wall cubes spiralling down the tube (they follow the wall's twist), plus a softer halo
// on the cubes either side, so the tunnel always has light to see by -- in quiet intros and dark sections too
const NEON_K = [0, 6, 12, 18, 24], RAIL = new Uint8Array(31);
NEON_K.forEach(k => { RAIL[k] = 2; RAIL[(k + 1) % 31] = RAIL[(k + 1) % 31] || 1; RAIL[(k + 30) % 31] = RAIL[(k + 30) % 31] || 1; });
for (let i = 0; i < N_WALL; i++) if (RAIL[i % 31] === 2) aWall[i] = 0;
// sparse wall lamps (level 5): about 1 cube in 45 is a warm lamp, the cubes around it catch a little of its light
const isLamp = (ri, k) => { const x = Math.sin(ri * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) < 0.022; };
const NEON_COL = [[0.2, 1.6, 2.4], [2.2, 0.3, 2.0], [0.3, 2.2, 0.9], [2.4, 1.1, 0.2], [1.1, 0.5, 2.6], [0.2, 2.2, 2.2], [2.4, 0.3, 0.6], [0.4, 1.0, 2.6]];
const aMirror = new Float32Array(N_ALL);
for (let i = 0; i < N_ALL; i++) { aTile[i] = Math.floor(Math.random() * ATLAS.tiles / 6); aTint.set([1, 1, 1], i * 3); }
const setTint = (a, b, rgb) => { for (let i = a; i < b; i++) aTint.set(rgb, i * 3); };
setTint(I_OBS, I_PK, [1.25, 0.38, 0.16]);      // obstacles burn warm
setTint(I_PK, I_SHIP, [0.5, 1.0, 0.95]);      // pickups burn cyan
setTint(I_SHIP, I_TRAIL, [1.35, 1.3, 1.2]);
setTint(I_TRAIL, I_DEB, [1.0, 0.7, 0.35]);
setTint(I_PIT, I_BEAM, [0.35, 1.0, 0.55]);      // pit runway: green
setTint(I_BEAM, I_FIN, [0.5, 1.0, 1.0]);      // repair beams: cyan
setTint(I_FIN, I_RIV, [1.2, 1.2, 1.2]);        // finish line
for (let j = 0; j < ESHOT_MAX; j++) { setTint(I_ESHOT + 2 * j, I_ESHOT + 2 * j + 1, [0.25, 3.0, 0.35]); setTint(I_ESHOT + 2 * j + 1, I_ESHOT + 2 * j + 2, [1.6, 2.4, 1.5]); }   // enemy bolts: green
for (let j = 0; j < SHOT_MAX; j++) { setTint(I_SHOT + 2 * j, I_SHOT + 2 * j + 1, [3.2, 0.12, 0.08]); setTint(I_SHOT + 2 * j + 1, I_SHOT + 2 * j + 2, [2.3, 1.9, 1.7]); }   // blaster bolts: red sheath, white-hot core
setTint(I_BCN, N_ALL, [0.5, 0.8, 1.6]);         // beacons
const tileAttr = new THREE.InstancedBufferAttribute(aTile, 1); tileAttr.setUsage(THREE.DynamicDrawUsage);
geo.setAttribute('aTile', tileAttr);
const glowAttr = new THREE.InstancedBufferAttribute(aGlow, 1); glowAttr.setUsage(THREE.DynamicDrawUsage);
geo.setAttribute('aGlow', glowAttr);
const tintAttr = new THREE.InstancedBufferAttribute(aTint, 3); tintAttr.setUsage(THREE.DynamicDrawUsage);
geo.setAttribute('aTint', tintAttr);
geo.setAttribute('aWall', new THREE.InstancedBufferAttribute(aWall, 1));
const mirrorAttr = new THREE.InstancedBufferAttribute(aMirror, 1); mirrorAttr.setUsage(THREE.DynamicDrawUsage);
geo.setAttribute('aMirror', mirrorAttr);
let MIRRORS = (localStorage.getItem('ctr_mirrors') || (matchMedia('(pointer: coarse)').matches ? 'off' : 'on')) !== 'off' && !qs.has('nomirror');
// two reflection targets that take turns: draw into one while the mirrors read the other (no feedback loop)
const envRTs = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(160, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
const envRT = envRTs[0];
const cubeCam = new THREE.CubeCamera(0.08, 300, envRTs[1]); scene.add(cubeCam);
let envFlip = 1;
let WALL = +(localStorage.getItem('ctr_wall') || 0.5);

const mat = new THREE.ShaderMaterial({
  uniforms: { map: { value: tex }, uGrid: { value: ATLAS.grid }, uTiles: { value: ATLAS.tiles },
              uFog: { value: FOG }, uDensity: { value: 0.021 }, uFlash: { value: 0 }, uWall: { value: 0.5 }, uEnv: { value: envRT.texture },
              uDark: { value: 0 }, uLamp: { value: 0 }, uLampPos: { value: new THREE.Vector3() }, uLampDir: { value: new THREE.Vector3(0, 1, 0) },
              uRL: { value: [0, 0, 0, 0] }, uRLPos: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, uRLDir: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 1, 0)) } },
  vertexShader: /* glsl */`
    attribute float faceId; attribute float aTile; attribute float aGlow; attribute vec3 aTint; attribute float aWall; attribute float aMirror;
    uniform float uWall; varying float vDim; varying float vMirror; varying float vWallF;
    uniform float uGrid; uniform float uTiles;
    varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vGlow; varying vec3 vTint;
    void main() {
      float t = mod(aTile * 6.0 + faceId, uTiles);
      float col = mod(t, uGrid), row = floor(t / uGrid);
      float ins = 0.04;
      vUv = vec2((col + ins + uv.x * (1.0 - 2.0 * ins)) / uGrid,
                 1.0 - (row + 1.0) / uGrid + (ins + uv.y * (1.0 - 2.0 * ins)) / uGrid);
      mat4 m = modelMatrix * instanceMatrix;
      vec4 w = m * vec4(position, 1.0);
      vW = w.xyz; vN = normalize(mat3(m) * normal);
      vGlow = aGlow; vTint = aTint; vDim = mix(1.0, uWall, aWall); vMirror = aMirror; vWallF = aWall;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    uniform samplerCube uEnv; uniform sampler2D map; uniform vec3 uFog;
    uniform float uDark; uniform float uLamp; uniform vec3 uLampPos; uniform vec3 uLampDir;
    uniform float uRL[4]; uniform vec3 uRLPos[4]; uniform vec3 uRLDir[4]; uniform float uDensity; uniform float uFlash;
    varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vGlow; varying vec3 vTint; varying float vDim; varying float vMirror; varying float vWallF;
    void main() {
      vec3 tx = texture2D(map, vUv).rgb;
      vec3 v = cameraPosition - vW; float d = length(v); v /= d;
      float lit = 0.16 + 0.42 * abs(dot(normalize(vN), v));
      float dk = mix(1.0, 0.05, uDark), gk = mix(1.0, mix(1.0, 0.1, uDark), vWallF);
      vec3 c = tx * lit * dk + (tx * vTint * vGlow * 1.9 + vTint * vGlow * vGlow * 0.22) * gk;
      // headlamp: a white cone from the ship's nose
      vec3 Lv = vW - uLampPos; float ld = length(Lv); Lv /= max(ld, 1e-3);
      float cone = smoothstep(0.55, 0.9, dot(Lv, uLampDir));
      float lamp = uLamp * cone / (1.0 + ld * ld * 0.0009) * (0.35 + 0.65 * abs(dot(normalize(vN), Lv)));
      for (int k = 0; k < 4; k++) {          // rivals' headlamps light the dark too
        if (uRL[k] <= 0.0) continue;
        vec3 Lr = vW - uRLPos[k]; float lr = length(Lr); Lr /= max(lr, 1e-3);
        lamp += uRL[k] * smoothstep(0.80, 0.95, dot(Lr, uRLDir[k])) / (1.0 + lr * lr * 0.006) * (0.35 + 0.65 * abs(dot(normalize(vN), Lr)));
      }
      c += tx * lamp * 1.7 + vec3(lamp * 0.05);
      c *= vDim;
      if (vMirror > 0.5) {                     // mirror cube: reflect the live tunnel around it
        vec3 n = normalize(vN), r = reflect(-v, n);
        vec3 env = textureCube(uEnv, r).rgb;
        float fr = pow(1.0 - abs(dot(n, v)), 3.0);
        c = env * 0.5 + vec3(0.02, 0.025, 0.035) + fr * 0.16 + tx * 0.05;
      }
      float fog = 1.0 - exp(-d * uDensity);
      c = mix(c, uFog * dk, clamp(fog, 0.0, 1.0));
      c = mix(c, vec3(1.0, 0.16, 0.3), uFlash);
      gl_FragColor = vec4(c, 1.0);
    }`,
});
mat.uniforms.uWall.value = WALL;
const mesh = new THREE.InstancedMesh(geo, mat, N_ALL);
mesh.frustumCulled = false;
mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(mesh);
const M = mesh.instanceMatrix.array;

function putBolt(i, p, X, Y, Z, w, len) {   // a cube stretched along Y: thin and long, like a blaster bolt
  put(i, p, X, Y, Z, 1); const o = i * 16;
  for (const k of [0, 1, 2, 8, 9, 10]) M[o + k] *= w;
  for (const k of [4, 5, 6]) M[o + k] *= len;
}
function put(i, p, X, Y, Z, s) {        // basis columns X,Y,Z (unit), uniform scale s
  const o = i * 16;
  M[o] = X[0] * s; M[o + 1] = X[1] * s; M[o + 2] = X[2] * s; M[o + 3] = 0;
  M[o + 4] = Y[0] * s; M[o + 5] = Y[1] * s; M[o + 6] = Y[2] * s; M[o + 7] = 0;
  M[o + 8] = Z[0] * s; M[o + 9] = Z[1] * s; M[o + 10] = Z[2] * s; M[o + 11] = 0;
  M[o + 12] = p[0]; M[o + 13] = p[1]; M[o + 14] = p[2]; M[o + 15] = 1;
}
function hide(i) { const o = i * 16; M.fill(0, o, o + 16); M[o + 14] = -9999; M[o + 15] = 1; aGlow[i] = 0; }
for (let i = 0; i < N_ALL; i++) hide(i);

// ------------------------------------------------------------------ tiny vector helpers
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ the tube (same recipe as the Cube Tunnel film, stretched for speed)
let TK = { a: 7, b: 3, c: 5, d: 2, k: 1.7, p1: 0, p2: 1, p3: 2, p4: 0 };
function centre(s) {
  const k = TK.k;
  return [TK.a * Math.sin(s / (31 * k) + TK.p1) + TK.b * Math.sin(s / (13 * k) + TK.p2), s,
          TK.c * Math.sin(s / (23 * k) + TK.p3) + TK.d * Math.sin(s / (9 * k) + TK.p4)];
}
const UPW = [0, 0, 1];
function frame(s) {
  const T = norm(sub(centre(s + 0.05), centre(s - 0.05)));
  const N1 = norm(cross(T, UPW)), N2 = cross(N1, T);
  return { C: centre(s), T, N1, N2 };
}
const radial = (F, a) => add(mul(F.N1, Math.cos(a)), mul(F.N2, Math.sin(a)));
const tubePoint = (F, a, r) => add(F.C, mul(radial(F, a), r));

// ------------------------------------------------------------------ audio + beat map
let actx = null, analyser = null, songBuf = null, srcNode = null, t0 = 0, songDur = 0;
let onsets = [], strengths = [], intensity = null, intRate = 20;   // intensity sampled at 20 Hz
function analyse(buf) {
  const sr = buf.sampleRate, n = buf.length, hop = 1024;
  const ch = [buf.getChannelData(0), buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)];
  const nf = Math.floor(n / hop), E = new Float32Array(nf), L = new Float32Array(nf);
  let lp = 0; const al = 1 - Math.exp(-2 * Math.PI * 150 / sr);
  for (let f = 0; f < nf; f++) {
    let e = 0, el = 0;
    for (let i = f * hop, j = i + hop; i < j; i++) { const x = 0.5 * (ch[0][i] + ch[1][i]); e += x * x; lp += al * (x - lp); el += lp * lp; }
    E[f] = Math.log(1e-7 + e / hop); L[f] = Math.log(1e-7 + el / hop);
  }
  const flux = new Float32Array(nf);
  for (let f = 1; f < nf; f++) flux[f] = Math.max(0, E[f] - E[f - 1]) + 1.4 * Math.max(0, L[f] - L[f - 1]);
  const fps = sr / hop, W = Math.round(fps * 0.5);
  const pk = [], st = [];
  let last = -1e9;
  for (let f = W; f < nf - W; f++) {
    let m = 0, m2 = 0;
    for (let k = f - W; k <= f + W; k++) { m += flux[k]; m2 += flux[k] * flux[k]; }
    m /= 2 * W + 1; const sd = Math.sqrt(Math.max(0, m2 / (2 * W + 1) - m * m));
    if (flux[f] > m + 1.2 * sd && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1] && f - last > fps * 0.11) {
      pk.push(f / fps); st.push(flux[f] - m); last = f;
    }
  }
  // section intensity: smoothed loudness, normalised 0..1
  const ni = Math.floor(songDur * intRate), I = new Float32Array(ni);
  for (let i = 0; i < ni; i++) { const f = Math.min(nf - 1, Math.floor(i / intRate * fps)); I[i] = E[f]; }
  const sm = new Float32Array(ni), w = intRate * 2;
  for (let i = 0; i < ni; i++) { let a = 0, c = 0; for (let k = Math.max(0, i - w); k < Math.min(ni, i + w); k++) { a += I[k]; c++; } sm[i] = a / c; }
  const sorted = Array.from(sm).sort((a, b) => a - b), lo = sorted[Math.floor(ni * 0.05)], hi = sorted[Math.floor(ni * 0.97)];
  for (let i = 0; i < ni; i++) sm[i] = clamp((sm[i] - lo) / (hi - lo + 1e-6));
  const smax = Math.max(...st, 1e-6);
  return { onsets: pk, strengths: st.map(v => v / smax), intensity: sm };
}
const intensityAt = (t) => intensity ? intensity[clamp(Math.floor(t * intRate), 0, intensity.length - 1)] : 0.5;

function syntheticSong(dur = 90) {        // test mode: 128 BPM grid with a build
  songDur = dur; const pk = [], st = [], spb = 60 / 128;
  for (let t = 1; t < dur; t += spb / 2) { pk.push(t); st.push((Math.round(t / spb * 2) % 2 === 0) ? 1 : 0.5); }
  const I = new Float32Array(dur * intRate); for (let i = 0; i < I.length; i++) I[i] = 0.5 + 0.5 * Math.sin(i / intRate / 9);
  return { onsets: pk, strengths: st, intensity: I };
}

let filmBass = null;
function bassEnvelope(buf) {   // ~375-1900 Hz band energy per 1/60 s, roughly what the live analyser's bins 1-5 see
  const x = buf.getChannelData(0), sr = buf.sampleRate, hop = Math.round(sr / 60), out = new Float32Array(Math.ceil(x.length / hop));
  const ah = Math.exp(-2 * Math.PI * 375 / sr), al = 1 - Math.exp(-2 * Math.PI * 1900 / sr);
  let lp = 0, hpIn = 0, hp = 0, acc = 0;
  for (let i = 0; i < x.length; i++) { lp += al * (x[i] - lp); hp = ah * (hp + lp - hpIn); hpIn = lp; acc += hp * hp; if ((i + 1) % hop === 0) { out[(i + 1) / hop - 1] = Math.sqrt(acc / hop); acc = 0; } }
  return out;
}
let bassMax = 1e-3; const fbuf = new Uint8Array(64);
function liveBass() {
  if (FILM && filmBass) { const b = filmBass[Math.max(0, Math.min(filmBass.length - 1, Math.round((filmT - filmBassT0) * 60)))]; bassMax = Math.max(bassMax * 0.999, b); return clamp(b / bassMax); }
  if (!analyser) return TEST ? 0.5 + 0.5 * Math.sin(perfNow() * 8) : 0;
  analyser.getByteFrequencyData(fbuf);
  let b = 0; for (let i = 1; i < 6; i++) b += fbuf[i];
  bassMax = Math.max(bassMax * 0.999, b, 1e-3); return clamp(b / bassMax);
}
let vClock = null;
const perfNow = () => vClock != null ? vClock : performance.now() / 1000;
let testT0 = 0, pausedAt = 0;
let filmT = 0;
const songTime = () => FILM ? filmT : TEST ? perfNow() - testT0 : (actx ? actx.currentTime - t0 : 0);

// ------------------------------------------------------------------ event plan (obstacles + pickup trails) from the beat map
let plan = [], planIdx = 0;
function makePlan(seed) {
  let r = seed >>> 0; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  const ev = []; let last = 2.5 - 9, prevGap = -Math.PI / 2;
  const ezP = easeL();   // early levels: fewer barriers, wider gaps, gaps that don't jump as far, fewer spinning/multi-arc ones
  for (let k = 0; k < onsets.length; k++) {
    const t = onsets[k]; if (t < 3.2 || t > songDur - 2) continue;
    const prog = t / songDur, I = intensityAt(t), diff = clamp(0.3 * prog + 0.7 * I) * (1 - 0.35 * ezP);
    const gapT = lerp(1.7, 0.8, diff) * (1 + 0.55 * ezP);
    if (t - last < gapT || strengths[k] < 0.18) continue;
    const kind = diff > 0.75 && rnd() < 0.35 ? 'bars' : diff > 0.55 && rnd() < 0.3 ? 'twin' : rnd() < 0.25 ? 'half' : 'gap';
    const reach = Math.min(2.4 * (1 - 0.35 * ezP), (t - last) * 2.6);
    const g = wrap(prevGap + (rnd() * 2 - 1) * reach);
    const spin = diff > 0.6 && rnd() < 0.35 ? (rnd() < 0.5 ? -1 : 1) * lerp(0.35, 0.9, diff) : 0;
    let arcs;
    const gh = lerp(0.95, 0.6, diff) + 0.3 * ezP;    // half-width of the opening (radians)
    if (kind === 'gap') arcs = [[g + Math.PI, Math.PI - gh]];
    else if (kind === 'half') arcs = [[g + Math.PI, Math.PI / 2]];
    else if (kind === 'twin') arcs = [[g + Math.PI / 2, lerp(0.9, 1.15, diff)], [g - Math.PI / 2, lerp(0.9, 1.15, diff)]];
    else { const o = rnd() * 2; arcs = [0, 1, 2].map(j => [g + Math.PI / 3 + j * 2 * Math.PI / 3 + 0 * o, lerp(0.55, 0.72, diff)]); }
    // pickups: a little trail of cubes leading toward this obstacle's safe line
    const n = 5, ta = last + 0.25, tb = t - 0.3;
    if (tb - ta > 0.5) for (let j = 0; j < n; j++) {
      const u = (j + 1) / (n + 1); ev.push({ t: lerp(ta, tb, u), type: 'pk', a: wrap(prevGap + wrap(g - prevGap) * u) });
    }
    ev.push({ t, type: 'obs', arcs, spin, kind, safe: g });
    last = t; prevGap = g;
  }
  // beacon buoys: blue every ~16 s (+1 gun), one rare gold (+2); placed off the safe line next to an obstacle
  const obsEv = ev.filter(e => e.type === 'obs');
  // early campaign levels: signs every ~7 s instead of ~16, every third one gold, and parked right beside the safe line
  const ez = easeL(), gap = lerp(16, 7, ez), off = lerp(0.7, 0.32, ez), offR = lerp(0.5, 0.25, ez);
  let lastB = lerp(8, 4, ez); const goldT = songDur * (0.4 + rnd() * 0.3); let goldDone = false, nB = 0;
  for (const o of obsEv) {
    const isGold = (!goldDone && o.t > goldT) || (ez > 0.5 && nB % 3 === 2 && o.t - lastB >= gap);
    if (!isGold && o.t - lastB < gap) continue;
    lastB = o.t; if (isGold && o.t > goldT) goldDone = true; nB++;
    ev.push({ t: o.t + 0.35, type: 'beacon', gold: isGold, a: wrap(o.safe + (rnd() < 0.5 ? -1 : 1) * (off + rnd() * offR)) });
  }
  // pit stops: every ~35-55 s, in the calmest stretch available; clear obstacles and pickups out of them
  const PIT_DUR = 3.2; let lastPit = 0; const pitsT = [];
  for (let t = 26; t < songDur - 10; t += 0.5) {
    const gap = t - lastPit;
    if ((gap >= 35 && intensityAt(t) < 0.5) || gap >= 55) { pitsT.push(t); lastPit = t; }
  }
  for (const tp of pitsT) {
    const prev = ev.filter(e => e.type === 'obs' && e.t < tp - 0.8).pop();
    for (let i = ev.length - 1; i >= 0; i--) if (ev[i].t > tp - 0.9 && ev[i].t < tp + PIT_DUR + 0.6) ev.splice(i, 1);
    ev.push({ t: tp, type: 'pit', dur: PIT_DUR, a: prev ? prev.safe : -Math.PI / 2 });
  }
  ev.sort((a, b) => a.t - b.t);
  return ev;
}

// ------------------------------------------------------------------ game state
const st = {};
function resetState() {
  Object.assign(st, { s: 0, v: 20, a: -Math.PI / 2, w: 0, camA: -Math.PI / 2, energy: 100, score: 0, combo: 1, comboT: 0,
    lastPick: 0, inv: 0, pitchV: 0, hitAt: -9, turbo: 100, turboLock: false, heat: 0, burnPow: 1, phaser: 1, open: null, fellOut: false, finalSaid: false, lives: mode === 'campaign' ? [5, 3, 1, 0][diff] + adBonusTake() : 0, finishPos: 0, eshots: [], shots: [], plasma: 100, gunCd: 0, gunLock: false, lastShot: -9, pos: 1, bumpT: 0, lights: false, dark: 0, brokeAt: null, shake: 0, flash: 0, dashT: 0, dashDir: 0, dashCd: 0, boosting: false, over: false, dead: false,
    pickups: 0, hits: 0, fov: 72, inPit: false, burnPts: 0, deadAt: 0, finishT: null, lampLvl: 0, att: Array(SHIP_N).fill(true), reat: Array(SHIP_N).fill(null) });
  pits.length = 0; beams.length = 0; beacons.length = 0; resetRivals();
  obstacles.length = 0; pickups.length = 0; obsFree = [...Array(OBS_MAX).keys()];
  for (let i = I_OBS; i < N_ALL; i++) if (i < I_SHIP || i >= I_TRAIL) hide(i);
  trailHead = 0; debHead = 0; debris.length = 0; planIdx = 0;
}
const obstacles = [], pickups = [], debris = [], pits = [], beams = [], beacons = [], rivals = [];
let obsFree = [], trailHead = 0, debHead = 0;
const trail = Array.from({ length: TRAIL_MAX }, () => ({ p: [0, 0, -9999], t: -9 }));

function spawn(ev, now) {
  const s = st.s + st.v * (ev.t - now);
  if (s > FINISH - 6) return;
  if (st.open && s > st.open.s0 - 8 && s < st.open.s1 + 8) {
    if (ev.type === 'obs') return;
    if (ev.a != null) ev = Object.assign({}, ev, { a: wrap(st.open.floorA + clamp(wrap(ev.a - st.open.floorA), -1.1, 1.1)) });
  }
  if (ev.type === 'beacon') { beacons.push({ s, a: ev.a, gold: ev.gold, alive: true }); return; }
  if (ev.type === 'pit') { pits.push({ s0: s, s1: s + st.v * ev.dur * 1.05, a: ev.a }); return; }
  if (ev.type === 'pk') {
    const slot = pickups.length < PK_MAX ? pickups.length : -1; if (slot < 0) return;
    pickups.push({ s, a: ev.a, alive: true, slot: 0 });
    pickups.forEach((p, i) => p.slot = i);
    return;
  }
  const cubes = [];
  for (const [c, hw] of ev.arcs) for (const r of [RAD - 0.55, RAD - 1.6, RAD - 2.65]) {
    const n = Math.max(1, Math.ceil(2 * hw * r / (SP * 0.98)));
    for (let j = 0; j < n; j++) {
      if (!obsFree.length) break;
      const off = -hw + (j + 0.5) * (2 * hw / n);
      cubes.push({ i: obsFree.pop(), off, c, r, hwc: hw / n, alive: true, spin: [simRand() * 6 - 3, simRand() * 6 - 3], fly: simRand() });
    }
  }
  obstacles.push({ s, safe: ev.safe, arcs: ev.arcs.map(x => [...x]), spin: ev.spin, born: now, cubes, smashed: -1, passed: false });
}

// ------------------------------------------------------------------ input (keyboard + any gamepad, with a press-each-button setup)
// a binding is {b: buttonIndex} or {a: axisIndex, v: valueWhenPressed}; works for D-pads reported as hats or POV axes
const ACTIONS = ['start', 'up', 'down', 'left', 'right', 'boost', 'brake', 'dashL', 'dashR', 'lights', 'fire', 'prevSong', 'nextSong'];
const ACTION_NAMES = { start: 'START', up: 'D-pad UP', down: 'D-pad DOWN', left: 'D-pad LEFT', right: 'D-pad RIGHT',
  boost: 'BOOST (A)', brake: 'BRAKE (B)', dashL: 'TURBO PITCH LEFT (L1)', dashR: 'TURBO PITCH RIGHT (R1)', lights: 'HEADLIGHTS (Y)', fire: 'FIRE PHASERS (X)', prevSong: 'PREVIOUS SONG (L2)', nextSong: 'NEXT SONG (R2)' };
const BIND_STD = { start: { b: 9 }, up: { b: 12 }, down: { b: 13 }, left: { b: 14 }, right: { b: 15 }, boost: { b: 0 }, brake: { b: 1 }, dashL: { b: 4 }, dashR: { b: 5 }, lights: { b: 3 }, fire: { b: 2 }, prevSong: { b: 6 }, nextSong: { b: 7 } };
let BIND = null;
try { BIND = JSON.parse(localStorage.getItem('ctr_bind') || 'null'); } catch (e) {}
const keys = new Set(); const pressed = new Set();
addEventListener('keydown', e => { if (!keys.has(e.code)) pressed.add(e.code); keys.add(e.code); if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault(); resumeAudio(); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('pointerdown', resumeAudio);
function resumeAudio() { if (actx && actx.state === 'suspended' && state === 'play') actx.resume(); }
const getPad = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean)[0] : null) || null;
function held(gp, bd) {
  if (!gp || !bd) return false;
  if (bd.b != null) return !!(gp.buttons[bd.b] && gp.buttons[bd.b].pressed);
  if (bd.a != null) {
    const x = gp.axes[bd.a]; if (x == null) return false;
    // analog-style axes (D-pads that ramp like a stick): match the DIRECTION, not the exact value caught during setup
    const d = bd.dir || (Math.abs(bd.v) >= 0.3 && Math.abs(bd.v) <= 1.05 ? Math.sign(bd.v) : 0);
    if (d) return x * d > 0.5 && Math.abs(x) <= 1.05;
    return Math.abs(x - bd.v) < 0.25;                       // POV-hat style axes: discrete values
  }
  return false;
}
const prevAct = {}; let prevSY = 0;
let setup = null, songBtnAsked = false;               // {step, rest, wait}
// full setup asks for every action; a partial one (e.g. just the two song buttons) keeps the rest of your saved layout
function startSetup(list = ACTIONS, keep = false) { setup = { step: 0, rest: null, wait: true, list, bind: keep && BIND ? Object.assign({}, BIND) : {} }; state = 'setup'; $('menu').classList.remove('hidden'); renderSetup(); }
const sameBind = (x, y) => !!x && !!y && (x.b != null ? x.b === y.b : x.a === y.a && (x.dir || Math.sign(x.v)) === (y.dir || Math.sign(y.v)));
function renderSetup() {
  $('songs').innerHTML = `<div class="song sel" style="font-size:22px;text-align:center;padding:26px">Press <b>${ACTION_NAMES[setup.list[setup.step]]}</b> on your controller</div>` +
    setup.list.map((a, i) => `<div class="song" style="opacity:${i < setup.step ? 1 : .4}">${ACTION_NAMES[a]} ${setup.bind[a] ? '✓' : ''}</div>`).join('');
  $('msg').textContent = 'controller setup — Esc to cancel';
}
function stepSetup(gp) {
  if (pressed.has('Escape')) { setup = null; state = 'menu'; renderMenu(); pressed.clear(); return; }
  pressed.clear();
  if (!gp) { $('msg').textContent = 'plug in the controller and press any button'; return; }
  const anyDown = gp.buttons.some(b => b.pressed);
  if (!setup.rest) setup.rest = gp.axes.slice();
  const moved = gp.axes.findIndex((x, i) => Math.abs(x - setup.rest[i]) > 0.6);
  if (setup.wait) { if (!anyDown && moved < 0) setup.wait = false; return; }   // everything released first
  let bd = null;
  const bi = gp.buttons.findIndex(b => b.pressed);
  if (bi >= 0) bd = { b: bi }; else if (moved >= 0) { const v = gp.axes[moved], r = setup.rest[moved]; bd = { a: moved, v }; if (Math.abs(r) < 0.2) bd.dir = Math.sign(v - r); }
  if (!bd) return;
  const act = setup.list[setup.step];
  const clash = Object.keys(setup.bind).find(k => k !== act && sameBind(setup.bind[k], bd));
  if (clash) { setup.wait = true; $('msg').textContent = `that button is already ${ACTION_NAMES[clash]} — press a different one (Esc to cancel)`; return; }
  setup.bind[act] = bd; setup.step++; setup.wait = true;
  if (setup.step >= setup.list.length) {
    BIND = setup.bind; localStorage.setItem('ctr_bind', JSON.stringify(BIND)); setup = null; state = 'menu'; renderMenu();
    $('msg').textContent = 'controller saved — press START to race';
  } else renderSetup();
}
let selPrev = false;
function padSelect(gp) {   // SELECT / BACK / VIEW button (standard index 8), edge-triggered
  const down = !!(gp && gp.buttons[8] && gp.buttons[8].pressed), edge = down && !selPrev; selPrev = down; return edge;
}
// ------------------------------------------------------------------ TOUCH CONTROLS (phones / tablets)
// A gamepad drawn on the screen. Racing: drag anywhere on the left half to steer (how far you slide = how hard
// you turn), BOOST / FIRE / BRAKE on the right, ❚❚ = pause. Menus: a D-pad with A (go) and B (back), L / R and Y.
// Buttons feed the same actions a real pad does, so every screen works with no special cases.
const IS_TOUCH = qs.has('touch') || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
const T = { held: {}, edge: {}, steer: 0 };
let touchUI = null, touchMode = '';
function unlockAudio() {              // phones only start sound inside a tap: open the audio the moment you touch
  try {
    if (!actx) actx = new AudioContext({ sampleRate: 48000 });
    if (actx.state === 'suspended' && state !== 'paused') actx.resume();
    const b = actx.createBuffer(1, 1, 22050), n = actx.createBufferSource(); n.buffer = b; n.connect(actx.destination); n.start();
  } catch (e) {}
  if (window.speechSynthesis && !unlockAudio.v) { unlockAudio.v = 1; try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) {} }
  if (!document.fullscreenElement && document.documentElement.requestFullscreen && !qs.has('app'))
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
}
function buildTouch() {
  const st0 = document.createElement('style');
  st0.textContent = `
  .tc { position: fixed; z-index: 90; user-select: none; -webkit-user-select: none; touch-action: none; display: none; }
  .tc.on { display: block; }
  .tb { position: absolute; border-radius: 50%; display: flex; align-items: center; justify-content: center; font: bold 15px DejaVu Sans Mono, monospace;
        color: #fff; background: #ffffff14; border: 2px solid #ffffff55; box-shadow: 0 0 14px #0008, inset 0 0 12px #ffffff22; text-shadow: 0 0 6px #000; touch-action: none; }
  .tb.dn { background: #ffffff44; transform: scale(.93); }
  .tb.sq { border-radius: 12px; }
  #tSteer { position: fixed; left: 0; top: 0; width: 48vw; height: 100vh; z-index: 89; touch-action: none; display: none; }
  #tSteer.on { display: block; }
  #tKnob { position: absolute; width: 110px; height: 110px; margin: -55px 0 0 -55px; border-radius: 50%; border: 2px solid #3dffd288; background: #3dffd214; display: none; pointer-events: none; }
  #tDot { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: #3dffd277; box-shadow: 0 0 16px #3dffd2; }
  #tHint { position: absolute; left: 4vw; bottom: 3vh; font: 12px DejaVu Sans Mono, monospace; color: #fff; opacity: .45; pointer-events: none; }
  @media (max-height: 560px) {
    .tl, .tr { font-size: 11px; top: 8px; } .tl { left: 10px; } .tr { right: 10px; } .big { font-size: 22px; }
    #energy, #turbo { width: 34vw; } #plasma { width: 24vw; } #speedo { font-size: 11px; bottom: 40px; }
    #menu { zoom: .62; } #songs { max-height: 52vh; }
  }`;
  document.head.appendChild(st0);
  const race = document.createElement('div'); race.className = 'tc'; race.style.cssText = 'inset:0;pointer-events:none';
  const menu = document.createElement('div'); menu.className = 'tc'; menu.style.cssText = 'inset:0;pointer-events:none';
  const steer = document.createElement('div'); steer.id = 'tSteer'; steer.innerHTML = '<div id="tKnob"><div id="tDot"></div></div><div id="tHint">◀ drag to steer ▶</div>';
  document.body.append(steer, race, menu);
  const btn = (par, label, css, act, cls = '') => {
    const b = document.createElement('div'); b.className = 'tb ' + cls; b.innerHTML = label; b.style.cssText = css + ';pointer-events:auto';
    const down = (ev) => { ev.preventDefault(); unlockAudio(); b.setPointerCapture && b.setPointerCapture(ev.pointerId); b.classList.add('dn');
      for (const a of act.split(' ')) { T.held[a] = true; T.edge[a] = true; } if (navigator.vibrate) navigator.vibrate(8); };
    const up = (ev) => { ev.preventDefault(); b.classList.remove('dn'); for (const a of act.split(' ')) T.held[a] = false; };
    b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    par.appendChild(b); return b;
  };
  const R = 'min(17vh,96px)', r = 'min(13vh,74px)', s = 'min(10vh,54px)';
  // racing
  btn(race, 'BOOST', `right:3vw;bottom:5vh;width:${R};height:${R};border-color:#3dffd2;color:#3dffd2;font-size:16px`, 'boost');
  btn(race, 'FIRE', `right:calc(5vw + ${R});bottom:6vh;width:${r};height:${r};border-color:#ff6a5a;color:#ffb0a8`, 'fire');
  btn(race, 'BRAKE', `right:calc(4vw + ${R} * .3);bottom:calc(9vh + ${R});width:${r};height:${r};border-color:#ffd23d;color:#ffd23d;font-size:13px`, 'brake');
  btn(race, '◀◀', `right:calc(7vw + ${R} + ${r});bottom:calc(6vh + ${r});width:${s};height:${s};font-size:13px`, 'dashL');
  btn(race, '▶▶', `right:calc(5vw + ${R} * .2);bottom:calc(14vh + ${R} + ${r});width:${s};height:${s};font-size:13px`, 'dashR');
  btn(race, '💡', `right:calc(8vw + ${R} + ${r});bottom:calc(9vh + ${r} + ${s});width:${s};height:${s};font-size:20px`, 'lights');
  btn(race, '❚❚', `left:50%;top:1.5vh;margin-left:-26px;width:52px;height:40px;font-size:15px`, 'start', 'sq');
  // menus: D-pad + A / B (+ L / R / Y)
  const D = 'min(13vh,64px)';
  btn(menu, '▲', `left:calc(3vw + ${D});bottom:calc(4vh + ${D} * 2);width:${D};height:${D}`, 'up', 'sq');
  btn(menu, '▼', `left:calc(3vw + ${D});bottom:4vh;width:${D};height:${D}`, 'down', 'sq');
  btn(menu, '◀', `left:3vw;bottom:calc(4vh + ${D});width:${D};height:${D}`, 'left', 'sq');
  btn(menu, '▶', `left:calc(3vw + ${D} * 2);bottom:calc(4vh + ${D});width:${D};height:${D}`, 'right', 'sq');
  btn(menu, 'A', `right:3vw;bottom:calc(4vh + ${D} * .6);width:${R};height:${R};font-size:30px;border-color:#3dff6a;color:#3dff6a`, 'boost');
  btn(menu, 'B', `right:calc(5vw + ${R});bottom:3vh;width:${r};height:${r};font-size:24px;border-color:#ff4a4a;color:#ff8a8a`, 'brake');
  btn(menu, 'Y', `right:calc(5vw + ${R});bottom:calc(7vh + ${r});width:${s};height:${s};font-size:18px;border-color:#ffd23d;color:#ffd23d`, 'lights');
  btn(menu, 'L', `left:2vw;top:2vh;width:72px;height:40px`, 'dashL', 'sq');
  btn(menu, 'R', `right:2vw;top:2vh;width:72px;height:40px`, 'dashR', 'sq');
  // steering: slide on the left half; the knob appears under your thumb
  const knob = steer.querySelector('#tKnob'), dot = steer.querySelector('#tDot');
  let sid = null, sx = 0;
  steer.addEventListener('pointerdown', ev => { ev.preventDefault(); unlockAudio(); if (sid !== null) return; sid = ev.pointerId; sx = ev.clientX; steer.setPointerCapture(ev.pointerId);
    knob.style.display = 'block'; knob.style.left = ev.clientX + 'px'; knob.style.top = ev.clientY + 'px'; dot.style.transform = ''; T.steer = 0; });
  steer.addEventListener('pointermove', ev => { if (ev.pointerId !== sid) return; const dx = ev.clientX - sx, k = Math.max(36, innerWidth * 0.07);
    T.steer = Math.max(-1, Math.min(1, dx / k)); dot.style.transform = `translateX(${T.steer * 40}px)`; });
  const end = ev => { if (ev.pointerId !== sid) return; sid = null; T.steer = 0; knob.style.display = 'none'; };
  steer.addEventListener('pointerup', end); steer.addEventListener('pointercancel', end);
  touchUI = { race, menu, steer };
}
function updateTouch() {
  if (!IS_TOUCH) return;
  if (!touchUI) {
    buildTouch();
    const h = document.getElementById('help');      // touch-screen version of the keyboard / gamepad help
    if (h) h.innerHTML = 'D-pad: pick · <b>A</b>: go · <b>B</b>: back · <b>L / R</b>: album or difficulty · <b>Y</b>: random song<br>'
      + 'racing: drag on the left half to steer · BOOST · FIRE · BRAKE · ◀◀ ▶▶ dash · 💡 headlights · ❚❚ pause';
  }
  const m = state === 'play' && !optsOpen && !trophyOpen ? 'race' : state === 'loading' || state === 'setup' ? 'none' : 'menu';
  if (m === touchMode) return;
  touchMode = m; T.held = {}; T.steer = 0;
  touchUI.race.classList.toggle('on', m === 'race'); touchUI.steer.classList.toggle('on', m === 'race'); touchUI.menu.classList.toggle('on', m === 'menu');
}
if (IS_TOUCH) { addEventListener('pointerdown', unlockAudio, { passive: true }); addEventListener('contextmenu', e => e.preventDefault()); }
function readInput() {
  const gp = getPad();
  const B = BIND ? Object.assign({}, BIND_STD, BIND) : BIND_STD;
  if (BIND) for (const k of ['prevSong', 'nextSong']) if (!BIND[k] || ACTIONS.some(a => a !== k && sameBind(B[a], BIND[k]))) B[k] = null;
  const h = {}, e = {};
  for (const a of ACTIONS) { h[a] = held(gp, B[a]); e[a] = h[a] && !prevAct[a]; prevAct[a] = h[a]; }
  if (IS_TOUCH) { for (const a in T.held) if (T.held[a]) h[a] = true; for (const a in T.edge) if (T.edge[a]) e[a] = true; T.edge = {}; }
  const ax = gp ? (gp.axes[0] || 0) : 0;
  const ay = gp ? (gp.axes[1] || 0) : 0;
  const stickYOk = !BIND || !Object.values(BIND).some(bd => bd.a === 1);
  const sy = stickYOk ? (ay < -0.55 ? -1 : ay > 0.55 ? 1 : 0) : 0, syEdge = sy !== prevSY ? sy : 0; prevSY = sy;
  const stickOk = !BIND || !Object.values(BIND).some(bd => bd.a === 0);   // don't double-count if the D-pad is axis 0
  const steer = clamp((keys.has('ArrowRight') || keys.has('KeyD') || h.right ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') || h.left ? 1 : 0)
    + (stickOk && Math.abs(ax) > 0.3 ? ax : 0) + (IS_TOUCH ? T.steer : 0), -1, 1);
  const inp = {
    steer,
    boost: keys.has('Space') || keys.has('KeyW') || h.boost,
    brake: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyS') || h.brake,
    dashL: pressed.has('KeyQ') || e.dashL, dashR: pressed.has('KeyE') || e.dashR,
    pause: pressed.has('Escape') || pressed.has('KeyP') || e.start,
    up: pressed.has('ArrowUp') || e.up || syEdge === -1, down: pressed.has('ArrowDown') || e.down || syEdge === 1,
    left: pressed.has('ArrowLeft') || e.left, right: pressed.has('ArrowRight') || e.right,
    ok: pressed.has('Enter') || pressed.has('Space') || e.start || e.boost,
    rnd: pressed.has('KeyR'), setup: pressed.has('KeyC'), inst: pressed.has('KeyI'), lights: pressed.has('KeyL') || e.lights, fire: pressed.has('KeyF') || pressed.has('KeyJ') || e.fire, fireHeld: keys.has('KeyF') || keys.has('KeyJ') || !!h.fire,
    dimDown: pressed.has('Minus'), dimUp: pressed.has('Equal'), mirrors: pressed.has('KeyM'),
    opts: pressed.has('KeyO') || padSelect(gp), back: pressed.has('Backspace') || pressed.has('Escape') || e.brake,
    padName: gp ? gp.id : '', padStd: gp ? gp.mapping === 'standard' : true,
    upHeld: keys.has('ArrowUp') || !!h.up || sy === -1, downHeld: keys.has('ArrowDown') || !!h.down || sy === 1,
    prevSong: pressed.has('BracketLeft') || e.prevSong, nextSong: pressed.has('BracketRight') || e.nextSong,
    lb: pressed.has('PageUp') || e.dashL, rb: pressed.has('PageDown') || e.dashR, padY: e.lights, padX: e.fire,
  };
  pressed.clear();
  return inp;
}
function adjustWall(inp) {
  if (inp.mirrors) { MIRRORS = !MIRRORS; localStorage.setItem('ctr_mirrors', MIRRORS ? 'on' : 'off'); $('msg').textContent = 'mirror blocks ' + (MIRRORS ? 'on' : 'off'); }
  if (!inp.dimDown && !inp.dimUp) return;
  WALL = clamp(Math.round((WALL + (inp.dimUp ? 0.1 : -0.1)) * 10) / 10, 0.1, 1.2);
  mat.uniforms.uWall.value = WALL; localStorage.setItem('ctr_wall', WALL);
  $('msg').textContent = `wall brightness ${Math.round(WALL * 100)}%`;
}

// ------------------------------------------------------------------ obstacle blocking (cube-accurate) + scoring popups
function obsBlocks(o, a, tl) {     // does any surviving cube in the ship's band cover angle a?
  for (const c of o.cubes) {
    if (!c.alive || c.r < SHIP_R - 0.9 || c.r > SHIP_R + 0.9) continue;
    if (Math.abs(wrap(a - (c.c + o.spin * tl + c.off))) < c.hwc + SHIP_HALF) return true;
  }
  return false;
}
const popEls = [...Array(14)].map(() => { const d = document.createElement('div');
  d.style.cssText = 'position:fixed;pointer-events:none;font:bold 17px DejaVu Sans Mono,monospace;color:#ffe08a;text-shadow:0 0 8px #000;opacity:0;white-space:nowrap';
  document.body.appendChild(d); return d; });
const pops = []; let popHead = 0;
function addPts(n, label, at) {
  st.score += n;
  const el = popEls[popHead]; popHead = (popHead + 1) % popEls.length;
  pops.push({ el, t0: perfNow(), at: at || null, txt: `+${Math.round(n)} ${label}` });
  if (pops.length > popEls.length) pops.shift();
}
function drawPops() {
  const now = perfNow();
  for (const p of pops) {
    const u = (now - p.t0) / 0.9;
    if (u >= 1) { p.el.style.opacity = 0; continue; }
    let x = innerWidth / 2, y = innerHeight * 0.62;
    if (p.at) { const v = new THREE.Vector3(...p.at).project(camera); if (v.z < 1) { x = (v.x + 1) / 2 * innerWidth; y = (1 - v.y) / 2 * innerHeight; } }
    p.el.textContent = p.txt; p.el.style.opacity = 1 - u; p.el.style.left = (x - 40) + 'px'; p.el.style.top = (y - 40 * u) + 'px';
  }
}

// ------------------------------------------------------------------ rivals: 3 contenders, 9 stragglers (some of them deliberate blockers)
const CONTENDER_GLOW = [[1.4, 0.4, 1.2], [0.4, 1.3, 1.4], [1.5, 1.1, 0.3]];
function resetRivals() {
  rivals.length = 0;
  if (mode === 'trial') {             // time trial is a solo run: rival slot 0 is used to draw your ghost
    for (let k = 0; k < RCN; k++) aTile[I_RIV + k] = Math.floor(simRand() * ATLAS.tiles / 6);
    tileAttr.needsUpdate = true; return;
  }
  for (let i = 0; i < RIV_N; i++) {
    const contender = i < 3, kind = contender ? 'contender' : (i % 3 === 0 ? 'blocker' : 'straggler');
    rivals.push({ i, kind, s: contender ? 40 + i * 9 : 6 + simRand() * 70, a: -Math.PI / 2 + (simRand() - 0.5) * 2.4, w: 0, v: 22,
      skill: contender ? 0.88 + 0.04 * i : 0.35 + simRand() * 0.3, pace: contender ? 1.17 + 0.04 * i : 0.72 + simRand() * 0.16,
      att: Array(RCN).fill(true), braking: 0, wob: simRand() * 6, hitT: -9, lastS: 0 });
    for (let k = 0; k < RCN; k++) aTile[I_RIV + i * RCN + k] = Math.floor(simRand() * ATLAS.tiles / 6);
  }
  tileAttr.needsUpdate = true;
}
// ---- rivals shoot back: green bolts. A rival ahead of you fires backwards (you fly into the bolt), one behind fires
// forwards (it catches you). Contenders fire often, stragglers now and then; more often on later campaign levels.
// Aim is a little off on purpose, and you can see every bolt coming. A hit costs energy and one gun level.
function rivalGun(r, now, dt) {
  if (r.wrecked) return;
  r.gunCd = (r.gunCd == null ? 1 + simRand() * 2 : r.gunCd) - dt;
  if (r.gunCd > 0 || st.dead || st.brokeAt != null || state !== 'play' || st.s < 260 + 500 * easeL()) return;   // no shooting off the start line
  const gap = r.s - st.s, da = Math.abs(wrap(r.a - st.a));
  if (gap < -55 || gap > 85 || Math.abs(gap) < 4 || da > 0.7) { r.gunCd = 0.25; return; }
  const rate = (r.kind === 'contender' ? 0.7 : 0.22 * (1 - easeL())) * (1 + 0.2 * levelD()) * (1 - 0.6 * easeL());   // early on only the 3 front-runners shoot
  r.gunCd = (1.5 + simRand() * 1.6) / rate;
  if (st.eshots.length >= ESHOT_MAX) return;
  st.eshots.push({ s: r.s + (gap > 0 ? -1.6 : 1.6), a: wrap(st.a + (simRand() - 0.5) * 0.3), v: gap > 0 ? r.v - 75 : r.v + 95, t0: now, from: r.i });
  if (Math.abs(gap) < 90) fx('enemyLaser', gap);
}
function stepEnemyShots(now, dt) {
  for (const sh of st.eshots) {
    const rel0 = sh.s - st.s; sh.s += sh.v * dt; const rel1 = sh.s - st.s;
    if (now - sh.t0 > 3 || Math.abs(rel1) > 220) { sh.dead = true; continue; }
    if ((rel0 > 0) !== (rel1 > 0) || Math.abs(rel1) < 0.8) {        // crossed your position this tick
      if (Math.abs(wrap(sh.a - st.a)) < 0.14 && st.inv === 0 && !st.dead) {
        sh.dead = true; st.energy -= 8 * (1 - 0.5 * easeL()); st.hitAt = now; st.shake = Math.max(st.shake, 0.4); st.hits++; st.zaps = (st.zaps || 0) + 1;
        if (st.phaser > 1 && easeL() < 0.5) st.phaser--;   // early levels: a zap doesn't cost you your guns
        burst(tubePoint(frame(st.s), st.a, SHIP_R), 6, 6); fx('zapped');
      }
    }
  }
  st.eshots = st.eshots.filter(sh => !sh.dead);
}
function rivalStep(r, now, dt, vBase) {
  if (r.wrecked) {
    r.v *= Math.max(0, 1 - dt * 2.5); r.s += r.v * dt;
    if (now - r.wrecked > 2.2) { r.wrecked = 0; r.att.fill(true); r.hitT = now; r.v = 18; }
    return;
  }
  const s0 = r.s;
  // aim: the safe line of the next obstacle (sloppier and later for stragglers)
  const o = obstacles.filter(o => o.s > r.s && o.s - r.s < 30 + 50 * r.skill).sort((a, b) => a.s - b.s)[0];
  let tgt = r.a + Math.sin(now * 0.7 + r.wob) * 0.4 * (1 - r.skill);
  if (o) tgt = o.safe + o.spin * (now - o.born + (o.s - r.s) / Math.max(10, r.v)) + (1 - r.skill) * Math.sin(r.wob + now) * 0.9;
  // blockers drift into the player's line when the player is close behind them
  if (r.kind === 'blocker' && st.s < r.s && r.s - st.s < 28 && !o) tgt = st.a + Math.sin(now * 2 + r.wob) * 0.15;
  const om = 2.6 * (0.6 + 0.5 * r.skill);
  r.w += (clamp(wrap(tgt - r.a) * 3, -1, 1) * om - r.w) * Math.min(1, dt * 8);
  r.a = wrap(r.a + r.w * dt);
  if (st.open && r.s >= st.open.s0 - 2 && r.s <= st.open.s1 + 2) { const rl = wrap(r.a - st.open.floorA); if (Math.abs(rl) > HP_HW - 0.1) { r.a = wrap(st.open.floorA + Math.sign(rl) * (HP_HW - 0.1)); r.w = 0; } }
  // speed: contenders are rubber-banded to keep the race close; stragglers just plod
  let tv = vBase * r.pace * (0.6 + 0.4 * r.att.filter(Boolean).length / RCN);
  if (r.kind === 'contender') {
    // contenders hunt you: each one tries to sit just behind you (4 / 14 / 26 m), matching your real speed (afterburner
    // included) plus a catch-up push that grows with the distance. Slack off and their own pace (faster than your cruise)
    // carries them past; only steady burning, clean lines and phaser hits keep them behind you.
    const gap = r.s - st.s, want = st.s - [4, 14, 26][r.i] - [12, 16, 20][r.i] * easeL();   // early levels: they hang a little further back
    const err = want - r.s;                                  // > 0: they're behind where they want to be
    if (err > 0) tv = Math.max(tv, st.v * (0.98 + 0.012 * levelD() - 0.07 * easeL()) + Math.min(err, 60) * (0.55 - 0.2 * easeL()));
    else if (gap > 140) tv *= 0.9;                           // don't vanish over the horizon either
    if (Math.sin(now * 0.31 + r.wob) > 0.92) tv *= 1.25;     // occasional burns
    tv = Math.min(tv, vBase * 2.4);
  }
  const braking = o && o.s - r.s < 14 && obsBlocks(o, r.a, now - o.born) ? 1 : 0;
  if (braking) tv *= 0.7;
  r.braking = braking || tv < r.v - 2 ? 1 : Math.max(0, r.braking - dt * 3);
  tv *= (1 + 0.03 * levelD()) * (1 - (r.kind === 'contender' ? 0.09 : 0.04) * easeL());
  r.v += (tv - r.v) * Math.min(1, dt * (r.kind === 'contender' ? 2.6 : 1.6));
  rivalGun(r, now, dt);
  r.s += r.v * dt;
  if (r.s > FINISH + 40) r.s = FINISH + 40;
  // rivals hit obstacles too (stragglers more often)
  for (const ob of obstacles) if (s0 < ob.s && r.s >= ob.s && obsBlocks(ob, r.a, now - ob.born)) { rivalHurt(r, 2, now); r.v *= 0.6; }
}
function rivalHurt(r, n, now) {
  r.hitT = now;
  const F = frame(r.s), R = radial(F, r.a), X = cross(F.T, R);
  for (let k = RCN - 1; k >= 0 && n > 0; k--) {
    const kk = [9, 8, 7, 6, 10, 5, 4, 3][RCN - 1 - k] ?? k;
    if (kk >= RCN || !r.att[kk] || kk === 0) continue;
    r.att[kk] = false; n--;
    const [lx, ly, lz] = RIVAL_CELLS[kk];
    shed(add(add(add(F.C, mul(R, SHIP_R)), mul(X, lx)), add(mul(F.T, ly), mul(R, -lz))), aTile[I_RIV + r.i * RCN + kk],
         add(mul(norm(add(X, mul(R, -1))), 4 + Math.random() * 4), mul(F.T, -4)), 0.38);
  }
  // shot to pieces: the rival blows apart, sits dead for a moment, then is rebuilt where it stopped -- like you are
  if (!r.wrecked && r.att.filter(Boolean).length < 5) {
    r.wrecked = now; r.v *= 0.3;
    const P = add(F.C, mul(R, SHIP_R));
    for (let k = 0; k < RCN; k++) if (r.att[k]) {
      const [lx, ly, lz] = RIVAL_CELLS[k];
      shed(add(add(add(P, mul(X, lx)), mul(F.T, ly)), mul(R, -lz)), aTile[I_RIV + r.i * RCN + k],
           add(mul(norm(add(add(mul(X, Math.random() * 2 - 1), mul(R, -1 - Math.random())), mul(F.T, Math.random() - 0.5))), 7 + Math.random() * 9), mul(F.T, 6)), 0.4);
      r.att[k] = false;
    }
    burst(P, 26, 14); fx('explode');
    return true;
  }
  return false;
}
function drawRivals(now, dark) {
  const lamps = [];
  for (const r of rivals) {
    const base = I_RIV + r.i * RCN, ahead = r.s - st.s;
    if (ahead < -25 || ahead > 135 || r.s > FINISH + 1) { for (let k = 0; k < RCN; k++) hide(base + k); continue; }
    const F = frame(r.s), R = radial(F, r.a), bank = clamp(-r.w * 0.12, -0.6, 0.6);
    const X0 = cross(F.T, R), Z0 = mul(R, -1);
    const X = add(mul(X0, Math.cos(bank)), mul(Z0, Math.sin(bank))), Z = add(mul(X0, -Math.sin(bank)), mul(Z0, Math.cos(bank)));
    const P = add(F.C, mul(R, SHIP_R));
    const glow = r.kind === 'contender' ? CONTENDER_GLOW[r.i] : [0.9, 0.9, 0.95];
    const flick = now - r.hitT < 0.4 && Math.floor(now * 20) % 2;
    RIVAL_CELLS.forEach(([lx, ly, lz], k) => {
      const idx = base + k;
      if (!r.att[k]) { hide(idx); return; }
      put(idx, add(add(add(P, mul(X, lx)), mul(F.T, ly)), mul(Z, lz)), X, F.T, Z, 0.4);
      if (k >= RCN - 2) { aTint.set([1.7, 0.12, 0.1], idx * 3); aGlow[idx] = 0.35 + 1.4 * r.braking; }          // brake lights
      else if (k === 0 && dark > 0.05) { aTint.set([1.5, 1.5, 1.4], idx * 3); aGlow[idx] = 2.0; }               // headlamp
      else { aTint.set(glow, idx * 3); aGlow[idx] = flick ? 0.1 : (r.kind === 'contender' ? 0.75 : 0.35); }
    });
    if (dark > 0.05 && ahead > 0) lamps.push({ d: ahead, pos: add(P, mul(F.T, 1.2)), dir: norm(sub(tubePoint(frame(r.s + 14), r.a, RAD - 1.9), P)) });
  }
  lamps.sort((a, b) => a.d - b.d);
  for (let k = 0; k < 4; k++) {
    const L = lamps[k];
    mat.uniforms.uRL.value[k] = L ? 1.6 * dark : 0;
    if (L) { mat.uniforms.uRLPos.value[k].set(...L.pos); mat.uniforms.uRLDir.value[k].set(...L.dir); }
  }
}

// ------------------------------------------------------------------ phasers: one shot per gun in the air (single / double / triple)
const GUN_COL = { 1: [3.2, 0.12, 0.08], 2: [0.35, 0.9, 2.8], 3: [2.3, 0.35, 2.7], 4: [2.6, 1.7, 0.2] };   // red, blue, violet, gold
const GUNS = { 1: [0], 2: [-0.3, 0.3], 3: [0, -0.3, 0.3], 4: [-0.44, -0.15, 0.15, 0.44] };   // 1 to 4 wide
// blasters: hold fire for rapid bolts (12 volleys a second). Every volley drains the plasma magazine; it refills fast once
// you ease off the trigger, but run it dry and the guns lock until it's back to 35%.
const FIRE_RATE = 12, PLASMA_COST = 1.4, PLASMA_REFILL = 30, PLASMA_DELAY = 0.3;
function firePhasers(now) {
  const guns = GUNS[st.phaser];
  guns.forEach((da, g) => { if (st.shots.length < SHOT_MAX) st.shots.push({ g, s: st.s + 1.6, a: wrap(st.a + da), t0: now, lvl: st.phaser }); });
}
function stepGuns(inp, now, dt) {
  st.gunCd -= dt;
  if (now - st.lastShot > PLASMA_DELAY) st.plasma = Math.min(100, st.plasma + PLASMA_REFILL * dt);
  if (st.gunLock && st.plasma >= 35) st.gunLock = false;
  if ((inp.fire || inp.fireHeld) && !st.dead && !st.gunLock && st.gunCd <= 0) {
    firePhasers(now); st.gunCd = 1 / FIRE_RATE; st.lastShot = now; fx('laser', st.phaser, GUNS[st.phaser].length);
    st.plasma -= PLASMA_COST * (1 + 0.25 * (GUNS[st.phaser].length - 1));
    if (st.plasma <= 0) { st.plasma = 0; st.gunLock = true; fx('gunEmpty'); }
  }
}
function stepShots(now, dt) {
  for (const sh of st.shots) {
    const s0 = sh.s; sh.s += (st.v + 170) * dt;
    if (sh.s - st.s > 180 || sh.s > FINISH) { sh.dead = true; continue; }
    // obstacle cubes: knock out the cube under the shot in every layer it crosses
    for (const o of obstacles) {
      if (!(s0 < o.s + 0.6 && sh.s >= o.s - 0.6) || o.smashed >= 0) continue;
      const tl = now - o.born; let n = 0;
      for (const c of o.cubes) {
        if (!c.alive) continue;
        if (Math.abs(wrap(sh.a - (c.c + o.spin * tl + c.off))) < c.hwc + 0.05) {
          c.alive = false; c.blownAt = now; n++;
          const F = frame(o.s), Rr = radial(F, c.c + o.spin * tl + c.off);
          shed(add(F.C, mul(Rr, c.r)), aTile[c.i], add(mul(F.T, 10 + Math.random() * 10), mul(Rr, 3 - Math.random() * 6)), 0.5);
          hide(c.i);
        }
      }
      if (n) { sh.dead = true; fx('blast', n); addPts(25 * n, 'BLAST', tubePoint(frame(o.s), sh.a, SHIP_R)); break; }
    }
    if (sh.dead) continue;
    for (const r of rivals) {
      if (!(s0 < r.s + 0.8 && sh.s >= r.s - 0.8)) continue;
      if (!r.wrecked && Math.abs(wrap(sh.a - r.a)) < 0.24) { sh.dead = true; const boom = rivalHurt(r, 3, now); r.v *= 0.8; fx('hitRival');
        if (boom) { addPts(1500, 'WRECKED!', tubePoint(frame(r.s), r.a, SHIP_R)); st.shake = Math.max(st.shake, 0.3); $('combo').textContent = 'RIVAL WRECKED!'; $('combo').style.opacity = 1; comboTimer = 1.2; }
        else addPts(250, 'HIT', tubePoint(frame(r.s), r.a, SHIP_R)); break; }
    }
  }
  st.shots = st.shots.filter(sh => !sh.dead);
}

// ------------------------------------------------------------------ physics step
function step(inp, now, dt) {
  const prog = Math.max(progFloor, clamp((now - segT0) / songDur)), I = intensityAt(now - segT0);
  const vBase = 32 + 20 * prog + 14 * I;
  if (inp.lights && !inp._lightsUsed) { st.lights = !st.lights; inp._lightsUsed = true; fx('lights', st.lights); st.lightsMsgT = now; }
  if (st.turbo <= 0) st.turboLock = true;
  if (st.turboLock && st.turbo >= 60) st.turboLock = false;
  const wasBoosting = st.boosting;
  st.boosting = inp.boost && !st.turboLock && st.turbo > 0 && !st.dead;
  // patience pays: the meter overcharges past 100% (slowly) up to 200%; a burn lit from an overcharge is stronger and lasts longer
  if (st.boosting && !wasBoosting) st.burnPow = 1 + clamp((st.turbo - 100) / 100);
  st.turbo = clamp(st.turbo + (st.boosting ? -33 : st.turbo < 100 ? 12 : 5) * dt, 0, 200);
  st.heat = st.boosting ? Math.min(1, st.heat + dt * 6) : Math.max(0, st.heat - dt * 2.2);   // afterburn glow quiets over ~0.5 s
  let target = vBase * (st.boosting ? 1.6 + 0.5 * (st.burnPow - 1) : 1) * (inp.brake ? 0.55 : 1);
  if (st.dead) target = 0;
  st.v += (target - st.v) * Math.min(1, dt * (st.boosting ? 2.4 : 1.7));
  st.inPit = !st.dead && pits.some(p => st.s >= p.s0 && st.s <= p.s1 && Math.abs(wrap(st.a - p.a)) < 0.6);
  st.energy = clamp(st.energy + 1.2 * dt + (st.inPit ? 42 * dt : 0), 0, 100);
  // steering: right on the stick moves the ship right on screen (increasing angle -- verified in the headless test)
  const om = 3.7 * (0.9 + 0.25 * clamp((st.v - 30) / 40));
  st.w += (inp.steer * om - st.w) * Math.min(1, dt * 30);
  // turbo pitch (L1/R1): a hard sideways kick with momentum -- it keeps carrying you, and taps stack
  st.dashCd = Math.max(0, st.dashCd - dt);
  if ((inp.dashL || inp.dashR) && st.dashCd === 0 && !st.dead) {
    st.pitchV += (inp.dashR ? 1 : -1) * 7.5; st.dashCd = 0.18; st.dashT = 0.15; st.dashDir = inp.dashR ? 1 : -1; st.energy -= 1.5; fx('dash', st.dashDir);
  }
  st.pitchV *= Math.exp(-dt * 3.2);
  let dA = st.w * dt + st.pitchV * dt;
  st.dashT = Math.max(0, st.dashT - dt);
  if (!st.dead) st.a = wrap(st.a + dA);
  const s0 = st.s; st.s += st.v * dt;
  // open half-pipe: decided ~2.5 s ahead so you see the roof peel away in front of you; its floor is wherever "down" is now
  if (!st.open) { const z = openZones.find(z => now >= z[0] - 2.5 && now < z[0]); if (z) { const sA = st.s + st.v * (z[0] - now); st.open = { floorA: wrap(st.camA), s0: sA, s1: sA + st.v * (z[1] - z[0]) * 1.1, z }; fx('openShell'); } }
  else if (st.s > st.open.s1 + 60) st.open = null;
  if (st.open && !st.dead && holeAt(st.s, st.a, true)) {   // drove onto a hole in the cage: you fall out of the track
    st.energy = 0; st.fellOut = true; $('combo').textContent = 'FELL THROUGH THE CAGE!'; $('combo').style.opacity = 1; comboTimer = 2;
  }
  // the camera "makes" the ship's spot the floor after a lag: it holds while you steer or pitch (so you see the climb up
  // the wall), then rolls the world round ~0.5 s after you let go; the further up the wall, the faster it catches up
  const camErr = wrap(st.a - st.camA), steering = Math.abs(inp.steer) > 0.1 || Math.abs(st.pitchV) > 1.5;
  const camK = (steering ? 0.9 : 2.6) + 4.5 * clamp((Math.abs(camErr) - 0.6) / 1.4);
  st.camA += camErr * Math.min(1, dt * camK);
  st.inv = Math.max(0, st.inv - dt); st.shake *= Math.exp(-dt * 7); st.flash *= Math.exp(-dt * 6);
  st.comboT += dt; if (st.comboT > 4 && st.combo > 1) { st.combo = 1; }
  st.score += st.v * dt * 0.25;
  stepGuns(inp, now, dt);
  stepShots(now, dt);
  stepEnemyShots(now, dt);
  for (const r of rivals) rivalStep(r, now, dt, vBase);
  st.bumpT = Math.max(0, st.bumpT - dt);
  for (const r of rivals) {                                  // bumping a rival costs both of you cubes
    if (Math.abs(r.s - st.s) > 1.7 || st.dead || r.wrecked) continue;
    const da = wrap(st.a - r.a);
    if (Math.abs(da) < 0.36 && st.bumpT === 0) {
      st.bumpT = 0.5; st.energy -= 9 * (1 - 0.45 * easeL()); st.hitAt = now; st.shake = 0.35; rivalHurt(r, 1, now); fx('bump');
      st.a = wrap(st.a + Math.sign(da || 1) * 0.25); r.a = wrap(r.a - Math.sign(da || 1) * 0.25);
      const vv = (st.v + r.v) / 2; st.v = vv * 0.92; r.v = vv;
      if (st.phaser > 1) st.phaser--;               // you keep your guns until you take a hit: each hit costs one
    } else if (Math.abs(da) < 0.6 && Math.abs(r.s - st.s) < 0.9 && !r.nearT) { r.nearT = now; addPts(75, 'CLOSE', tubePoint(frame(r.s), r.a, SHIP_R)); }
    if (r.nearT && now - r.nearT > 5) r.nearT = 0;
  }
  for (const b of beacons) {
    if (!b.alive || !(s0 < b.s && st.s >= b.s)) continue;
    b.alive = false;
    if (Math.abs(wrap(st.a - b.a)) < 0.4 + 0.25 * easeL()) {   // wider grab on the early levels
      const before = st.phaser; st.phaser = Math.min(4, st.phaser + (b.gold ? 2 : 1)); fx('upgrade', st.phaser, b.gold);
      st.energy = 100; st.inv = Math.max(st.inv, 0.6);   // an upgrade also rebuilds the whole ship, so you can use the new guns right away   // blue +1 gun, gold +2: single, double, triple, QUAD
      const name = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD'][st.phaser] + ' PHASERS' + (st.phaser === 4 ? '!!' : '!');
      addPts(st.phaser > before ? (b.gold ? 1500 : 500) * (st.phaser - 1) / 2 + 250 : 1000, st.phaser > before ? name : 'MAXED OUT', tubePoint(frame(b.s), b.a, SHIP_R));
    }
  }
  if (st.boosting) { st.burnPts = (st.burnPts || 0) + dt * 40 * st.burnPow; if (st.burnPts >= 40) { addPts(40, 'BURN'); st.burnPts = 0; } }
  st.pos = 1 + rivals.filter(r => r.s > st.s).length;
  // obstacles crossed this step
  for (const o of obstacles) {
    if (o.passed || !(s0 < o.s && st.s >= o.s)) continue;
    o.passed = true;
    const tl = now - o.born;
    const hit = obsBlocks(o, st.a, tl);
    if (hit && st.inv === 0 && !st.dead) {
      st.energy -= 22 * (1 - 0.35 * easeL()); st.v *= 0.5; st.hitAt = now; st.shake = 0.55; st.flash = 0.55; st.inv = 0.7; st.combo = 1; st.hits++;   // early levels: ~7 crashes to wreck instead of ~5
      o.smashed = now; burst(tubePoint(frame(st.s), st.a, SHIP_R), 12, 8); fx('crash');
      if (st.phaser > 1) st.phaser--;
    } else if (!hit) { addPts(50 * st.combo, 'DODGE'); }
  }
  for (const p of pickups) {
    if (!p.alive || !(s0 < p.s && st.s >= p.s)) continue;
    if (Math.abs(wrap(st.a - p.a)) < 0.34) {
      p.alive = false; st.pickups++; fx('cube'); addPts(100 * st.combo, 'CUBE', tubePoint(frame(p.s), p.a, SHIP_R)); st.combo = Math.min(16, st.combo + 1); st.comboT = 0;
      st.energy = clamp(st.energy + 4, 0, 100); showCombo();
    } else p.alive = false;
  }
  if (!st.dead && st.energy > 0 && easeL() > 0 && now - (st.hitAt ?? -9) > 4) st.energy = Math.min(100, st.energy + 1.2 * easeL() * dt);   // waits 4 s after a crash so you see the damage   // early levels: the ship slowly repairs itself
  if (qs.has('god')) st.energy = Math.max(st.energy, 12);
  if (st.energy <= 0 && !st.dead) { st.dead = true; st.deadAt = now; st.shake = 0.9; shipBurst(); fx('explode'); }
  // campaign: 3 spare ships per race. Wrecked (or fell through the cage)? The ship is rebuilt where you are and you race
  // on -- the rivals don't wait, so it costs you places, but a run isn't over on one mistake.
  if (st.dead && st.lives > 0 && now - st.deadAt > 1.3 && st.brokeAt == null) {
    st.lives--; st.dead = false; st.energy = 100; st.inv = 2.5; st.v = Math.max(st.v, 26);
    if (st.fellOut && st.open) st.a = st.open.floorA;
    st.fellOut = false; fx('upgrade', 1, false);
    $('combo').textContent = st.lives ? `SHIP REBUILT — ${st.lives} SPARE${st.lives > 1 ? 'S' : ''} LEFT` : 'SHIP REBUILT — LAST SHIP!'; $('combo').style.opacity = 1; comboTimer = 2.2;
  }
}

// ------------------------------------------------------------------ effects
function burst(p, n, sp) {
  for (let k = 0; k < n; k++) {
    const i = debHead; debHead = (debHead + 1) % DEBRIS_MAX;
    debris[i] = { p: [...p], v: mul(norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]), sp * (0.4 + Math.random())),
                  t: 0, life: 0.8 + Math.random() * 0.7, sc: 0.18 + Math.random() * 0.25, r: [Math.random() * 6, Math.random() * 6] };
  }
}
function shipBurst() { burst(tubePoint(frame(st.s), st.a, SHIP_R), 30, 12); }
function shed(p, tile, vel, sc) {          // a real ship cube breaking off, same art faces
  const i = debHead; debHead = (debHead + 1) % DEBRIS_MAX;
  debris[i] = { p: [...p], v: vel, t: 0, life: 1.6 + Math.random() * 0.8, sc, r: [Math.random() * 8 - 4, Math.random() * 8 - 4] };
  aTile[I_DEB + i] = tile; tileAttr.needsUpdate = true;
}
let comboTimer = 0;
// ---- final-minute race alert + finishing announcement
const banner = document.createElement('div');
banner.style.cssText = 'position:fixed;left:50%;top:27%;transform:translateX(-50%);font:bold 30px DejaVu Sans Mono,monospace;text-align:center;pointer-events:none;opacity:0;white-space:nowrap;text-shadow:0 0 14px #000,0 0 4px #000';
document.body.appendChild(banner);
// big neon titles: level intro at the start, result at the finish
const neon = (col) => `0 0 6px #fff, 0 0 14px ${col}, 0 0 32px ${col}, 0 0 64px ${col}, 0 0 110px ${col}`;
const NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const introEl = document.createElement('div');
introEl.style.cssText = 'position:fixed;left:50%;top:22%;transform:translateX(-50%);text-align:center;pointer-events:none;opacity:0;white-space:nowrap;font-family:DejaVu Sans Mono,monospace;font-weight:bold;transition:opacity .5s;z-index:55';
document.body.appendChild(introEl);
let introT = 0;
// ---- TIME TRIAL: pick a stage, race the clock alone against a TIME TO BEAT and your own GHOST.
// The track is the same every run of a stage. Your best run is saved as a ghost (a see-through blue ship) that
// you race next time; the clock shows how far ahead (green −) or behind (red +) of it you are, with splits at
// 25 / 50 / 75 % of the stage. Beat par for bronze, 88 % of par for silver, 78 % for gold.
const ghostKey = (song = curSong) => 'ctr_ghost_' + (song ? song.path || song.title : '');
let ghost = null, ghostRec = [], ghostRecT = -1, ttSplit = 0, ttSplitT = -9, ttPrevBest = 0, ttLastDelta = null;
function ghostLoad() { try { const g = JSON.parse(localStorage.getItem(ghostKey()) || 'null'); return g && g.f === FINISH && g.d && g.d.length >= 6 ? g : null; } catch (e) { return null; } }
function ghostAtT(t) {                      // where the ghost was at race time t (null once it has finished)
  const d = ghost.d, n = d.length / 3, T = t * 100;
  if (T < d[0] || T >= d[(n - 1) * 3]) return null;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m * 3] <= T) lo = m; else hi = m; }
  const f = (T - d[lo * 3]) / Math.max(1, d[hi * 3] - d[lo * 3]);
  let da = (d[hi * 3 + 2] - d[lo * 3 + 2]) / 1000; da -= 2 * Math.PI * Math.round(da / (2 * Math.PI));
  return { s: lerp(d[lo * 3 + 1], d[hi * 3 + 1], f) / 10, a: d[lo * 3 + 2] / 1000 + da * f };
}
function ghostTimeAtS(sv) {                 // when the ghost reached distance sv
  const d = ghost.d, n = d.length / 3, S = sv * 10;
  if (S <= d[1]) return d[0] / 100; if (S >= d[(n - 1) * 3 + 1]) return null;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m * 3 + 1] <= S) lo = m; else hi = m; }
  const f = (S - d[lo * 3 + 1]) / Math.max(1e-6, d[hi * 3 + 1] - d[lo * 3 + 1]);
  return lerp(d[lo * 3], d[hi * 3], f) / 100;
}
function drawGhost(now) {
  const g = mode === 'trial' && ghost && state === 'play' ? ghostAtT(now) : null;
  if (!g || g.s - st.s < -30 || g.s - st.s > 170 || Math.abs(g.s - st.s) < 1.2) { for (let k = 0; k < RCN; k++) hide(I_RIV + k); return; }
  const F = frame(g.s), R = radial(F, g.a), X = cross(F.T, R), Z = mul(R, -1), P = add(F.C, mul(R, SHIP_R));
  RIVAL_CELLS.forEach(([lx, ly, lz], k) => {
    const idx = I_RIV + k;
    put(idx, add(add(add(P, mul(X, lx)), mul(F.T, ly)), mul(Z, lz)), X, F.T, Z, 0.3);
    aTint.set([0.45, 0.85, 1.7], idx * 3); aGlow[idx] = 1.1 + 0.6 * Math.sin(now * 11 + k * 1.7);
  });
}
const ttMedal = (t) => { const par = trialPar(); return t <= par * 0.78 ? 'GOLD' : t <= par * 0.88 ? 'SILVER' : t <= par ? 'BRONZE' : null; };
const ttTarget = () => ttPrevBest || trialPar();
const fmtD = (d) => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);
const ttEl = document.createElement('div');
ttEl.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);text-align:center;pointer-events:none;display:none;font-family:DejaVu Sans Mono,monospace;font-weight:bold;color:#fff;z-index:50';
document.body.appendChild(ttEl);
const splitEl = document.createElement('div');
splitEl.style.cssText = 'position:fixed;left:50%;top:34%;transform:translateX(-50%);text-align:center;pointer-events:none;opacity:0;transition:opacity .3s;white-space:nowrap;font-family:DejaVu Sans Mono,monospace;font-weight:bold;color:#fff;z-index:54';
document.body.appendChild(splitEl);
function stepTrial(now) {                   // every frame of a time trial: record the ghost, run the clock, call the splits
  if (mode !== 'trial' || state !== 'play') { ttEl.style.display = 'none'; splitEl.style.opacity = 0; return; }
  if (now >= 0 && st.brokeAt == null && now - ghostRecT >= 0.1) { ghostRec.push(Math.round(now * 100), Math.round(st.s * 10), Math.round(wrap(st.a) * 1000)); ghostRecT = now; }
  const t = st.brokeAt != null ? st.finishT : Math.max(0, now);
  const tg = ghost && st.brokeAt == null ? ghostTimeAtS(st.s) : null, delta = tg != null && now > 0.5 ? t - tg : null;
  if (ttSplit < 3 && st.brokeAt == null && st.s >= FINISH * (ttSplit + 1) / 4) {
    ttSplit++; ttSplitT = perfNow();
    const ok = delta == null || delta <= 0, col = delta == null ? '#ffd23d' : ok ? '#3dff6a' : '#ff4a4a';
    splitEl.innerHTML = `<div style="font-size:min(3vw,34px);text-shadow:${neon(col)}">SPLIT ${ttSplit} / 3</div>`
      + `<div style="font-size:min(9vw,110px);line-height:1;text-shadow:${neon(col)}">${fmtT(t)}</div>`
      + (delta != null ? `<div style="font-size:min(4.5vw,54px);color:${col};text-shadow:${neon(col)}">${fmtD(delta)}</div>` : '');
    splitEl.style.opacity = 1; fx(ok ? 'intoTop3' : 'outOfTop3');
  }
  if (perfNow() - ttSplitT > 1.8) splitEl.style.opacity = 0;
  if (st.brokeAt != null) { ttEl.style.display = 'none'; return; }
  const dcol = delta == null ? '#fff' : delta <= 0 ? '#3dff6a' : '#ff4a4a';
  ttEl.style.display = 'block';
  ttEl.innerHTML = `<div style="font-size:54px;line-height:1.05;text-shadow:${neon('#ffd23d')}">${fmtT(t)}</div>`
    + `<div style="font-size:16px;margin-top:2px;text-shadow:0 0 6px #000">TIME TO BEAT <span style="color:#ffd23d">${fmtT(ttTarget())}</span> ${ttPrevBest ? '(your best)' : '(par)'}`
    + (delta != null ? ` &nbsp;·&nbsp; GHOST <span style="color:${dcol};text-shadow:0 0 8px ${dcol}">${fmtD(delta)}</span>` : ghost ? '' : ' &nbsp;·&nbsp; <span style="opacity:.7">no ghost yet — set a time</span>') + `</div>`;
}
function ttFinishHTML() {
  const t = st.finishT, medal = ttMedal(t), rec = !ttPrevBest || t < ttPrevBest, col = rec ? '#ffd23d' : medal ? '#3dff6a' : '#ff4a4a';
  return `<div style="font-size:min(4vw,46px);text-shadow:${neon(col)}">FINISH TIME</div>`
    + `<div style="font-size:min(15vw,180px);line-height:1;text-shadow:${neon(col)}">${fmtT(t)}</div>`
    + (rec ? `<div style="font-size:min(4vw,48px);color:#ffe46b;text-shadow:${neon('#ffb000')}">★ NEW RECORD ★${ttPrevBest ? ' &nbsp;' + fmtD(t - ttPrevBest) : ''}</div>`
           : `<div style="font-size:min(3vw,36px);color:#ff8a7a;text-shadow:${neon('#ff3d3d')}">${fmtD(t - ttPrevBest)} &nbsp;vs best ${fmtT(ttPrevBest)}</div>`)
    + `<div style="font-size:min(3vw,36px);margin-top:8px;${medal ? `color:${TROPHY_COL[medal][0]};text-shadow:${neon(TROPHY_COL[medal][1])}` : 'color:#ff8a7a'}">${medal ? `${MEDAL_ICON[medal]} ${medal} MEDAL` : `NO MEDAL — par is ${fmtT(trialPar())}`}</div>`;
}
function showIntro(song) {
  const col = mode === 'campaign' ? '#ff3df0' : mode === 'trial' ? '#ffd23d' : '#3dffd2';
  const big = mode === 'campaign' ? `LEVEL ${campLevel + 1}` : mode === 'trial' ? 'TIME TRIAL' : 'SURVIVE THE SONG';
  const sub = mode === 'campaign' ? `of ${campLevels.length} · ${DIFFS[diff]} · ${SCN_THEMES[sceneryTheme].name} · finish TOP 3`
    : mode === 'trial' ? `TIME TO BEAT ${fmtT(ttTarget())}${ttPrevBest ? ' (your best)' : ' (par)'} · ${FINISH} m${ghost ? ' · race your ghost' : ''}` : 'finish TOP 3 to clear it';
  introEl.innerHTML = `<div style="font-size:min(15vw,190px);line-height:1;color:#fff;text-shadow:${neon(col)}">${big}</div>`
    + `<div style="font-size:min(3.2vw,40px);margin-top:18px;color:#fff;text-shadow:${neon(col)}">${song.title}</div>`
    + `<div style="font-size:min(1.8vw,22px);margin-top:10px;color:${col};text-shadow:0 0 10px #000">${sub}</div>`;
  introEl.style.opacity = 1; introT = perfNow();
  say(mode === 'campaign' ? `Level ${NUM_WORD[campLevel + 1] || campLevel + 1}. ${song.title}. Finish in the top three.`
    : mode === 'trial' ? `Time trial. ${song.title}. Time to beat, ${ttTarget().toFixed(1)} seconds.` : `${song.title}. Finish in the top three.`);
}
function stepIntro() { if (introT && perfNow() - introT > 3.2) { introEl.style.opacity = 0; introT = 0; } }
const ORD = (p) => `${p}${['st', 'nd', 'rd'][p - 1] || 'th'}`;
const ORD_WORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth'];
function say(text) {     // spoken announcer (the browser's built-in voice), quietly skipped where there is none
  if (!SFX_ON || !window.speechSynthesis || !OPT.voice) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.05; u.pitch = 0.9; u.volume = 1; speechSynthesis.speak(u); } catch (e) {}
}
// ---- OPTIONS screen (O or SELECT on the menu): brightness, music / effects volume, voice, shake, mirrors, fps, difficulty
const OPT_DEF = { bright: 100, music: 100, sfx: 100, voice: 1, shake: 100, fps: 1 };
let OPT = Object.assign({}, OPT_DEF); try { Object.assign(OPT, JSON.parse(localStorage.getItem('ctr_opts') || '{}')); } catch (e) {}
const saveOpts = () => { try { localStorage.setItem('ctr_opts', JSON.stringify(OPT)); } catch (e) {} };
let musicGain = null;
function musicOut() { if (!musicGain) { musicGain = actx.createGain(); musicGain.connect(actx.destination); } musicGain.gain.value = (OPT.music / 100) ** 1.6; return musicGain; }
function applyOpts() {
  renderer.domElement.style.filter = OPT.bright === 100 ? '' : `brightness(${OPT.bright / 100})`;
  if (musicGain) musicGain.gain.value = (OPT.music / 100) ** 1.6;
  if (SFX_ON) try { sfx.setVolume((OPT.sfx / 100) ** 1.6); } catch (e) {}
  $('fps').style.display = OPT.fps ? '' : 'none';
}
const OPT_ITEMS = [
  { name: 'BRIGHTNESS', get: () => OPT.bright + '%', step: d => { OPT.bright = clamp(OPT.bright + d * 10, 50, 200); } },
  { name: 'WALL BRIGHTNESS', get: () => Math.round(WALL * 100) + '%', step: d => { WALL = clamp(Math.round((WALL + d * 0.1) * 10) / 10, 0.1, 1.2); mat.uniforms.uWall.value = WALL; localStorage.setItem('ctr_wall', WALL); } },
  { name: 'MUSIC VOLUME', get: () => OPT.music + '%', step: d => { OPT.music = clamp(OPT.music + d * 10, 0, 100); } },
  { name: 'SOUND EFFECTS', get: () => OPT.sfx + '%', step: d => { OPT.sfx = clamp(OPT.sfx + d * 10, 0, 100); fx('upgrade', 1, false); } },
  { name: 'ANNOUNCER VOICE', get: () => OPT.voice ? 'ON' : 'OFF', step: () => { OPT.voice = OPT.voice ? 0 : 1; } },
  { name: 'SCREEN SHAKE', get: () => OPT.shake + '%', step: d => { OPT.shake = clamp(OPT.shake + d * 25, 0, 150); } },
  { name: 'MIRROR BLOCKS', get: () => MIRRORS ? 'ON' : 'OFF', step: () => { MIRRORS = !MIRRORS; localStorage.setItem('ctr_mirrors', MIRRORS ? 'on' : 'off'); } },
  { name: 'SHOW FPS', get: () => OPT.fps ? 'ON' : 'OFF', step: () => { OPT.fps = OPT.fps ? 0 : 1; } },
  { name: 'CAMPAIGN DIFFICULTY', get: () => DIFFS[diff], step: d => { diff = (diff + (d < 0 ? 3 : 1)) % 4; localStorage.setItem('ctr_diff', diff); campLevel = Math.min(campDone(), campLevels.length - 1); } },
  ...(window.CTRAds && window.CTRAds.privacyRequired && window.CTRAds.privacyRequired() ? [{ name: 'AD PRIVACY CHOICES', get: () => '', step: () => { try { window.CTRAds.privacyOptions(); } catch (e) {} }, press: true }] : []),
  { name: 'RESET TO DEFAULTS', get: () => '', step: () => { Object.assign(OPT, OPT_DEF); WALL = 0.5; mat.uniforms.uWall.value = WALL; localStorage.setItem('ctr_wall', WALL); }, press: true },
  { name: 'BACK', get: () => '', step: () => closeOpts(), press: true },
];
const optsEl = document.createElement('div');
optsEl.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(6,4,16,.72);z-index:70;font-family:DejaVu Sans Mono,monospace;color:#fff';
document.body.appendChild(optsEl);
let optsOpen = false, optSel = 0, screen = 'main', mainSel = 0;
const MAIN_ITEMS = [
  { name: 'CAMPAIGN', sub: 'WIN: clear all 8 levels in the top 3 · cup points earn a bronze / silver / gold trophy', go: () => pickMode('campaign') },
  { name: 'SURVIVE THE SONG', sub: 'WIN: break through the end wall in the top 3 · 1st gold, 2nd silver, 3rd bronze', go: () => pickMode('song') },
  { name: 'TIME TRIAL', sub: 'WIN: reach the finish under par time · faster = silver / gold medal', go: () => pickMode('trial') },
  { name: 'DIFFICULTY', get: () => DIFFS[diff], step: d => { diff = (diff + (d < 0 ? 3 : 1)) % 4; localStorage.setItem('ctr_diff', diff); campLevel = Math.min(campDone(), campLevels.length - 1); } },
  { name: 'OPTIONS', sub: 'brightness, volume, voice, shake…', go: () => { screen = 'opts'; optSel = 0; renderOpts(); } },
  ...(window.CTRAds && window.CTRAds.buyRemoveAds ? [{   // one-time Google Play purchase (Android app only)
    get name() { return adsGone() ? 'ADS REMOVED ✓' : 'REMOVE ADS'; },
    get sub() { if (adsGone()) return 'thank you for supporting the game!'; const p = (() => { try { return window.CTRAds.removeAdsPrice(); } catch (e) { return ''; } })();
      return `${p || '$3.99'} one-time · no banner, no ads between races (the optional bonus-ship ad stays)`; },
    go: () => { if (adsGone()) { say('Ads are already removed. Thank you!'); return; } try { window.CTRAds.buyRemoveAds(); } catch (e) {} } }] : []),
];
function adsGone() { try { return !!(window.CTRAds && window.CTRAds.adsRemoved && window.CTRAds.adsRemoved()); } catch (e) { return false; } }
window.onAdsRemoved = () => { fx('podium'); say('Ads removed. Thank you for supporting the game!'); if (optsOpen && screen === 'main') renderOpts(); };
window.onStoreReady = () => { if (optsOpen && screen === 'main') renderOpts(); };
function pickMode(m) { mode = m; localStorage.setItem('ctr_mode', mode); screen = null; optsOpen = false; optsEl.style.display = 'none'; saveOpts(); applyOpts(); $('msg').textContent = ''; $('menu').classList.remove('hidden'); renderMenu(); }
function openMain() { screen = 'main'; optsOpen = true; mainSel = Math.max(0, ['campaign', 'song', 'trial'].indexOf(mode)); optsEl.style.display = 'flex'; renderOpts(); }
function renderMain() {
  optsEl.innerHTML = `<div style="min-width:640px;padding:30px 44px;border:1px solid #c58bff55;border-radius:10px;background:#0b0820ee;box-shadow:0 0 50px #b04dff33;text-align:center">
    <div style="font-size:54px;font-weight:bold;margin-bottom:4px;text-shadow:${neon('#c58bff')}">CUBE TUNNEL RACER</div>
    <div style="font-size:15px;opacity:.75;margin-bottom:22px">every cube is a piece of Jonathan Kendall's art</div>`
    + MAIN_ITEMS.map((it, i) => { const on = i === mainSel, col = it.name === 'DIFFICULTY' ? DIFF_COL[diff] : '#3dffd2';
      return `<div style="padding:9px 16px;margin:4px 0;border-radius:6px;font-size:24px;${on ? `background:${col}26;color:${col};text-shadow:0 0 10px ${col}` : ''}">${on ? '▶ ' : ''}${it.name}${it.get ? ` &nbsp;◀ <b style="color:${col}">${it.get()}</b> ▶` : ''}
        ${on && it.sub ? `<div style="font-size:13px;opacity:.75;margin-top:2px">${it.sub}</div>` : ''}</div>`; }).join('')
    + `<div style="margin-top:14px;display:flex;justify-content:center;gap:22px;font-size:13px">${DIFFS.map((d, k) => { const t = localStorage.getItem(trophyKey(k)); return `<div style="opacity:${t ? 1 : .35}">${t ? trophySVG(t, 46) : '<div style="height:46px;font-size:30px;line-height:46px">·</div>'}<div style="color:${DIFF_COL[k]}">${d}</div><div>${t || 'no trophy'}</div></div>`; }).join('')}</div>`
    + `<div style="margin-top:10px;font-size:14px;opacity:.85">${[['song', 'Survive medals'], ['trial', 'Time Trial medals']].map(([m, n]) => { const c = medalCount(m); return `${n}: 🥇${c.GOLD} 🥈${c.SILVER} 🥉${c.BRONZE}`; }).join(' &nbsp;·&nbsp; ')}</div>`
    + `<div style="margin-top:18px;font-size:13px;opacity:.7">D-pad up / down: choose · left / right: change · A / START: go · B on the song menu: back here</div></div>`;
}
function renderOpts() {
  optsEl.style.zoom = Math.min(1, innerHeight / 840).toFixed(3);
  if (screen === 'main') { renderMain(); return; }
  if (screen === 'pause') { renderPause(); return; }
  const bar = (v, max) => `<span style="display:inline-block;width:160px;height:10px;border:1px solid #ffffff55;margin-left:14px;vertical-align:middle"><span style="display:block;height:100%;width:${Math.round(100 * v / max)}%;background:#3dffd2;box-shadow:0 0 8px #3dffd2"></span></span>`;
  const bars = { BRIGHTNESS: [OPT.bright, 200], 'WALL BRIGHTNESS': [WALL * 100, 120], 'MUSIC VOLUME': [OPT.music, 100], 'SOUND EFFECTS': [OPT.sfx, 100], 'SCREEN SHAKE': [OPT.shake, 150] };
  optsEl.innerHTML = `<div style="min-width:620px;padding:28px 40px;border:1px solid #3dffd255;border-radius:10px;background:#0b0820ee;box-shadow:0 0 40px #3dffd233">
    <div style="font-size:44px;font-weight:bold;text-align:center;margin-bottom:18px;text-shadow:${neon('#3dffd2')}">OPTIONS</div>`
    + OPT_ITEMS.map((it, i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 14px;font-size:19px;border-radius:5px;${i === optSel ? 'background:#3dffd233;color:#3dffd2;text-shadow:0 0 8px #3dffd2' : ''}">
      <span>${i === optSel ? '▶ ' : '&nbsp;&nbsp;'}${it.name}</span><span>${it.press ? '' : '◀ ' + it.get() + ' ▶'}${bars[it.name] ? bar(...bars[it.name]) : ''}</span></div>`).join('')
    + `<div style="margin-top:16px;font-size:13px;opacity:.7;text-align:center">D-pad up / down: choose · left / right: change · A: select · B / SELECT / O: back</div></div>`;
}
function openOpts() { optsOpen = true; screen = 'opts'; optSel = 0; optsEl.style.display = 'flex'; renderOpts(); }
function closeOpts() { saveOpts(); applyOpts(); if (optsFrom === 'pause') { screen = 'pause'; optsFrom = null; renderOpts(); return; } openMain(); }   // options return to where you opened them
function stepOpts(inp) {
  if (screen === 'pause') {
    if (inp.pause || inp.back) { resumeRace(); return; }
    if (inp.up || inp.down) { pauseSel = (pauseSel + (inp.up ? PAUSE_ITEMS.length - 1 : 1)) % PAUSE_ITEMS.length; renderOpts(); }
    if (inp.ok) PAUSE_ITEMS[pauseSel].go();
    return;
  }
  if (screen === 'main') {
    if (inp.up || inp.down) { mainSel = (mainSel + (inp.up ? MAIN_ITEMS.length - 1 : 1)) % MAIN_ITEMS.length; renderOpts(); }
    const it = MAIN_ITEMS[mainSel];
    if ((inp.left || inp.right) && it.step) { it.step(inp.left ? -1 : 1); renderOpts(); }
    if (inp.ok) { if (it.go) it.go(); else if (it.step) { it.step(1); renderOpts(); } }
    return;
  }
  if (inp.opts || inp.back) { closeOpts(); return; }
  if (inp.up || inp.down) { optSel = (optSel + (inp.up ? OPT_ITEMS.length - 1 : 1)) % OPT_ITEMS.length; renderOpts(); }
  const it = OPT_ITEMS[optSel];
  if ((inp.left || inp.right) && !it.press) { it.step(inp.left ? -1 : 1); applyOpts(); saveOpts(); renderOpts(); }
  if (inp.ok) { it.step(1); if (optsOpen) { applyOpts(); saveOpts(); renderOpts(); } }
}
let okLock = 0, finalMinOn = false, finalWasTop3 = null, finalWarnT = -9;
function finishHTML(p, good) {
  // the level you just raced (campLevel moves on to the next one the moment you clear it, so remember it at the finish)
  const col = good ? '#3dff6a' : '#ff3d3d', L = st.finishLevel != null ? st.finishLevel : campLevel, last = L + 1 >= campLevels.length;
  const sub = mode === 'trial' ? '' : !good ? 'NOT TOP 3 — TRY AGAIN'
    : mode !== 'campaign' ? 'TOP 3 — CLEARED!'
    : `LEVEL ${L + 1} CLEARED!<div style="font-size:min(2.4vw,28px);margin-top:6px;color:#ffe46b;text-shadow:${neon('#ffb000')}">${last ? '★ GAME COMPLETE ★' : `LEVEL ${L + 2} UNLOCKED`}</div>`;
  return `<div style="font-size:min(4vw,48px);text-shadow:${neon(col)}">YOU FINISHED</div>`
    + `<div style="font-size:min(17vw,210px);line-height:1;text-shadow:${neon(col)}">${ORD(p)}</div>`
    + (sub ? `<div style="font-size:min(3vw,36px);margin-top:8px;text-shadow:${neon(col)}">${sub}</div>` : '');
}
function raceAlert(now) {
  stepIntro();
  // seconds left: song time in survive / campaign, distance at the current speed in time trial
  const left = mode === 'trial' ? (FINISH < 1e8 ? (FINISH - st.s) / Math.max(st.v, 10) : 1e9) : songEnd - now;
  if (st.brokeAt != null) {                         // finished: hold the result up big
    const p = st.finishPos || st.pos, good = mode === 'trial' || p <= 3;
    banner.innerHTML = mode === 'trial' ? ttFinishHTML() : finishHTML(p, good); banner.style.color = '#fff'; banner.style.opacity = 1; return;
  }
  if (mode === 'trial') { banner.style.opacity = 0; return; }
  if (st.dead || state !== 'play' || left > 60 || left < 0 || introT) { banner.style.opacity = 0; finalMinOn = false; finalWasTop3 = null; return; }
  const top3 = st.pos <= 3, secs = Math.ceil(left);
  if (!finalMinOn) finalMinOn = true;
  if (!st.finalSaid) { st.finalSaid = true; fx('finalMinute'); say(top3 ? `Final minute. You are in ${ORD_WORD[st.pos]} place. Hold on.` : `Final minute. You are in ${ORD_WORD[st.pos]}. Get into the top three!`); }
  else if (finalWasTop3 !== null && top3 !== finalWasTop3 && now - finalWarnT > 6) {     // dropped out of / climbed into the top 3
    finalWarnT = now; fx(top3 ? 'intoTop3' : 'outOfTop3'); say(top3 ? `${ORD_WORD[st.pos]} place!` : `You dropped to ${ORD_WORD[st.pos]}!`);
  }
  finalWasTop3 = top3;
  const blink = top3 ? 1 : (Math.floor(now * 3) % 2 ? 1 : 0.35);
  banner.innerHTML = top3 ? `FINAL MINUTE · ${secs}s — you're <span style="font-size:40px">${ORD(st.pos)}</span> · HOLD IT!`
                          : `FINAL MINUTE · ${secs}s — you're <span style="font-size:40px">${ORD(st.pos)}</span><br><span style="font-size:22px">GET INTO THE TOP 3!</span>`;
  banner.style.color = top3 ? '#7dff9a' : '#ff6a5a'; banner.style.opacity = blink;
}
function showCombo() { const el = document.getElementById('combo'); el.textContent = st.combo > 1 ? `x${st.combo}` : '+100'; el.style.opacity = 1; comboTimer = 0.6; }

// ------------------------------------------------------------------ draw everything for this frame
let twPh = new Float32Array(N_WALL).map(() => Math.random() * 6.28), twF = new Float32Array(N_WALL).map(() => 1 + Math.random() * 4);
let lastOnsetIdx = 0;
// passed / blown-away things leave the lists at a fixed tick (replays): rivals read these lists, so this is simulation
function cullSim(now) {
  let w = 0;
  for (const o of obstacles) {
    const sm = o.smashed >= 0 ? now - o.smashed : -1;
    if (o.s - st.s < -12 || sm > 0.8) { for (const c of o.cubes) { hide(c.i); obsFree.push(c.i); } } else obstacles[w++] = o;
  }
  obstacles.length = w;
  for (let k = beacons.length - 1; k >= 0; k--) if (beacons[k].s < st.s - 8) beacons.splice(k, 1);
  const pk2 = pickups.filter(p => p.s - st.s > -6 && (p.alive || st.s - p.s < 0)).slice(0, PK_MAX); pickups.length = 0; pickups.push(...pk2);
  for (let k = pits.length - 1; k >= 0; k--) if (pits[k].s1 < st.s - 12) pits.splice(k, 1);
}
// ------------------------------------------------------------------ half-pipe scenery (one theme per song)
// Every theme is built from the same art cubes. Slices every 4 m along the track; each slice is generated from a hash
// of its index, so the scenery is stable as you fly through it. sky = the colour the fog/sky turns while the roof is open.
const SCN_SLICE = 4, SCN_PER = 12;
const SCN_THEMES = [
  { name: 'ART CITY', sky: [0.05, 0.07, 0.16] },        // skyscraper towers of art cubes on both sides
  { name: 'FLOATING ISLES', sky: [0.12, 0.05, 0.14] },  // big tumbling cubes drifting overhead
  { name: 'COLONNADE', sky: [0.15, 0.08, 0.03] },       // pillars and arches marching past
  { name: 'HELIX', sky: [0.02, 0.1, 0.12] },            // two strands spiralling around the track
  { name: 'PYRAMIDS', sky: [0.14, 0.09, 0.05] },        // stepped cube mountains in the distance
  { name: 'CRYSTAL SPIRES', sky: [0.04, 0.05, 0.12] },  // thin glittering needles of small cubes
  { name: 'HOOPS', sky: [0.12, 0.03, 0.08] },           // giant rings of cubes the track flies through
  { name: 'ART OCEAN', sky: [0.02, 0.06, 0.13] },       // rolling waves of cubes on both sides
];
let sceneryTheme = 0, scnShown = false;
const FOG0 = FOG.clone();
const hrand = (q, k) => { const x = Math.sin(q * 127.1 + k * 311.7 + sceneryTheme * 74.7) * 43758.5453; return x - Math.floor(x); };
function sliceCubes(q, out, now = 0) {           // fills out[] with [lateral, up, along, size, spin] for slice q; lateral/up in metres
  out.length = 0;
  const th = sceneryTheme, R = (k) => hrand(q, k);
  if (th === 0) {                       // ART CITY: a tower each side, 2.4 m blocks stacked up from below the floor
    for (const side of [-1, 1]) {
      if (R(side + 3) < 0.25) continue;
      const x = side * (9 + R(side + 5) * 24), hgt = 2 + Math.floor(R(side + 7) * 5);   // bases sit at the rim so they rise above it
      for (let k = 0; k < hgt && out.length < SCN_PER; k++) out.push([x, -1 + k * 3.3, R(side + 9) * 2, 3.2, 0]);
    }
  } else if (th === 1) {                // FLOATING ISLES
    for (let k = 0; k < 3; k++) if (R(k) < 0.55) out.push([(R(k + 10) * 2 - 1) * 45, 6 + R(k + 20) * 30, R(k + 30) * 4, 1.5 + R(k + 40) * 4.5, 0.4 + R(k + 50)]);
  } else if (th === 2) {                // COLONNADE: a pair of pillars every 3rd slice, an arch over the top every 9th
    if (q % 3 === 0) for (const side of [-1, 1]) for (let k = 0; k < 4; k++) out.push([side * 9, 0 + k * 2.4, 0, 2.3, 0]);
    if (q % 9 === 0) for (let k = 0; k <= 8 && out.length < SCN_PER; k++) { const u = k / 8 * Math.PI; out.push([-Math.cos(u) * 9, 9.6 + Math.sin(u) * 6, 0, 2.3, 0]); }
  } else if (th === 3) {                // HELIX: two strands, radius 15
    for (const st2 of [0, Math.PI]) { const u = q * 0.42 + st2; out.push([Math.cos(u) * 15, Math.sin(u) * 15, 0, 1.8, 0.8]); }
    if (R(1) < 0.3) out.push([(R(2) * 2 - 1) * 40, 10 + R(3) * 25, 0, 1.2, 1]);
  } else if (th === 5) {                // CRYSTAL SPIRES: needles of small cubes, both sides
    for (const side of [-1, 1]) {
      if (R(side + 4) < 0.45) continue;
      const x = side * (8 + R(side + 6) * 26), n = 4 + Math.floor(R(side + 8) * 3);
      for (let k = 0; k < n && out.length < SCN_PER; k++) out.push([x, -1 + k * 1.9, 0, 1.2 * (1 - k / (n + 2)), 0.6]);
    }
  } else if (th === 6) {                // HOOPS: a ring of 12 cubes all the way round every 10th slice
    if (q % 10 === 0) for (let k = 0; k < 12; k++) { const u = k / 12 * Math.PI * 2; out.push([Math.cos(u) * 12, Math.sin(u) * 12, 0, 2.2, 0.3]); }
  } else if (th === 7) {                // ART OCEAN: rows of cubes that roll like waves
    for (let k = -5; k <= 5 && out.length < SCN_PER; k++) {
      if (Math.abs(k) < 2) continue;
      const x = k * 6.5; out.push([x, -2 + 2.6 * Math.sin(q * 0.35 + k * 0.7 + now * 2.2), 0, 2.6, 0]);
    }
  } else {                              // PYRAMIDS: stepped mountains every 5th slice, far out on alternating sides
    if (q % 5 === 0) {
      const side = R(1) < 0.5 ? -1 : 1, x0 = side * (16 + R(2) * 16), lv = 3 + Math.floor(R(3) * 2);
      for (let l = 0; l < lv; l++) for (let k = -(lv - 1 - l); k <= lv - 1 - l && out.length < SCN_PER; k += 2) out.push([x0 + k * 3.6, -1 + l * 3.8, 0, 3.7, 0]);
    }
  }
  return out;
}
const scnBuf = [];
function drawScenery(now) {
  const o = st.open, want = o && st.s > o.s0 - 160 && st.s < o.s1 + 40;
  // sky/fog drift toward this song's sky colour while the roof is open, and thin out so the scenery reads further away
  const mix = o ? clamp((st.s - (o.s0 - 40)) / 40) * clamp((o.s1 + 20 - st.s) / 30) : 0;
  const sky = SCN_THEMES[sceneryTheme].sky;
  FOG.setRGB(FOG0.r + (sky[0] - FOG0.r) * mix, FOG0.g + (sky[1] - FOG0.g) * mix, FOG0.b + (sky[2] - FOG0.b) * mix);
  mat.uniforms.uDensity.value = (0.021 - 0.012 * mix) * (1 - 0.45 * (st.lampLvl || 0));   // headlights see further
  if (!want) { if (scnShown) { for (let i = 0; i < SCN_N; i++) hide(I_SCN + i); scnShown = false; } return; }
  scnShown = true;
  let n = 0;
  const q0 = Math.max(Math.floor((o.s0 - 30) / SCN_SLICE), Math.floor((st.s - 12) / SCN_SLICE));
  const q1 = Math.min(Math.ceil((o.s1 + 80) / SCN_SLICE), Math.ceil((st.s + 230) / SCN_SLICE));
  for (let q = q0; q <= q1 && n < SCN_N; q++) {
    const sq = q * SCN_SLICE, F = frame(sq), U = radial(F, o.floorA + Math.PI), Xs = radial(F, o.floorA + Math.PI / 2);
    const rise = clamp((st.s + 230 - sq) / 60);          // things grow up out of the haze as they come into range
    for (const [x, y, z, size, spin] of sliceCubes(q, scnBuf, now)) {
      if (n >= SCN_N) break;
      const p = add(add(add(F.C, mul(Xs, x)), mul(U, y)), mul(F.T, z));
      let A = Xs, B = F.T, Cc = U;
      if (spin) { const t = now * spin * 0.6 + q; const c = Math.cos(t), si = Math.sin(t); A = add(mul(Xs, c), mul(F.T, si)); B = add(mul(F.T, c), mul(Xs, -si)); }
      const i = I_SCN + n++;
      put(i, p, A, B, Cc, size * rise);
      aGlow[i] = 0.9 + 0.3 * Math.sin(now * 2 + q * 0.7);      // scenery glows so it reads against the sky
    }
  }
  for (; n < SCN_N; n++) hide(I_SCN + n);
}
// 3D voxel glyphs for the gun upgrades: "X" then the digit, 5 rows tall, centred
const GLYPH = { X: ['1.1', '1.1', '.1.', '1.1', '1.1'], 2: ['111', '..1', '111', '1..', '111'], 3: ['111', '..1', '111', '..1', '111'], 4: ['1.1', '1.1', '111', '..1', '..1'] };
const glyphCache = {};
function glyphCells(n) {
  if (glyphCache[n]) return glyphCache[n];
  const out = [];
  [['X', -2], [n, 2]].forEach(([ch, x0]) => GLYPH[ch].forEach((row, r) => [...row].forEach((v, c) => { if (v === '1') out.push([x0 + c - 1, 2 - r]); })));
  return (glyphCache[n] = out);
}
// ship cubes break off / get beamed back in as energy changes
function syncAtt(now) {
  const Fs = frame(st.s), Rs = radial(Fs, st.a), bank = clamp(-(st.w + st.pitchV) * 0.1, -0.85, 0.85);
  let X0 = cross(Fs.T, Rs), Z0 = mul(Rs, -1);
  const X = add(mul(X0, Math.cos(bank)), mul(Z0, Math.sin(bank))), Z = add(mul(X0, -Math.sin(bank)), mul(Z0, Math.cos(bank)));
  const shipP = add(add(Fs.C, mul(Rs, SHIP_R)), mul(Rs, -0.08 * Math.sin(now * 9)));
  const dmg = 1 - st.energy / 100;
  const want = st.dead ? 0 : Math.max(5, Math.round(SHIP_N * (0.2 + 0.8 * clamp(st.energy / 100))));
  const cellPos = (j) => { const [lx, ly, lz] = SHIP_CELLS[j]; return add(add(add(shipP, mul(X, lx)), mul(Fs.T, ly)), mul(Z, lz)); };
  let have = st.att.filter(Boolean).length;
  for (const j of DETACH_ORDER) {               // break off: outer cubes first, tumbling away behind
    if (have <= want) break;
    if (!st.att[j]) continue;
    st.att[j] = false; have--;
    const out = norm(add(mul(X, SHIP_CELLS[j][0] || (Math.random() - 0.5)), mul(Z, 0.6 + Math.random())));
    const sp = st.dead ? 9 + Math.random() * 8 : 3 + Math.random() * 3;
    shed(cellPos(j), aTile[I_SHIP + j], add(mul(out, sp), mul(Fs.T, st.dead ? Math.random() * 8 - 4 : -6 - Math.random() * 6)), 0.42);
  }
  for (const j of [...DETACH_ORDER].reverse()) { // repair: inner cubes come back first, beamed in from the pit wall
    if (have >= want || st.dead) break;
    if (st.att[j]) continue;
    st.att[j] = true; have++;
    const pit = pits.find(p => st.s >= p.s0 - 5 && st.s <= p.s1 + 5);
    const Fw = frame(st.s + 4 + Math.random() * 6);
    st.reat[j] = { t0: now, from: tubePoint(Fw, (pit ? pit.a : st.a) + (Math.random() - 0.5) * 1.2, RAD - 0.3) };
  }
}
function draw(now, dt) {
  const bass = liveBass();
  while (lastOnsetIdx < onsets.length - 1 && onsets[lastOnsetIdx + 1] <= now) lastOnsetIdx++;
  // before the song's first beat (quiet intros) there is no "last beat" yet: treat it as long ago. (A negative time here
  // made the beat pulse explode to infinity and blacked out the whole tunnel until the first beat landed.)
  const sinceBeat = onsets.length && now >= onsets[lastOnsetIdx] ? now - onsets[lastOnsetIdx] : 1;
  const pulse = Math.min(1.5, Math.exp(-sinceBeat * 7) * (0.5 + 0.5 * bass));
  // ---- wall rings (recycled around the ship)
  const base = st.s - BEHIND, twist = 0.05, wallLamps = mode === 'campaign' && campLevel === 4;
  for (let r = 0; r < NR; r++) {          // hot loop: no allocations, writes straight into the instance arrays
    const s = ((r * SP - base) % LEN + LEN) % LEN + base;
    const F = frame(s), C = F.C, T = F.T, N1 = F.N1, N2 = F.N2;
    const ahead = s - st.s, grow = (s > FINISH + 2.2 ? 0 : clamp((LEN - BEHIND - ahead) / 10)) * SP * 0.97;
    const wave = Math.exp(-(((ahead - sinceBeat * 160) / 4) ** 2)) * (0.4 + 0.6 * bass);
    const far = clamp(1.2 - ahead / 110), g0 = 0.06 + 0.8 * wave + 0.12 * pulse + 0.18 * (1 - st.dark);
    const op = st.open ? clamp((s - st.open.s0) / 7) * clamp((st.open.s1 - s) / 7) : 0;   // how open the roof is at this ring
    for (let k = 0; k < NA; k++) {
      const i = r * NA + k, a = k * 2 * Math.PI / NA + twist * s, ca = Math.cos(a), sa = Math.sin(a);
      let peel = 0, bar = 0, hz = 0;
      if (op > 0 && Math.abs(wrap(a - st.open.floorA)) > HP_HW + 0.08) {
        const ringBar = (Math.round(s / SP) % 3) === 0, railBar = k % 3 === 0;
        if (ringBar || railBar) {
          bar = ringBar ? 1 : 2;
          // holes are easy to see: the bars inside one are snapped-off red-hot stubs, the bars around it flash hazard orange
          if (holeAt(s, a, false)) hz = 2;
          else if (ahead > -4 && ahead < 140 && (holeAt(s + SP * 3, a, false) || holeAt(s - SP * 3, a, false) || holeAt(s, a + 0.45, false) || holeAt(s, a - 0.45, false))) hz = 1;
        } else peel = op;
      }
      const Rx = N1[0] * ca + N2[0] * sa, Ry = N1[1] * ca + N2[1] * sa, Rz = N1[2] * ca + N2[2] * sa;
      const Xx = T[1] * Rz - T[2] * Ry, Xy = T[2] * Rx - T[0] * Rz, Xz = T[0] * Ry - T[1] * Rx;
      const o = i * 16;
      if (peel >= 0.999) { hide(i); continue; }
      let gr = grow * (1 - peel); const rad = RAD + peel * peel * 26 * (0.6 + 0.4 * Math.sin(i * 12.9898));   // roof cubes fly off outward and shrink
      const thin = bar ? 1 - (hz === 1 ? 0.45 : 0.78) * op : 1;   // hazard bars stay chunky so they read from far off           // cage bars: the cube slims down into a rod along the bar's direction
      if (hz === 2) gr *= 0.35;                       // snapped-off stub
      const gx = gr * (bar === 2 ? thin : 1), gt = gr * (bar === 1 ? thin : 1), gn = gr * (bar ? thin : 1);
      M[o] = Xx * gx; M[o + 1] = Xy * gx; M[o + 2] = Xz * gx; M[o + 3] = 0;
      M[o + 4] = T[0] * gt; M[o + 5] = T[1] * gt; M[o + 6] = T[2] * gt; M[o + 7] = 0;
      M[o + 8] = -Rx * gn; M[o + 9] = -Ry * gn; M[o + 10] = -Rz * gn; M[o + 11] = 0;
      M[o + 12] = C[0] + Rx * rad; M[o + 13] = C[1] + Ry * rad; M[o + 14] = C[2] + Rz * rad; M[o + 15] = 1;
      const tw = Math.sin(twPh[i] + twF[i] * now) > 0.93 ? 0.5 : 0;
      aGlow[i] = Math.min(1, g0 + tw) * far;
      const rl = RAIL[k];
      if (rl && !peel && !bar) {          // neon streak (2) or its halo (1): pulse runs down the rails on the beat
        const nc = NEON_COL[sceneryTheme % NEON_COL.length], pul = 0.75 + 0.25 * Math.sin(ahead * 0.35 - now * 6) + 0.5 * wave;
        if (rl === 2) { aGlow[i] = (1.7 + 0.6 * pul) * Math.max(far, 0.35); aTint[i * 3] = nc[0]; aTint[i * 3 + 1] = nc[1]; aTint[i * 3 + 2] = nc[2]; }
        else { aGlow[i] = Math.max(aGlow[i], 0.45 * pul * far); aTint[i * 3] = 0.6 + 0.25 * nc[0]; aTint[i * 3 + 1] = 0.6 + 0.25 * nc[1]; aTint[i * 3 + 2] = 0.6 + 0.25 * nc[2]; }
      } else if (rl) { aTint[i * 3] = 1; aTint[i * 3 + 1] = 1; aTint[i * 3 + 2] = 1; }
      if (wallLamps && !rl && !hz && !peel && !bar) {
        const ri = Math.round(s / SP), flick = 0.85 + 0.15 * Math.sin(now * 3 + ri + k);
        if (isLamp(ri, k)) { aGlow[i] = 3.0 * flick * Math.max(far, 0.5); aTint[i * 3] = 3.0; aTint[i * 3 + 1] = 1.9; aTint[i * 3 + 2] = 0.6; aMirror[i] = 0; continue; }
        if (isLamp(ri + 1, k) || isLamp(ri - 1, k) || isLamp(ri, (k + 1) % NA) || isLamp(ri, (k + NA - 1) % NA)) {
          aGlow[i] = Math.max(aGlow[i], 0.7 * flick * far); aTint[i * 3] = 1.7; aTint[i * 3 + 1] = 1.15; aTint[i * 3 + 2] = 0.75; aMirror[i] = 0; continue; }
      }
      if (hz) {                            // hazard: flashing orange edge bars, glowing red stubs
        const fl = Math.floor(now * 6 + s * 0.2) % 2;
        aGlow[i] = hz === 2 ? 2.2 : (fl ? 2.4 : 1.0);
        aTint[i * 3] = hz === 2 ? 3.0 : 3.0; aTint[i * 3 + 1] = hz === 2 ? 0.25 : (fl ? 1.1 : 0.5); aTint[i * 3 + 2] = 0.08;
      } else if (!rl) { aTint[i * 3] = 1; aTint[i * 3 + 1] = 1; aTint[i * 3 + 2] = 1; }
      aMirror[i] = MIRRORS && Math.sin(s * 0.07 + 1.3 * Math.sin(s * 0.013)) * Math.cos(a * 2 + s * 0.031) > 0.55 ? 1 : 0;
    }
  }
  drawScenery(now);
  // ---- obstacles: fly in out of the wall, sit, smash
  const keep = [];
  for (const o of obstacles) {
    const F = frame(o.s), ahead = o.s - st.s, tl = now - o.born;
    const asm = clamp((90 - ahead) / 38);
    const sm = o.smashed >= 0 ? now - o.smashed : -1;
    for (const c of o.cubes) {
      if (!c.alive) { hide(c.i); continue; }
      const ang = c.c + o.spin * tl + c.off;
      const e = clamp(asm * 1.3 - c.fly * 0.3); const ee = e * e * (3 - 2 * e);
      const r = lerp(RAD + 0.2, c.r, ee);
      let p = add(F.C, mul(radial(F, ang), r));
      const R = radial(F, ang); let X = cross(F.T, R), Z = mul(R, -1), Y = F.T;
      const spinA = (1 - ee) * c.spin[0] * 3;
      if (spinA) { X = norm(add(mul(X, Math.cos(spinA)), mul(Z, Math.sin(spinA)))); Z = cross(X, Y); }
      let sc = SP * 0.94 * (0.4 + 0.6 * ee);
      if (sm >= 0) { p = add(p, add(mul(R, -sm * 9), mul(F.T, sm * 14 * (c.fly - 0.3)))); sc *= clamp(1 - sm * 1.4); }
      put(c.i, p, X, Y, Z, sc);
      aGlow[c.i] = clamp(1.0 + 0.3 * pulse + 0.3 * (1 - ee), 0, 1.5) * clamp(1.35 - ahead / 110);
    }
    if (!TICKED && (ahead < -12 || (sm > 0.8))) { for (const c of o.cubes) { hide(c.i); obsFree.push(c.i); } } else keep.push(o);
  }
  obstacles.length = 0; obstacles.push(...keep);
  // ---- phaser shots: bright streaks
  for (let j = 0; j < ESHOT_MAX; j++) {
    const sh = st.eshots[j];
    if (!sh) { hide(I_ESHOT + 2 * j); hide(I_ESHOT + 2 * j + 1); continue; }
    const len = 4.6, F = frame(sh.s + (sh.v < st.v ? len * 0.5 : -len * 0.5)), R = radial(F, sh.a), X = cross(F.T, R), Z = mul(R, -1), P = add(F.C, mul(R, SHIP_R));
    putBolt(I_ESHOT + 2 * j, P, X, F.T, Z, 0.6, len); putBolt(I_ESHOT + 2 * j + 1, P, X, F.T, Z, 0.16, len * 0.85);
    aGlow[I_ESHOT + 2 * j] = 2.2; aGlow[I_ESHOT + 2 * j + 1] = 3.0;
  }
  for (let j = 0; j < SHOT_MAX; j++) {
    const sh = st.shots[j];
    if (!sh) { hide(I_SHOT + 2 * j); hide(I_SHOT + 2 * j + 1); continue; }
    const len = 3.6, F = frame(sh.s - len * 0.5), R = radial(F, sh.a), X = cross(F.T, R), Z = mul(R, -1), P = add(F.C, mul(R, SHIP_R));
    const flick = 0.9 + 0.1 * Math.sin(now * 90 + j);
    putBolt(I_SHOT + 2 * j, P, X, F.T, Z, 0.34 * flick, len);          // glow sheath in the gun level's colour
    aTint.set(GUN_COL[sh.lvl || 1], (I_SHOT + 2 * j) * 3);
    putBolt(I_SHOT + 2 * j + 1, P, X, F.T, Z, 0.09, len * 0.8);        // white-hot core
    aGlow[I_SHOT + 2 * j] = 1.5; aGlow[I_SHOT + 2 * j + 1] = 2.6;
  }
  // ---- gun upgrades: a glowing, spinning 3D "X2" / "X3" / "X4" built from art cubes, showing the guns you'd have if
  // you fly through it now; it glows in that gun level's colour (X2 blue, X3 violet, X4 gold) -- the same as its bolts
  if (!TICKED) for (let k = beacons.length - 1; k >= 0; k--) if (beacons[k].s < st.s - 8) beacons.splice(k, 1);
  const shown = beacons.filter(b => b.alive && b.s - st.s < 140 && b.s > st.s - 4).slice(0, BCN_SHOWN);
  for (let j = 0; j < BCN_SHOWN; j++) {
    const b = shown[j], base = I_BCN + j * BCN_CELLS;
    if (!b) { for (let q = 0; q < BCN_CELLS; q++) hide(base + q); continue; }
    const lvl = Math.min(4, st.phaser + (b.gold ? 2 : 1)), cells = glyphCells(lvl > st.phaser ? lvl : 4);
    const F = frame(b.s), R = radial(F, b.a), X0 = cross(R, F.T), th = now * 2.6 + j * 1.7;   // X0 = screen-right as you fly at it
    const xa = add(mul(X0, Math.cos(th)), mul(F.T, Math.sin(th))), za = cross(xa, R);   // spins about the floor's "up"
    const C = add(F.C, mul(R, RAD - 2.4 - 0.12 * Math.sin(now * 3 + j)));
    const pulse = 0.5 + 0.5 * Math.sin(now * 7 + j), cs = 0.42, flip = Math.cos(th) < 0 ? -1 : 1;   // two-sided sign: always reads right
    const tint = GUN_COL[lvl];                 // same colour as the bolts you'll be firing
    for (let q = 0; q < BCN_CELLS; q++) {
      const idx = base + q, c = cells[q];
      if (!c) { hide(idx); continue; }
      put(idx, add(add(C, mul(xa, flip * c[0] * cs)), mul(R, -c[1] * cs)), xa, mul(R, -1), za, cs * 0.92);   // -R is 'up' off the floor
      aTint.set(tint, idx * 3);
      aGlow[idx] = 1.35 + 0.8 * pulse;             // lit up: glows even in the dark sections
    }
  }
  // ---- pickups
  for (let j = 0; j < PK_MAX; j++) hide(I_PK + j);
  if (!TICKED) { const pk2 = pickups.filter(p => p.s - st.s > -6 && (p.alive || st.s - p.s < 0)).slice(0, PK_MAX); pickups.length = 0; pickups.push(...pk2); }
  pickups.forEach((p, j) => {
    if (!p.alive) return;
    const F = frame(p.s), R = radial(F, p.a), sp = now * 3 + j;
    const X = norm(add(mul(cross(F.T, R), Math.cos(sp)), mul(F.T, Math.sin(sp)))), Z = mul(R, -1), Y = cross(Z, X);
    put(I_PK + j, add(F.C, mul(R, SHIP_R)), X, Y, Z, 0.5 + 0.12 * pulse);
    aGlow[I_PK + j] = 1.2 + 0.4 * pulse;
  });
  // ---- ship
  const Fs = frame(st.s), Rs = radial(Fs, st.a), bank = clamp(-(st.w + st.pitchV) * 0.1, -0.85, 0.85);
  let X0 = cross(Fs.T, Rs), Z0 = mul(Rs, -1);
  const X = add(mul(X0, Math.cos(bank)), mul(Z0, Math.sin(bank))), Z = add(mul(X0, -Math.sin(bank)), mul(Z0, Math.cos(bank)));
  const shipP = add(add(Fs.C, mul(Rs, SHIP_R)), mul(Rs, -0.08 * Math.sin(now * 9)));
  const dmg = 1 - st.energy / 100;
  const want = st.dead ? 0 : Math.max(5, Math.round(SHIP_N * (0.2 + 0.8 * clamp(st.energy / 100))));
  let have = st.att.filter(Boolean).length;
  const cellPos = (j) => { const [lx, ly, lz] = SHIP_CELLS[j]; return add(add(add(shipP, mul(X, lx)), mul(Fs.T, ly)), mul(Z, lz)); };
  syncAtt(now);
  const jit = dmg > 0.35 ? (dmg - 0.35) * 0.22 : 0;
  SHIP_CELLS.forEach((_, j) => {
    if (!st.att[j]) { hide(I_SHIP + j); return; }
    let p = cellPos(j);
    if (jit) p = add(p, [(Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit]);
    let g = (st.inv > 0 && Math.floor(now * 20) % 2) ? 0.1 : 0.95 + 0.2 * pulse + (st.boosting ? 0.3 : 0);
    if (dmg > 0.4 && Math.random() < (dmg - 0.4) * 0.5) g = 0.15;          // sputtering
    const ra = st.reat[j];
    if (ra) {
      const e = clamp((now - ra.t0) / 0.4), ee = e * e * (3 - 2 * e);
      p = add(mul(ra.from, 1 - ee), mul(p, ee)); g = 1.6 * (1 - ee) + g * ee;
      if (e >= 1) st.reat[j] = null;
    }
    put(I_SHIP + j, p, X, Fs.T, Z, 0.42);
    aGlow[I_SHIP + j] = g;
    // damage tint: the back half of the ship (the side facing you) reddens as it breaks, and flashes red on each hit
    const rear = SHIP_CELLS[j][1] <= 0.01, hitF = Math.exp(-(now - st.hitAt) * 6);
    const r = clamp((rear ? clamp((dmg - 0.15) / 0.6) : 0) + hitF * (rear ? 1 : 0.5));
    let tr = lerp(1.35, 1.7, r), tg = lerp(1.3, 0.22, r), tb = lerp(1.2, 0.18, r);
    const hb = rear ? st.heat * (SHIP_CELLS[j][1] < -0.2 ? 1 : 0.6) : 0;     // afterburn: rear cubes go white-hot orange
    if (hb > 0) { tr = lerp(tr, 1.75, hb); tg = lerp(tg, 0.62, hb); tb = lerp(tb, 0.16, hb); aGlow[I_SHIP + j] = 0.55 + 0.45 * hb; }
    aTint[(I_SHIP + j) * 3] = tr; aTint[(I_SHIP + j) * 3 + 1] = tg; aTint[(I_SHIP + j) * 3 + 2] = tb;
  });
  // ---- engine trail (left behind in world space)
  if (!st.dead && Math.abs(st.pitchV) > 2) for (let k = 0; k < 2; k++) {
    const t = trail[trailHead]; trailHead = (trailHead + 1) % TRAIL_MAX;
    t.p = add(shipP, mul(X, (Math.random() - 0.5) * 1.2)); t.t = now; t.big = true; t.burn = 0;
  }
  if (!st.dead && st.heat > 0.05) for (let k = 0; k < Math.round(1 + 4 * st.heat); k++) {
    const t = trail[trailHead]; trailHead = (trailHead + 1) % TRAIL_MAX;
    t.p = add(add(shipP, mul(X, (Math.random() - 0.5) * 0.9)), add(mul(Fs.T, -1.0 - Math.random() * 0.6), mul(Z, (Math.random() - 0.5) * 0.4)));
    t.t = now; t.big = true; t.burn = st.heat; t.sup = st.burnPow > 1.3;
  }
  if (!st.dead) for (const sx of [-0.44, 0.44]) {
    if (Math.random() < dmg * 0.7) continue;
    const t = trail[trailHead]; trailHead = (trailHead + 1) % TRAIL_MAX;
    t.p = add(add(shipP, mul(X, sx)), mul(Fs.T, -1.1)); t.t = now; t.big = false; t.burn = 0;
  }
  trail.forEach((t, j) => {
    const age = now - t.t, life = t.burn ? 0.32 + 0.25 * t.burn : t.big ? 0.5 : 0.3;
    if (age > life) { hide(I_TRAIL + j); return; }
    const u = age / life;
    put(I_TRAIL + j, t.burn ? add(t.p, mul(Fs.T, -age * 6)) : t.p, X, Fs.T, Z, (t.burn ? 0.22 + 0.32 * t.burn * (1 - u * 0.7) : t.big ? 0.3 : 0.2) * (1 - u));
    aGlow[I_TRAIL + j] = (t.burn ? 0.9 + 0.7 * t.burn : 1.2) * (1 - u);
    // flame colour: white-blue core when fresh, orange, then red as it cools
    if (t.burn) { aTint.set(t.sup ? [lerp(0.9, 0.5, u), lerp(1.3, 0.7, u), lerp(1.9, 1.6, u)] : [lerp(1.8, 1.4, u), lerp(1.15, 0.28, u), lerp(0.55, 0.06, u)], (I_TRAIL + j) * 3); }
    else aTint.set([1.0, 0.7, 0.35], (I_TRAIL + j) * 3);
  });
  // ---- debris
  for (let j = 0; j < DEBRIS_MAX; j++) {
    const d = debris[j];
    if (!d || d.t > d.life) { hide(I_DEB + j); continue; }
    d.t += dt; d.p = add(d.p, mul(d.v, dt)); d.v = mul(d.v, Math.exp(-dt * 1.5));
    const a1 = d.r[0] * d.t * 3, a2 = d.r[1] * d.t * 3;
    const Xd = [Math.cos(a1), Math.sin(a1), 0], Yd = norm([-Math.sin(a1) * Math.cos(a2), Math.cos(a1) * Math.cos(a2), Math.sin(a2)]);
    put(I_DEB + j, d.p, Xd, Yd, cross(Xd, Yd), d.sc * (1 - d.t / d.life));
    aGlow[I_DEB + j] = 1.1 * (1 - d.t / d.life);
  }
  // ---- pit runway: a strip of green landing lights on one side of the tube, chasing forward
  let pi = 0;
  if (!TICKED) for (let k = pits.length - 1; k >= 0; k--) if (pits[k].s1 < st.s - 12) pits.splice(k, 1);
  for (const pt of pits) {
    if (pt.s0 - st.s > 115) continue;
    for (let s = pt.s0; s <= pt.s1 && pi < PIT_MAX; s += 1.5) {
      if (s < st.s - 6 || s - st.s > 115) continue;
      const F = frame(s);
      for (const da of [-0.34, 0, 0.34]) {
        if (pi >= PIT_MAX) break;
        const R = radial(F, pt.a + da);
        put(I_PIT + pi, add(F.C, mul(R, RAD - 0.42)), cross(F.T, R), F.T, mul(R, -1), 0.62);
        aGlow[I_PIT + pi] = (0.45 + 0.9 * Math.max(0, Math.sin((s - now * 45) / 2.2))) * clamp(1.3 - (s - st.s) / 115);
        pi++;
      }
    }
  }
  for (; pi < PIT_MAX; pi++) hide(I_PIT + pi);
  if (st.inPit) for (let k = 0; k < 3; k++) {
    const pit = pits.find(p => st.s >= p.s0 && st.s <= p.s1);
    const Fw = frame(st.s + Math.random() * 8 - 1);
    beams.push({ from: tubePoint(Fw, (pit ? pit.a : st.a) + (Math.random() - 0.5) * 1.1, RAD - 0.3), t0: now });
  }
  while (beams.length > BEAM_MAX) beams.shift();
  for (let j = 0; j < BEAM_MAX; j++) {
    const b = beams[j];
    if (!b) { hide(I_BEAM + j); continue; }
    const e = (now - b.t0) / 0.25;
    if (e >= 1) { hide(I_BEAM + j); continue; }
    put(I_BEAM + j, add(mul(b.from, 1 - e), mul(shipP, e)), X, Fs.T, Z, 0.22 * (1 - 0.5 * e));
    aGlow[I_BEAM + j] = 1.6;
  }
  // ---- the END of the tunnel: a solid checkered wall of art cubes you smash through
  if (FINISH < 1e8 && FINISH - st.s < 130) {
    END_CELLS.forEach((c, j) => {
      const F = frame(FINISH + c.layer * SP), R = radial(F, c.ang);
      const X = cross(F.T, R);
      if (st.brokeAt == null) {
        put(I_FIN + j, add(F.C, mul(R, c.rr)), X, F.T, mul(R, -1), SP * 0.98);
        aGlow[I_FIN + j] = ((c.ri + c.k + c.layer) % 2 ? 1.25 : 0.12) + 0.3 * pulse;
        return;
      }
      if (!c.v) {   // the moment of impact: every block gets flung forward and out, tumbling
        c.p0 = add(F.C, mul(R, c.rr));
        c.v = add(add(mul(F.T, st.v * (0.35 + Math.random() * 0.5) + Math.random() * 18), mul(R, 5 + Math.random() * 14)),
                  [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8]);
        c.spin = [Math.random() * 10 - 5, Math.random() * 10 - 5];
      }
      const t = now - st.brokeAt, k = (1 - Math.exp(-t * 0.9)) / 0.9;
      const p = add(c.p0, mul(c.v, k));
      const a1 = c.spin[0] * t, a2 = c.spin[1] * t;
      const Xd = norm(add(mul(X, Math.cos(a1)), mul(F.T, Math.sin(a1)))), Zd = norm(add(mul(R, -Math.cos(a2)), mul(cross(Xd, R), Math.sin(a2))));
      put(I_FIN + j, p, Xd, cross(Zd, Xd), Zd, SP * 0.98 * clamp(1.2 - t / 3));
      aGlow[I_FIN + j] = clamp(1.4 - t * 0.5) * ((c.ri + c.k) % 2 ? 1 : 0.4);
    });
  } else for (let j = 0; j < FIN_MAX; j++) hide(I_FIN + j);
  // ---- darkness + headlamps
  let dark = 0;
  if (state === 'play') for (const [a, b] of darkZones) dark = Math.max(dark, clamp((now - a) / 1.2) * clamp((b - now) / 1.2));
  st.dark = dark;
  mat.uniforms.uDark.value = dark;
  drawRivals(now, dark); drawGhost(now);
  st.lampLvl = lerp(st.lampLvl || 0, st.lights && !st.dead ? 1 : 0, Math.min(1, dt * 14));
  const lampOn = st.lampLvl * (dmg > 0.5 && Math.random() < (dmg - 0.5) * 0.4 ? 0.3 : 1);
  const nose = add(add(shipP, mul(Fs.T, 1.9)), mul(radial(Fs, st.a), -1.2)), Fa = frame(st.s + 34);
  mat.uniforms.uLamp.value = lampOn * 2.2;
  mat.uniforms.uLampPos.value.set(...nose);
  mat.uniforms.uLampDir.value.set(...norm(sub(Fa.C, nose)));   // aim down the middle of the tube: lights the whole bore ahead
  if (lampOn > 0.05) for (const j of NOSE_CELLS) if (st.att[j]) { aGlow[I_SHIP + j] = 1.2 + 1.4 * lampOn; aTint.set([1.5, 1.5, 1.45], (I_SHIP + j) * 3); }
  if (dark > 0.05) for (const o of obstacles) for (const c of o.cubes) aGlow[c.i] *= 1 - 0.6 * dark;
  mesh.instanceMatrix.needsUpdate = true; glowAttr.needsUpdate = true; tintAttr.needsUpdate = true; mirrorAttr.needsUpdate = true;

  // ---- camera: behind and above the ship, "down" is the wall under the ship
  const camS = st.s - 4.8, Fc = frame(camS), Rc = radial(Fc, st.camA);
  const sh = st.shake * OPT.shake / 100;
  const cp = add(add(Fc.C, mul(Rc, RAD - 3.25)), [sh * (Math.random() - 0.5), sh * (Math.random() - 0.5), sh * (Math.random() - 0.5)]);
  const Fl = frame(st.s + 10), look = add(Fl.C, mul(radial(Fl, st.camA + wrap(st.a - st.camA) * 0.45), RAD - 2.6));
  camera.position.set(...cp); camera.up.set(...mul(Rc, -1)); camera.lookAt(...look);
  const fovT = 70 + 30 * clamp((st.v - 28) / 55) + 8 * st.heat;
  st.fov += (fovT - st.fov) * Math.min(1, dt * 4); camera.fov = st.fov; camera.updateProjectionMatrix();
  mat.uniforms.uFlash.value = st.flash * 0.5;
}

// ------------------------------------------------------------------ menu, loading, HUD
const $ = (id) => document.getElementById(id);
let darkZones = [], openZones = [];
let segT0 = 0, songEnd = 0, progFloor = 0, pendingSwitch = null, switching = false, recSwitches = [], filmBassT0 = 0, filmSw = [];
let menuHold = 0, menuRep = 0;
if (!localStorage.getItem('ctr_mode_v2')) { localStorage.setItem('ctr_mode', 'campaign'); localStorage.setItem('ctr_mode_v2', '1'); }
let songs = [], sel = 0, state = 'menu', curSong = null, mode = qs.has('trial') ? 'trial' : (localStorage.getItem('ctr_mode') || 'campaign'), FINISH = 1e9;
// ---- campaign: 8 levels, each its own song and scenery; finish in the top 3 to pass a level, pass all 8 to win the game.
// Every level is a little harder: faster rivals that shoot more often.
const CAMP_N = 8, MODES = ['song', 'trial', 'campaign'];
let campLevels = [], campLevel = 0;                       // campLevel = the level being played (0-based)
// difficulty class, picked on the campaign menu (L1 / R1): each has its own progress
const DIFFS = ['EASY', 'MEDIUM', 'HARD', 'IMPOSSIBLE'], DIFF_COL = ['#7dff9a', '#3dd2ff', '#ffb43d', '#ff3d5a'];
let diff = clamp(+(localStorage.getItem('ctr_diff') ?? 1), 0, 3);
const campKey = () => diff === 1 ? 'ctr_camp' : 'ctr_camp_' + DIFFS[diff].toLowerCase();
const campDone = () => +(localStorage.getItem(campKey()) || 0);   // how many levels you've cleared (in this class)
// ---- cup points (Mario Kart style): every level you clear scores by place; clear all 8 and you get a trophy for the class
const CUP_PTS = [0, 15, 12, 10], TROPHY_COL = { GOLD: ['#ffd54a', '#b8860b'], SILVER: ['#e8eef5', '#8a96a8'], BRONZE: ['#e6955a', '#8b4a1c'] };
const cupKey = () => 'ctr_cup_' + DIFFS[diff].toLowerCase(), trophyKey = (d = diff) => 'ctr_trophy_' + DIFFS[d].toLowerCase();
const cupLoad = () => { try { const a = JSON.parse(localStorage.getItem(cupKey()) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const cupPoints = (a) => a.reduce((t, p) => t + (CUP_PTS[p] || 0), 0);
const trophyFor = (pts) => { const m = CUP_PTS[1] * campLevels.length; return pts >= 0.875 * m ? 'GOLD' : pts >= 0.75 * m ? 'SILVER' : 'BRONZE'; };
const trophyRank = { GOLD: 3, SILVER: 2, BRONZE: 1 };
function trophySVG(kind, size) {
  const [c1, c2] = TROPHY_COL[kind];
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" style="filter:drop-shadow(0 0 18px ${c1})"><defs><linearGradient id="tg${kind}" x1="0" x2="1"><stop offset="0" stop-color="${c2}"/><stop offset=".45" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <path d="M22 14h56v10c0 22-12 36-28 38c-16-2-28-16-28-38z" fill="url(#tg${kind})"/><path d="M22 20h-10c0 14 8 22 16 24M78 20h10c0 14-8 22-16 24" fill="none" stroke="url(#tg${kind})" stroke-width="5"/>
    <rect x="44" y="60" width="12" height="16" fill="url(#tg${kind})"/><rect x="30" y="76" width="40" height="8" rx="2" fill="url(#tg${kind})"/><rect x="24" y="84" width="52" height="9" rx="2" fill="url(#tg${kind})"/>
    <text x="50" y="44" font-size="20" font-weight="bold" text-anchor="middle" fill="${c2}" font-family="monospace">★</text></svg>`;
}
const trophyEl = document.createElement('div');
trophyEl.style.cssText = 'position:fixed;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(#1a1030,#05030c);z-index:80;font-family:DejaVu Sans Mono,monospace;color:#fff;text-align:center';
document.body.appendChild(trophyEl);
let trophyOpen = 0;
// Survive the Song: you WIN a song by breaking through the end wall in the top 3 -- 1st gold, 2nd silver, 3rd bronze.
// Time Trial: you WIN by reaching the finish under par (the distance at the tunnel's cruising pace):
//   gold within 80% of par, silver 90%, bronze 100%. Best medal per song is kept and shown in the song list.
const ttRow = (s) => { const b = localStorage.getItem('ctr_tt_' + (s.path || s.title)); return b ? ` <span style="color:#ffd23d">⏱ ${fmtT(+b)}${localStorage.getItem('ctr_ghost_' + (s.path || s.title)) ? ' 👻' : ''}</span>` : ''; };
const MEDAL_ICON = { GOLD: '🥇', SILVER: '🥈', BRONZE: '🥉' };
const medalKey = (m = mode) => 'ctr_medal_' + m;
const medalsLoad = (m = mode) => { try { return JSON.parse(localStorage.getItem(medalKey(m)) || '{}') || {}; } catch (e) { return {}; } };
function awardMedal(song, medal) {
  const M = medalsLoad(), k = song.path || song.title, old = M[k];
  if (!old || trophyRank[medal] > trophyRank[old]) { M[k] = medal; localStorage.setItem(medalKey(), JSON.stringify(M)); return !old || true; }
  return false;
}
const medalCount = (m) => { const c = { GOLD: 0, SILVER: 0, BRONZE: 0 }; for (const v of Object.values(medalsLoad(m))) c[v]++; return c; };
const trialPar = () => FINISH / 26;   // par = a steady run at cruising speed; silver/gold need turbo
function showTrophy(cup, pts, kind) {
  const col = TROPHY_COL[kind][0], ord = (p) => p ? `${p}${['st', 'nd', 'rd'][p - 1] || 'th'}` : '–';
  trophyEl.innerHTML = `<div style="font-size:30px;letter-spacing:6px;opacity:.9">${DIFFS[diff]} CUP COMPLETE</div>
    <div style="margin:18px 0">${trophySVG(kind, 260)}</div>
    <div style="font-size:min(9vw,96px);font-weight:bold;color:#fff;text-shadow:${neon(col)}">${kind} TROPHY</div>
    <div style="font-size:26px;margin-top:10px;color:${col}">${pts} / ${CUP_PTS[1] * campLevels.length} cup points</div>
    <div style="font-size:16px;margin-top:14px;opacity:.85">${cup.map((p, i) => `L${i + 1}: ${ord(p)}`).join(' &nbsp;·&nbsp; ')}</div>
    <div style="font-size:14px;margin-top:8px;opacity:.6">1st = 15 pts · 2nd = 12 · 3rd = 10 &nbsp;|&nbsp; gold ${Math.ceil(0.875 * CUP_PTS[1] * campLevels.length)}+ · silver ${Math.ceil(0.75 * CUP_PTS[1] * campLevels.length)}+ · bronze — replay any level to raise your points</div>
    <div style="font-size:18px;margin-top:26px;opacity:.85">A / START = continue</div>`;
  trophyEl.style.display = 'flex'; trophyOpen = perfNow() + 2;
  fx('podium'); setTimeout(() => fx('upgrade', 4, true), 900);
  say(`Congratulations! You beat the game on ${DIFFS[diff].toLowerCase()}, and won the ${kind.toLowerCase()} trophy, with ${pts} cup points!`);
}
const levelD = () => mode === 'campaign' ? campLevel + [0, 0, 1, 3][diff] : 0;          // difficulty step
const easeL = () => { if (mode !== 'campaign') return 1; const b = Math.max(0.35, 1 - campLevel / 8); return [Math.min(1.15, Math.max(0.8, b + 0.3)), b, b * 0.45, 0][diff]; };   // eases out over the levels, never below 0.35 so every level stays winnable   // Survive / Time Trial play at the gentle level-1 setting   // 1 on level 1, fading out by level 5: more upgrades, gentler rivals
let allSongs = [];
try { allSongs = await (await fetch('songs.json')).json(); } catch (e) { allSongs = []; }
const hasInst = allSongs.some(s => s.inst);
const instOnly = hasInst;   // soundtrack = Jonathan's instrumentals only (vocal songs are left out)
function applyFilter() {
  const keep = songs[sel];
  songs = instOnly ? allSongs.filter(s => s.inst) : allSongs.slice();
  if (!songs.length) songs = allSongs.slice();
  const i = keep ? songs.indexOf(keep) : -1; sel = i >= 0 ? i : 0;
}
applyFilter();
if (!songs.length) { allSongs = songs = [{ album: 'test', title: 'synthetic beat', path: '' }]; }
{ const i = songs.findIndex(s => /Photon Dance/.test(s.title)); if (i >= 0) sel = i; }
{ // the campaign's songs: the same 8 for everyone with this music library (picked by a fixed hash), never two from one album
  const hs = (t) => { let h = 2166136261; for (const ch of t) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
  const pool = songs.filter(s => s.path).slice().sort((a, b) => hs('ctr' + (a.orig || a.path)) - hs('ctr' + (b.orig || b.path))), seen = new Set();   // .orig = the laptop path, so the phone build picks the same 8
  for (const s of pool) { if (campLevels.length >= CAMP_N) break; if (seen.has(s.album)) continue; seen.add(s.album); campLevels.push(s); }
  if (!campLevels.length) campLevels = songs.slice(0, CAMP_N);
  campLevel = Math.min(campDone(), campLevels.length - 1);
}
const fmtT = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
function renderMenu() {
  $('sound').textContent = hasInst ? `soundtrack: ${songs.length} instrumentals` : '';
  $('mode').innerHTML = mode === 'trial' ? '◀ &nbsp;TIME TRIAL — SELECT A STAGE · solo vs the clock and your ghost&nbsp; ▶' : mode === 'campaign' ? '◀ &nbsp;CAMPAIGN — finish top 3 to pass each level&nbsp; ▶' : '◀ &nbsp;SURVIVE THE SONG&nbsp; ▶';
  if (mode === 'campaign') {             // the level list: cleared, next up, locked
    const done = campDone();
    $('songs').innerHTML = `<div class="song" style="text-align:center;font-weight:bold;color:${DIFF_COL[diff]};text-shadow:0 0 10px ${DIFF_COL[diff]}">◀ L1 &nbsp; DIFFICULTY: ${DIFFS[diff]} &nbsp; R1 ▶ <span class="al" style="color:#ccc">· ${['5 spare ships, gentle rivals', '3 spare ships', '1 spare ship, tougher rivals', 'no spare ships, no mercy'][diff]}</span></div>` + campLevels.map((s, i) => {
      const lock = i > done, cp = cupLoad()[i], tag = i < done ? (cp ? `✓ ${cp}${['st', 'nd', 'rd'][cp - 1]}` : '✓') : i === done ? '▶' : '🔒';
      return `<div class="song ${i === campLevel ? 'sel' : ''}" style="${lock ? 'opacity:.45' : ''}">${tag} &nbsp;LEVEL ${i + 1} — ${lock ? '???' : s.title} <span class="al">${lock ? '' : '· ' + SCN_THEMES[i % SCN_THEMES.length].name.toLowerCase() + ' scenery'}</span></div>`;
    }).join('') + `<div class="song" style="border-top:1px solid #ffffff33;opacity:.85">${done >= campLevels.length ? '★ GAME COMPLETE — every level cleared ★' : `cleared ${done} of ${campLevels.length} · finish in the top 3 to pass`} · cup points ${cupPoints(cupLoad())}${localStorage.getItem(trophyKey()) ? ` · 🏆 ${localStorage.getItem(trophyKey())} TROPHY` : ''}</div>`;
    return;
  }
  const box = $('songs'), rows = 13, start = clamp(sel - 6, 0, Math.max(0, songs.length - rows));
  const cs = songs[sel], tops = { song: lbLoad('ctr_lb_song_' + (cs.path || cs.title))[0], trial: lbLoad('ctr_lb_trial_' + (cs.path || cs.title))[0] };
  $('help').dataset.top = '';
  const MED = medalsLoad();
  box.innerHTML = songs.slice(start, start + rows).map((s, j) =>
    `<div class="song ${start + j === sel ? 'sel' : ''}">${MEDAL_ICON[MED[s.path || s.title]] || ''} ${s.title} <span class="al">— ${s.album}</span>${mode === 'trial' ? ttRow(s) : ''}</div>`).join('') +
    `<div class="song" style="border-top:1px solid #ffffff33;opacity:.85">best on this song: ${tops.trial ? 'time ' + fmtT(tops.trial.v) + ' ' + tops.trial.n : 'no time yet'} · ${tops.song ? 'score ' + tops.song.v.toLocaleString() + ' ' + tops.song.n : 'no score yet'}</div>`;
}
renderMenu(); applyOpts();
if (!TEST && !FILM) { $('menu').classList.add('hidden'); openMain(); } else { screen = null; }
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const bestKey = () => (mode === 'trial' ? 'ctr_tt_' : 'ctr_best_') + (curSong ? curSong.path || curSong.title : '');

function songHash(song) { let h = 0; for (const ch of song.title + song.album) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
// open half-pipe sections: the top of the tube peels away for ~13 s and you race a half shell through this song's scenery.
// Kept clear of dark sections and pit stops, at least 45 s apart.
const OPEN_DUR = 13, HP_HW = 1.5;
// the exposed half is a see-through cage of art-cube bars; a few patches have no bars at all. Holes are rare, sit well up
// on the roof (never on the half-pipe floor), and only count if your ship is fully inside one.
const HOLE_S = SP * 6, HOLE_A = 8, HOLE_P = 0.08;
function holeAt(s, a, strict) {
  const o = st.open; if (!o || s < o.s0 + 14 || s > o.s1 - 10) return false;
  const rel = wrap(a - o.floorA); if (Math.abs(rel) < HP_HW + 0.35) return false;
  const u = (s - o.s0) / HOLE_S, v = (wrap(a - o.floorA - Math.PI) + Math.PI) / (2 * Math.PI) * HOLE_A;
  const cs = Math.floor(u), ca = Math.floor(v);
  if (strict && (u - cs < 0.15 || u - cs > 0.85 || v - ca < 0.2 || v - ca > 0.8)) return false;
  const x = Math.sin(cs * 91.7 + ca * 47.3 + o.z[0] * 13.1) * 43758.5453;
  return x - Math.floor(x) < HOLE_P * (1 - 0.75 * easeL());   // early levels: only a quarter as many holes
}      // HP_HW: how far up each side the half-pipe goes (radians from the floor's centre)
function buildOpen(pl, dz, off) {
  const Z = [], pitTs = pl.filter(e => e.type === 'pit').map(e => e.t);
  for (let t = 22; t < songDur - OPEN_DUR - 10; t += 1) {
    const last = Z.length ? Z[Z.length - 1][1] : -1e9;
    if (t - last < 45) continue;
    if (pitTs.some(p => p > t - 10 && p < t + OPEN_DUR + 8)) continue;
    if (dz.some(([a, b]) => b > t - 6 - off && a < t + OPEN_DUR + 6 - off)) continue;   // dz is already on the race clock
    Z.push([t, t + OPEN_DUR]);
  }
  return Z.map(([a, b]) => [a + off, b + off]);
}
function buildDark(pl, off) {            // dark sections: one every ~30 s, kept clear of pit stops (song-relative plan)
  const Z = [], pitTs = pl.filter(e => e.type === 'pit').map(e => e.t);
  for (let t = 16; t < songDur - 14; t += 1) {
    const last = Z.length ? Z[Z.length - 1][1] : -1e9;
    if (t - last < 30) continue;
    if (pitTs.some(p => t > p - 12 && t < p + 6)) continue;
    Z.push([t, t + 9]);
  }
  return Z.map(([a, b]) => [a + off, b + off]);
}
async function loadSongData(song) {
  const buf = await actx.decodeAudioData(await (await fetch(song.path)).arrayBuffer());
  return { song, buf, res: analyse(buf) };
}
let toastEl = null;
function toast(txt) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);font:bold 24px DejaVu Sans,sans-serif;color:#ffe08a;text-shadow:0 0 10px #000,0 0 3px #000;pointer-events:none;transition:opacity .6s;white-space:nowrap'; document.body.appendChild(toastEl); }
  toastEl.textContent = txt; toastEl.style.opacity = 1; clearTimeout(toastEl._t); toastEl._t = setTimeout(() => { toastEl.style.opacity = 0; }, 2600);
}
// change songs mid-race (L2 / R2): the new song starts playing, and from that moment its beats build the track ahead;
// your score, ship, turbo and the rivals all carry on. The tunnel's shape stays the same so nothing jumps.
async function switchSong(dir) {
  if (switching || pendingSwitch || state !== 'play' || mode === 'campaign' || TEST || FILM || st.dead || st.brokeAt != null || !songs.length || !actx) return;
  if (mode !== 'trial' && FINISH < 1e8) return;          // the end wall is already coming
  switching = true;
  let i = songs.indexOf(curSong); i = ((i < 0 ? sel : i) + dir + songs.length) % songs.length; sel = i;
  const song = songs[i]; toast(`♪ ${song.title} …`);
  try {
    const d = await loadSongData(song);
    if (state !== 'play' && state !== 'paused') { switching = false; return; }
    const T = actx.currentTime + 0.08;
    if (srcNode) { srcNode.onended = null; try { srcNode.stop(T); } catch (e) {} }
    srcNode = actx.createBufferSource(); srcNode.buffer = d.buf; srcNode.connect(analyser); srcNode.start(T);
    srcNode.onended = () => { if (state === 'play' && st.brokeAt == null) finish(mode !== 'trial', "TIME'S UP — the song ended"); };
    pendingSwitch = Object.assign({ segT0: T - t0 }, d);
    recSwitches.push({ segT0: T - t0, path: song.path, title: song.title, album: song.album });
    toast(`♪ ${song.title}`);
  } catch (e) { toast('could not load ' + song.title); }
  switching = false;
}
function applySwitch(sw) {             // runs at a fixed tick (replays reproduce it exactly)
  progFloor = Math.max(progFloor, clamp((sw.segT0 - segT0) / songDur));
  segT0 = sw.segT0; songBuf = sw.buf; songDur = sw.buf.duration; songEnd = segT0 + songDur;
  onsets = sw.res.onsets; strengths = sw.res.strengths; intensity = sw.res.intensity;
  const rel = makePlan(songHash(sw.song));                // built on song-relative beats, then moved onto the race clock
  plan = rel.map(e => Object.assign({}, e, { t: e.t + segT0 })); planIdx = 0;
  darkZones = buildDark(rel, segT0); openZones = buildOpen(rel, darkZones, segT0); sceneryTheme = songHash(sw.song) % SCN_THEMES.length;
  onsets = onsets.map(t => t + segT0); lastOnsetIdx = 0;
  curSong = sw.song; $('song').textContent = sw.song.title;
  if (FILM) { filmBass = bassEnvelope(songBuf); filmBassT0 = segT0; }
  pendingSwitch = null;
}
async function startSong(song) {
  introEl.style.opacity = 0; introT = 0;
  banner.style.opacity = 0; banner.style.top = '27%';
  curSong = song; state = 'loading'; $('msg').textContent = 'loading ' + song.title + ' …';
  let res;
  if (TEST || !song.path) { res = syntheticSong(); testT0 = perfNow(); }
  else {
    actx = actx || new AudioContext(FILM ? (REPLAY.sr ? { sampleRate: REPLAY.sr } : {}) : { sampleRate: 48000 });
    if (SFX_ON) { sfx.init(actx); sfx.setVolume((OPT.sfx / 100) ** 1.6); }
    const buf = await actx.decodeAudioData(await (await fetch(song.path)).arrayBuffer());
    songBuf = buf; songDur = buf.duration; res = analyse(buf);
  }
  onsets = res.onsets; strengths = res.strengths; intensity = res.intensity;
  const h = songHash(song);
  const r1 = (h % 1000) / 1000, r2 = ((h >> 10) % 1000) / 1000;
  TK = { a: 6 + 3 * r1, b: 2 + 2 * r2, c: 4 + 3 * r2, d: 1.5 + 1.5 * r1, k: 1.7, p1: r1 * 6, p2: r2 * 6, p3: r1 * r2 * 6, p4: (r1 + r2) * 3 };
  simSeed = FILM ? REPLAY.seed : mode === 'trial' ? ((h * 2654435761) >>> 1) | 1 : (Math.random() * 2 ** 31) | 0; recSeed = simSeed;
  plan = makePlan(h); resetState();
  simT = 0; tickN = 0; recLog = []; recRun = null; filmT = 0; recChecks = []; filmIdx = 0; filmRun = 0;
  segT0 = 0; songEnd = songDur; progFloor = 0; pendingSwitch = null; switching = false; recSwitches = []; filmBassT0 = 0;
  darkZones = buildDark(plan, 0); openZones = buildOpen(plan, darkZones, 0); sceneryTheme = mode === 'campaign' ? campLevel % SCN_THEMES.length : h % SCN_THEMES.length;
  if (!openZones.length && songDur > 60) {   // every song gets at least one open-sky stretch: clear the dark sections out of its way
    const pitTs = plan.filter(e => e.type === 'pit').map(e => e.t);
    let t0 = Math.round(songDur * 0.4); for (let k = 0; k < 40 && pitTs.some(p => p > t0 - 8 && p < t0 + OPEN_DUR + 4); k++) t0 += 3;
    darkZones = darkZones.filter(([a, b]) => b < t0 - 6 || a > t0 + OPEN_DUR + 6); openZones = [[t0, t0 + OPEN_DUR]];
  }
  FINISH = mode === 'trial' ? Math.round(songDur * 0.62 * 48 / 50) * 50 : 1e9;
  ghostRec = []; ghostRecT = -1; ttSplit = 0; ttSplitT = -9; splitEl.style.opacity = 0;
  ttPrevBest = mode === 'trial' ? +(localStorage.getItem(bestKey()) || 0) : 0; ghost = mode === 'trial' ? ghostLoad() : null;
  END_CELLS.forEach(c => { c.v = null; });
  if (FILM && songBuf && song.path) filmBass = bassEnvelope(songBuf);
  if (!TEST && !FILM && song.path) {
    if (srcNode) try { srcNode.stop(); } catch (e) {}
    srcNode = actx.createBufferSource(); srcNode.buffer = songBuf;
    analyser = actx.createAnalyser(); analyser.fftSize = 128;
    srcNode.connect(analyser); analyser.connect(musicOut());
    await actx.resume(); t0 = actx.currentTime + 0.05; srcNode.start(t0);
    srcNode.onended = () => { if (state === 'play' && st.brokeAt == null) finish(mode !== 'trial', "TIME'S UP — the song ended"); };
  }
  $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('song').textContent = song.title;
  const b = localStorage.getItem(bestKey());
  if (mode === 'campaign') { $('best').textContent = `LEVEL ${campLevel + 1} / ${campLevels.length} · top 3 to pass · ships ${'♦'.repeat(st.lives + (st.dead ? 0 : 1))}`; } else
  $('best').textContent = mode === 'trial' ? (b ? 'best ' + fmtT(+b) : 'no time yet') + ` · ${FINISH} m` : 'best ' + (b || 0);
  state = 'play';
  if (!FILM) showIntro(song);
}
// ---- per-song top-10 tables (Time Trial: fastest times · Survive: highest scores), with 3-letter initials
const lbKey = () => `ctr_lb_${mode}_` + (curSong ? curSong.path || curSong.title : '');
function lbLoad(k = lbKey()) { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } }
const lbBetter = (a, b) => mode === 'trial' ? a < b : a > b;
function lbQualifies(v) { const L = lbLoad(); return L.length < 10 || lbBetter(v, L[L.length - 1].v); }
function lbAdd(name, v) {
  const L = lbLoad(); L.push({ n: name, v, d: new Date().toISOString().slice(0, 10) });
  L.sort((a, b) => mode === 'trial' ? a.v - b.v : b.v - a.v); L.length = Math.min(L.length, 10);
  localStorage.setItem(lbKey(), JSON.stringify(L)); localStorage.setItem('ctr_initials', name); return L;
}
function lbTable(L, hi = -1) {
  if (!L.length) return '<div class="song" style="opacity:.6">no entries yet — be the first</div>';
  return L.map((e, i) => `<div class="song ${i === hi ? 'sel' : ''}">${String(i + 1).padStart(2, ' ')}. &nbsp;<b>${e.n}</b> &nbsp; ${mode === 'trial' ? fmtT(e.v) : e.v.toLocaleString()} <span class="al">${e.d}</span></div>`).join('');
}
let entry = null;     // {v, letters, pos}
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
function startEntry(v) {
  const prev = (localStorage.getItem('ctr_initials') || 'AAA').padEnd(3, 'A').slice(0, 3);
  entry = { v, letters: prev.split(''), pos: 0 }; state = 'entry'; renderEntry();
}
function renderEntry() {
  $('songs').innerHTML = `<div class="song sel" style="text-align:center;font-size:22px;padding:18px">NEW ${mode === 'trial' ? 'BEST TIME ' + fmtT(entry.v) : 'HIGH SCORE ' + entry.v.toLocaleString()} — enter your initials</div>` +
    `<div style="text-align:center;font-size:54px;letter-spacing:18px;padding:16px">${entry.letters.map((c, i) => i === entry.pos ? `<u style="color:#3dffd2">${c === ' ' ? '_' : c}</u>` : (c === ' ' ? '_' : c)).join('')}</div>`;
  $('msg').innerHTML = '<span style="font-size:14px">D-pad up/down = letter · left/right = move · START = save · or just type</span>';
}
function stepEntry(inp, typed) {
  const L = entry.letters;
  if (typed) { L[entry.pos] = typed; entry.pos = Math.min(2, entry.pos + 1); }
  if (inp.up) L[entry.pos] = ABC[(ABC.indexOf(L[entry.pos]) + 1) % ABC.length];
  if (inp.down) L[entry.pos] = ABC[(ABC.indexOf(L[entry.pos]) - 1 + ABC.length) % ABC.length];
  if (inp.left) entry.pos = Math.max(0, entry.pos - 1);
  if (inp.right) entry.pos = Math.min(2, entry.pos + 1);
  if (inp.ok) {
    const name = L.join('').trim() || '???', Lb = lbAdd(name, entry.v);
    const idx = Lb.findIndex(e => e.n === name && e.v === entry.v);
    state = 'over'; entry = null;
    $('songs').innerHTML = `<div class="song" style="text-align:center;opacity:.8">${curSong.title} — ${mode === 'trial' ? 'fastest times' : 'high scores'}</div>` + lbTable(Lb, idx);
    $('msg').innerHTML = `saved — START = ${songs[sel] !== curSong ? 'next level: ' + songs[sel].title : 'race again'} · D-pad = pick another song or mode`;
    showBoardUntil = perfNow() + 1e9;
    return;
  }
  renderEntry();
}
let showBoardUntil = 0, lastTyped = '';
addEventListener('keydown', e => { if (state === 'entry' && /^[a-zA-Z0-9]$/.test(e.key)) lastTyped = e.key.toUpperCase(); });

function finish(complete, why) {
  if (FILM) { state = 'over'; return; }
  fx('silence');
  if (REC) saveReplay(complete, why);
  state = 'over';
  if (complete && st.brokeAt == null && mode !== 'trial' && !st.dead) {   // song ran out before you reached the end wall: your place right now counts
    st.brokeAt = -1; st.finishPos = st.pos; st.finishLevel = campLevel;
    fx(st.pos <= 3 ? 'podium' : 'missed'); say(`You finished ${ORD_WORD[st.pos]}${st.pos <= 3 ? '. Top three!' : '. Not top three.'}`);
    const p = st.pos; banner.innerHTML = finishHTML(p, p <= 3); banner.style.color = '#fff';
  }
  okLock = perfNow() + 3.5;            // ignore A / START for 3 s so a held boost or fire can't skip the results
  if (st.brokeAt != null) { banner.style.top = '20%'; banner.style.zIndex = 60; banner.style.opacity = 1; } else banner.style.opacity = 0;
  if (mode === 'campaign') { campaignResult(complete, why); return; }
  adsRaceDone();
  const place = st.finishPos || st.pos, passed = complete && st.brokeAt != null && (mode === 'trial' || place <= 3);   // top 3 to move on, in every mode
  if (passed) { const i = songs.indexOf(curSong); if (i >= 0) sel = (i + 1) % songs.length; }
  if (srcNode && (!complete || mode === 'trial')) try { srcNode.stop(); } catch (e) {}
  $('menu').classList.remove('hidden'); renderMenu();
  const nxt = passed ? songs[sel] : null, ord = `${place}${['st', 'nd', 'rd'][place - 1] || 'th'}`;
  const tail = nxt ? `<br><span style="font-size:14px;opacity:.8">LEVEL CLEAR in ${ord} — START = next level: ${nxt.title} · D-pad = pick another song or mode</span>`
             : complete && st.brokeAt != null ? `<br><span style="font-size:14px;opacity:.8">finished ${ord} — top 3 to clear the level · START = try again</span>`
                   : `<br><span style="font-size:14px;opacity:.8">START / Enter = race again · D-pad = pick another song or mode</span>`;
  if (mode === 'trial') {
    if (complete) {
      const t = st.finishT, prev = +(localStorage.getItem(bestKey()) || 0), rec = !prev || t < prev;
      if (rec) { localStorage.setItem(bestKey(), t); try { localStorage.setItem(ghostKey(), JSON.stringify({ f: FINISH, t, d: ghostRec })); } catch (e) {} }
      const par = trialPar(), medal = ttMedal(t);
      if (medal) awardMedal(curSong, medal);
      const win = medal ? `<span style="font-size:26px;color:${TROPHY_COL[medal][0]};text-shadow:${neon(TROPHY_COL[medal][0])}">${MEDAL_ICON[medal]} YOU WIN — ${medal} MEDAL</span><br>`
                        : `<span style="font-size:24px;color:#ff6a5a">TOO SLOW — beat par ${fmtT(par)} to win (gold ${fmtT(par * 0.78)})</span><br>`;
      $('msg').innerHTML = win + `FINISH ${st.pos}${['st', 'nd', 'rd'][st.pos - 1] || 'th'} — ${fmtT(t)}${rec ? ' · NEW BEST' : ' · best ' + fmtT(prev)} · par ${fmtT(par)} · ${st.hits} hits` + tail;
      if (lbQualifies(t)) startEntry(t); else showBoard();
    } else $('msg').innerHTML = `${why || 'OUT OF ENERGY'} — did not finish (${Math.round(st.s)} / ${FINISH} m)` + tail;
    return;
  }
  const sc = Math.round(st.score), best = Math.max(sc, +(localStorage.getItem(bestKey()) || 0));
  localStorage.setItem(bestKey(), best);
  const medal = complete && st.brokeAt != null && place <= 3 ? ['GOLD', 'SILVER', 'BRONZE'][place - 1] : null;
  if (medal) awardMedal(curSong, medal);
  const win = medal ? `<span style="font-size:26px;color:${TROPHY_COL[medal][0]};text-shadow:${neon(TROPHY_COL[medal][0])}">${MEDAL_ICON[medal]} YOU WIN — ${medal} MEDAL</span><br>`
                    : `<span style="font-size:24px;color:#ff6a5a">${complete ? 'NO MEDAL — finish in the top 3 to win' : 'WRECKED — survive to the end in the top 3 to win'}</span><br>`;
  $('msg').innerHTML = win + `${complete ? 'TRACK COMPLETE' : 'OUT OF ENERGY'} — score ${sc} (best ${best}) · ${st.pickups} cubes · ${st.hits} hits` + tail;
  if (sc > 0 && lbQualifies(sc)) startEntry(sc); else showBoard();
}
function adBonusTake() { const b = typeof adBonus === 'number' && state === 'loading' ? adBonus : 0; if (b) adBonus = 0; return b; }
// ---- ADS (only in the Android app, which provides window.CTRAds; the browser version has none)
// · a full-screen ad between races: never mid-race, after every finished race from the first one (at most one
//   per 90 s), and only once the results have been shown and the menu is back
// · a rewarded ad you choose: after failing a campaign level, watch one for +2 spare ships on the retry
const ADS = window.CTRAds || null;
var adRaces = 0, adLastT = Date.now(), adBonus = 0;   // var: resetState may read adBonus before this line runs
function adsRaceDone() { adRaces++; }
function maybeInterstitial() {
  const test = (() => { try { return !!(ADS && ADS.isTestBuild && ADS.isTestBuild()); } catch (e) { return false; } })();   // test builds: an ad after every race
  if (!ADS || adsGone() || adRaces < 1 || Date.now() - adLastT < (test ? 0 : 90000)) return;   // release: after every race, at most one per 90 s
  try { if (ADS.showInterstitial()) { adRaces = 0; adLastT = Date.now(); } } catch (e) {}
}
const rewardedReady = () => { try { return !!(ADS && ADS.rewardedReady()); } catch (e) { return false; } };
function offerRewarded() {
  if (!rewardedReady() || adBonus) return '';
  return `<br><span id="adBtn" style="display:inline-block;margin-top:10px;padding:8px 16px;border:2px solid #ffd23d;border-radius:8px;color:#ffd23d;font-size:16px;text-shadow:0 0 8px #ffd23d;pointer-events:auto;cursor:pointer">▶ WATCH AN AD: +2 SPARE SHIPS ON YOUR RETRY <span style="opacity:.7">(X)</span></span>`;
}
// small banner along the bottom of the title menu and the pause screen only (never during a race)
let bannerOn = false;
function updateBanner() {
  const want = !!ADS && !adsGone() && optsOpen && (screen === 'main' || screen === 'pause');
  if (want === bannerOn) return;
  bannerOn = want; optsEl.style.paddingBottom = want ? '58px' : '';
  try { ADS.banner && ADS.banner(want); } catch (e) {}
}
function watchRewarded() { if (rewardedReady()) try { ADS.showRewarded(); } catch (e) {} }
window.onAdReward = () => { adBonus = 2; fx('upgrade', 4, true); say('Two extra ships on your next try.'); const b = $('adBtn'); if (b) b.outerHTML = '<br><span style="color:#7dff9a;font-size:16px">+2 SPARE SHIPS READY — START = try again</span>'; };
window.onAdOpen = () => { if (actx && actx.state === 'running') actx.suspend(); };
window.onAdClosed = () => { if (actx && state === 'play') actx.resume(); };
document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#adBtn')) watchRewarded(); });
function campaignResult(complete, why) {
  adsRaceDone();
  if (srcNode) try { srcNode.stop(); } catch (e) {}
  $('menu').classList.remove('hidden');
  const place = st.finishPos || st.pos, ord = (p) => `${p}${['st', 'nd', 'rd'][p - 1] || 'th'}`;
  let msg;
  if (complete && st.brokeAt != null && place <= 3) {
    const was = campDone(); if (campLevel + 1 > was) localStorage.setItem(campKey(), campLevel + 1);
    const cup = cupLoad(), hadAll = campLevels.every((_, i) => cup[i]), before = cupPoints(cup);
    cup[campLevel] = cup[campLevel] ? Math.min(cup[campLevel], place) : place; localStorage.setItem(cupKey(), JSON.stringify(cup));
    const cupDone = campLevels.every((_, i) => cup[i]);
    // ceremony when the cup is first completed, after the last level, or whenever a replay raises a finished cup's points
    if (cupDone && (!hadAll || campLevel + 1 >= campLevels.length || cupPoints(cup) > before)) {      // every level cleared: trophy ceremony
      const pts = cupPoints(cup), kind = trophyFor(pts), old = localStorage.getItem(trophyKey());
      if (!old || trophyRank[kind] > trophyRank[old]) localStorage.setItem(trophyKey(), kind);
      showTrophy(cup, pts, kind);
    }
    if (campLevel + 1 >= campLevels.length) msg = `★ YOU BEAT THE GAME ★ — level ${campLevel + 1} cleared in ${ord(place)} · score ${Math.round(st.score).toLocaleString()}<br><span style="font-size:14px;opacity:.8">every level cleared · START = play it again</span>`;
    else { msg = `LEVEL ${campLevel + 1} CLEARED — ${ord(place)} place · score ${Math.round(st.score).toLocaleString()}<br><span style="font-size:14px;opacity:.8">START = level ${campLevel + 2}: ${campLevels[campLevel + 1].title}</span>`; campLevel++; }
    fx('upgrade', 4, true);
  } else if (complete && st.brokeAt != null) msg = `FINISHED ${ord(place)} — you need the top 3 to pass level ${campLevel + 1}<br><span style="font-size:14px;opacity:.8">START = try again</span>` + offerRewarded();
  else msg = `${why || 'OUT OF ENERGY'} — level ${campLevel + 1} not cleared<br><span style="font-size:14px;opacity:.8">START = try again</span>` + offerRewarded();
  renderMenu(); $('msg').innerHTML = msg;
}
function showBoard() {
  $('songs').innerHTML = `<div class="song" style="text-align:center;opacity:.8">${curSong.title} — ${mode === 'trial' ? 'fastest times' : 'high scores'}</div>` + lbTable(lbLoad());
  showBoardUntil = perfNow() + 1e9;
}
// switching apps / locking the phone mid-race pauses it (and the music) instead of racing on blind
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') togglePause(); });
function togglePause() {
  if (state === 'play') { state = 'paused'; fx('silence'); if (actx) actx.suspend(); pausedAt = perfNow(); openPause(); }
  else if (state === 'paused') resumeRace();
}
// START / Esc mid-race: RESUME · RESTART · OPTIONS (comes back here) · QUIT to the song / level / stage list · QUIT to the title
let pauseSel = 0, optsFrom = null;
const PAUSE_ITEMS = [
  { name: 'RESUME', go: () => resumeRace() },
  { name: 'RESTART RACE', go: () => { const s = curSong; quitRace(false); startSong(s); } },
  { name: 'OPTIONS', go: () => { screen = 'opts'; optsFrom = 'pause'; optSel = 0; renderOpts(); } },
  { name: () => mode === 'trial' ? 'QUIT TO STAGE SELECT' : mode === 'campaign' ? 'QUIT TO LEVEL SELECT' : 'QUIT TO SONG LIST', go: () => quitRace(false) },
  { name: 'QUIT TO TITLE MENU', go: () => quitRace(true) },
];
function openPause() { optsOpen = true; screen = 'pause'; pauseSel = 0; optsFrom = null; optsEl.style.display = 'flex'; $('menu').classList.add('hidden'); renderOpts(); }
function closePanel() { optsOpen = false; optsEl.style.display = 'none'; screen = null; optsFrom = null; saveOpts(); applyOpts(); }
function resumeRace() { closePanel(); state = 'play'; if (actx) actx.resume(); if (TEST) testT0 += perfNow() - pausedAt; $('menu').classList.add('hidden'); }
function quitRace(toTitle) {
  closePanel();
  if (srcNode) { srcNode.onended = null; try { srcNode.stop(); } catch (e) {} }
  if (actx) actx.resume();
  fx('silence'); state = 'menu'; okLock = 0; banner.style.opacity = 0; introEl.style.opacity = 0; introT = 0;
  ttEl.style.display = 'none'; splitEl.style.opacity = 0; $('msg').textContent = '';
  if (toTitle) { $('menu').classList.add('hidden'); openMain(); } else { $('menu').classList.remove('hidden'); renderMenu(); }
}
function renderPause() {
  const label = (it) => typeof it.name === 'function' ? it.name() : it.name;
  optsEl.innerHTML = `<div style="min-width:560px;padding:30px 44px;border:1px solid #ffd23d55;border-radius:10px;background:#0b0820ee;box-shadow:0 0 50px #ffd23d33;text-align:center">
    <div style="font-size:60px;font-weight:bold;margin-bottom:4px;text-shadow:${neon('#ffd23d')}">PAUSED</div>
    <div style="font-size:15px;opacity:.75;margin-bottom:20px">${curSong ? curSong.title : ''}${mode === 'campaign' ? ` · LEVEL ${campLevel + 1} · ${DIFFS[diff]}` : mode === 'trial' ? ' · TIME TRIAL' : ' · SURVIVE THE SONG'}</div>`
    + PAUSE_ITEMS.map((it, i) => `<div style="padding:9px 16px;margin:4px 0;border-radius:6px;font-size:24px;${i === pauseSel ? 'background:#ffd23d26;color:#ffd23d;text-shadow:0 0 10px #ffd23d' : ''}">${i === pauseSel ? '▶ ' : ''}${label(it)}</div>`).join('')
    + `<div style="margin-top:18px;font-size:13px;opacity:.7">D-pad: choose · A: select · START / B: resume</div></div>`;
}

let envTick = 0;
function updateEnv() {
  if (!MIRRORS || (envTick++ & 1)) return;
  // the eye sits just above the floor, under the ship: floor mirrors show the ship's underside flying over them
  const F = frame(st.s + 0.4); cubeCam.position.set(...add(F.C, mul(radial(F, st.a), RAD - 0.55)));
  cubeCam.renderTarget = envRTs[envFlip];
  cubeCam.update(renderer, scene);
  mat.uniforms.uEnv.value = envRTs[envFlip].texture;
  envFlip ^= 1;
}
// ------------------------------------------------------------------ main loop
let prevT = perfNow(), acc = 0, fpsAcc = 0, fpsN = 0, fpsShow = 0;
function loop() {
  if (!FILM) requestAnimationFrame(loop);
  frameBody();
}
function frameBody() {
  const tNow = perfNow(); let dt = Math.min(0.1, tNow - prevT); prevT = tNow;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fpsShow = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  if (state === 'setup') { stepSetup(getPad()); st.v = 26; st.s += st.v * dt; draw(tNow, dt); renderer.render(scene, camera); return; }
  updateTouch(); updateBanner();
  const inp = readInput();
  adjustWall(inp);
  if (trophyOpen) { if (perfNow() > trophyOpen && inp.ok) { trophyOpen = 0; trophyEl.style.display = 'none'; okLock = 0; banner.style.opacity = 0; $('menu').classList.remove('hidden'); } st.v = 26; st.s += st.v * dt; draw(tNow, dt); renderer.render(scene, camera); return; }
  if (optsOpen) { stepOpts(inp); if (state === 'paused') { renderer.render(scene, camera); return; } if (state === 'play') return; st.v = 26; st.s += st.v * dt; draw(tNow, dt); renderer.render(scene, camera); return; }
  if ((state === 'menu' || state === 'over') && (inp.opts || inp.back) && !okLock && state !== 'entry') { $('menu').classList.add('hidden'); openMain(); return; }
  if (okLock && state !== 'play') {     // results moment: the big neon result alone over the tunnel, then the menu comes back
    if (perfNow() < okLock) { $('menu').classList.add('hidden'); }
    else { $('menu').classList.remove('hidden'); banner.style.opacity = 0; okLock = 0; maybeInterstitial(); }
  }
  if ((state === 'menu' || state === 'over') && perfNow() < okLock) inp.ok = false;
  if ((state === 'menu' || state === 'over') && (inp.setup || (inp.padName && !inp.padStd && !BIND))) { startSetup(); return; }
  // (no pop-up setup here any more: the menu must answer the D-pad and A the moment it appears)
  if (state === 'entry') { if (perfNow() >= okLock) stepEntry(inp, lastTyped); lastTyped = ''; st.v = 26; st.s += st.v * dt; draw(tNow, dt); renderer.render(scene, camera); return; }
  if ((state === 'menu' || state === 'over') && (inp.up || inp.down || inp.left || inp.right || inp.rnd || inp.lb || inp.rb || inp.padY) && showBoardUntil) { showBoardUntil = 0; renderMenu(); }
  if (state === 'menu' || state === 'over') {
    if (inp.left || inp.right) { mode = MODES[(MODES.indexOf(mode) + (inp.right ? 1 : MODES.length - 1)) % MODES.length]; localStorage.setItem('ctr_mode', mode); $('msg').textContent = ''; renderMenu(); }
    if (mode === 'campaign') {           // campaign menu: D-pad picks among the levels you've unlocked, START plays it
      const top = Math.min(campDone(), campLevels.length - 1);
      if (inp.up || inp.down) { campLevel = clamp(campLevel + (inp.up ? -1 : 1), 0, top); renderMenu(); }
      if (inp.lb || inp.rb || inp.padY || inp.rnd) {   // L1 / R1 (or Y) pick the difficulty class
        diff = (diff + (inp.lb ? 3 : 1)) % 4; localStorage.setItem('ctr_diff', diff);
        campLevel = Math.min(campDone(), campLevels.length - 1); $('msg').textContent = ''; renderMenu();
      }
      if (inp.padX && $('adBtn')) watchRewarded();   // X = watch the rewarded ad that's on offer
      if (inp.ok) startSong(campLevels[campLevel]);
      if (!st.s && st.s !== 0) resetState();
      st.v = 26; st.s += st.v * dt; st.a = wrap(st.a + dt * 0.25); st.camA = st.a; st.dead = state === 'over' && st.dead;
      draw(tNow, dt); updateEnv(); renderer.render(scene, camera); return;
    }
    // song picking on the pad: D-pad steps (hold = scroll, speeding up), L1 / R1 = previous / next album,
    // Y = random song
    const dir = inp.upHeld ? -1 : inp.downHeld ? 1 : 0;
    if (inp.up || inp.down) { sel = (sel + (inp.up ? -1 : 1) + songs.length) % songs.length; menuHold = 0; menuRep = 0.38; renderMenu(); }
    else if (dir) {
      menuHold += dt; menuRep -= dt;
      if (menuRep <= 0) { const n = menuHold > 2.5 ? 6 : menuHold > 1.2 ? 2 : 1; sel = (sel + dir * n + songs.length) % songs.length; menuRep = menuHold > 1.2 ? 0.035 : 0.09; renderMenu(); }
    } else menuHold = 0;
    if ((inp.lb || inp.rb) && songs.length) {
      const d = inp.rb ? 1 : -1, al = songs[sel].album; let i = sel;
      for (let k = 0; k < songs.length && songs[i].album === al; k++) i = (i + d + songs.length) % songs.length;
      if (d < 0) { const al2 = songs[i].album; while (songs[(i - 1 + songs.length) % songs.length].album === al2 && i !== sel) i = (i - 1 + songs.length) % songs.length; }
      sel = i; renderMenu();
    }
    if (inp.rnd || inp.padY) { sel = Math.floor(Math.random() * songs.length); renderMenu(); }

    if (inp.ok) startSong(songs[sel]);
    if (inp.padName && state === 'menu' && !$('msg').textContent) $('msg').textContent = 'D-pad: pick a song · A / START: race' + (BIND && (!BIND.prevSong || !BIND.nextSong) ? ' · press C once to set L2 / R2 for changing songs mid-race' : '');
    // attract mode: keep flying the tunnel behind the menu
    if (!st.s && st.s !== 0) resetState();
    st.v = 26; st.s += st.v * dt; st.a = wrap(st.a + dt * 0.25); st.camA = st.a; st.dead = state === 'over' && st.dead;
    draw(tNow, dt); updateEnv(); renderer.render(scene, camera); return;
  }
  if (state === 'loading') { draw(tNow, dt); renderer.render(scene, camera); return; }
  if (inp.pause) { togglePause(); }
  if (state === 'play' && (inp.prevSong || inp.nextSong)) switchSong(inp.nextSong ? 1 : -1);
  if (state === 'paused') { renderer.render(scene, camera); return; }
  let now = songTime();
  if (TEST) { // auto-pilot for headless tests: steer toward the next obstacle's safe line
    const o = obstacles.filter(o => !o.passed).sort((a, b) => a.s - b.s)[0];
    const nx = plan.slice(planIdx).find(e => e.type === 'obs');
    const pnear = pits.find(p => p.s1 > st.s && p.s0 - st.s < 120);
    const tgt = pnear ? pnear.a : o ? o.safe + o.spin * (now - o.born + (o.s - st.s) / st.v) : nx ? nx.safe : -Math.PI / 2;
    inp.steer = qs.get('test') === 'right' ? 1 : clamp(wrap(tgt - st.a) * 3, -1, 1);
    inp.boost = Math.sin(now * 0.7) > 0.6;
    if ((st.dark > 0.2) !== st.lights) inp.lights = true;
    if (Math.floor(now * 4) % 2) inp.fire = true;
  }
  if (TICKED) {                      // fixed 120 Hz ticks on song time, one logged input per tick
    let first = true;
    while (simT + PHYS_DT <= now) {
      simT += PHYS_DT;
      if (FILM && !pendingSwitch && filmSw.length && filmSw[0].segT0 <= simT) pendingSwitch = filmSw.shift();
      if (pendingSwitch && simT >= pendingSwitch.segT0) applySwitch(pendingSwitch);
      const ti = FILM ? filmInput() : recInput(inp, first); first = false; tickN++;
      while (planIdx < plan.length && plan[planIdx].t - LEAD <= simT) spawn(plan[planIdx++], simT);
      step(ti, simT, PHYS_DT); syncAtt(simT); cullSim(simT);
      if (tickN % 120 === 0) {         // checkpoints: the film compares itself against these to prove it's the same race
        const ck = [tickN, Math.round(st.s * 1000), Math.round(st.score), Math.round(st.energy * 1000), Math.round(st.a * 1e5), obstacles.length, rivals.reduce((m, r) => m + Math.round(r.s), 0)];
        if (REC) recChecks.push(ck);
        else { const want = REPLAY.checks && REPLAY.checks.find(c => c[0] === tickN); if (want && want.join() !== ck.join()) filmDesync.push([want, ck]); }
      }
    }
    now = simT;
  } else {
    if (pendingSwitch && now >= pendingSwitch.segT0) applySwitch(pendingSwitch);
    while (planIdx < plan.length && plan[planIdx].t - LEAD <= now) spawn(plan[planIdx++], now);
    acc += dt;
    while (acc >= PHYS_DT) { step(inp, now, PHYS_DT); acc -= PHYS_DT; }
  }
  draw(now, dt);
  fx('engine', { playing: state === 'play', speed: st.v, boosting: st.boosting, burnPow: st.burnPow, superCharged: st.burnPow > 1.15, dead: st.dead }); fx('pit', st.inPit && !st.dead);
  updateEnv();
  renderer.render(scene, camera);
  if (st.dead && now - st.deadAt > 1.6) finish(false, st.fellOut ? 'FELL THROUGH A HOLE IN THE CAGE' : undefined);
  if (TEST && now > songEnd + 12 && state === 'play' && st.brokeAt == null) finish(mode !== 'trial', "TIME'S UP");
  // survive mode: the end of the song is the end of the tunnel
  if (mode !== 'trial' && FINISH > 1e8 && songEnd - now < 2.6 && state === 'play' && !st.dead && !pendingSwitch && !switching) FINISH = Math.round(st.s + st.v * Math.max(0.8, songEnd - now));
  if (state === 'play' && st.s >= FINISH && st.brokeAt == null && !st.dead) {
    st.brokeAt = now; st.finishT = now; st.finishPos = st.pos; st.finishLevel = campLevel; st.inv = 9; st.shake = 1.0; st.flash = 0.25; fx('breakThrough');
    if (mode === 'trial') {
      ghostRec.push(Math.round(now * 100), Math.round(FINISH * 10), Math.round(wrap(st.a) * 1000));
      const md = ttMedal(now), rec = !ttPrevBest || now < ttPrevBest;
      fx(md || rec ? 'podium' : 'missed');
      say(`${now.toFixed(2)} seconds.${rec ? ' New record!' : ''} ${md ? md.toLowerCase() + ' medal!' : 'No medal. Beat par to win.'}`);
    } else { fx(st.pos <= 3 ? 'podium' : 'missed'); say(`You finished ${ORD_WORD[st.pos]}${st.pos <= 3 ? '. Top three!' : '. Not top three.'}`); }
    burst(tubePoint(frame(st.s), st.a, SHIP_R), 30, 14);
    $('combo').textContent = 'BREAK THROUGH!'; $('combo').style.opacity = 1; comboTimer = 1.6;
  }
  if (st.brokeAt != null && now - st.brokeAt > 2.4 && state === 'play') finish(true);
  // HUD
  $('score').textContent = Math.round(st.score).toLocaleString();
  $('pos').textContent = mode === 'trial' ? 'SOLO' : `${st.pos}${['st', 'nd', 'rd'][st.pos - 1] || 'th'} / ${RIV_N + 1}`;
  stepTrial(now);
  raceAlert(now);
  if (mode === 'campaign') $('best').textContent = `LEVEL ${campLevel + 1} / ${campLevels.length} · ${DIFFS[diff]} · ships ${'♦'.repeat(st.lives + (st.dead ? 0 : 1))}`;
  $('pos').style.color = mode === 'campaign' ? (st.pos <= 3 ? '#7dff9a' : '#ff6a5a') : '';   // campaign: green while you'd pass
  $('gun').textContent = ['', 'SINGLE PHASER', 'DOUBLE PHASERS', 'TRIPLE PHASERS', 'QUAD PHASERS'][st.phaser];
  drawPops();
  if (mode === 'trial') { $('time').textContent = fmtT(Math.max(0, now)); $('dist').textContent = `${Math.max(0, Math.round(FINISH - st.s))} m to go`; }
  else { $('time').textContent = `${fmt(Math.max(0, now - segT0))} / ${fmt(songDur)}`; $('dist').textContent = `${Math.round(st.s)} m`; }
  $('fps').textContent = FILM ? '' : `${fpsShow} fps`;
  const pitAhead = pits.find(p => p.s0 - st.s > 0 && p.s0 - st.s < 220);
  $('speedo').textContent = st.inPit ? 'PIT  —  REPAIRING' : `SPEED ${Math.round(st.v * 6)}${st.boosting ? '  BOOST' : ''}${st.combo > 1 ? '  x' + st.combo : ''}${pitAhead ? '   ·   PIT AHEAD' : ''}${st.energy < 30 && !st.dead ? '   ·   DAMAGE' : ''}${st.lights ? '   ·   LIGHTS' : ''}`;
  if (st.open && st.s > st.open.s0 - 120 && st.s < st.open.s0 + 40) $('speedo').textContent = 'OPEN SKY — ' + SCN_THEMES[sceneryTheme].name + '  ·  mind the holes in the cage';
  if (st.lightsMsgT != null && now - st.lightsMsgT < 1.2 && now >= st.lightsMsgT) $('speedo').textContent = st.lights ? 'HEADLIGHTS ON' : 'HEADLIGHTS OFF';   // so you can see Y registered
  if (st.open && !st.dead && state === 'play') {     // a hole in the cage on your line within the next ~2 s: shout about it
    let warn = 0;
    for (let d = 8; d <= 90 && !warn; d += 4) for (const da of [0, -0.25, 0.25]) if (holeAt(st.s + d, st.a + da, false)) { warn = da === 0 ? 2 : 1; break; }
    if (warn) { $('speedo').textContent = Math.floor(tNow * 6) % 2 ? '⚠  HOLE IN THE CAGE AHEAD — STEER AROUND IT  ⚠' : '⚠  HOLE AHEAD  ⚠'; $('speedo').style.color = '#ff6a2a'; if (warn === 2) fx('holeWarn'); }
    else $('speedo').style.color = '';
  } else $('speedo').style.color = '';
  if (st.dark > 0.3 && !st.lights && !st.dead) $('speedo').textContent = (Math.floor(tNow * 3) % 2 ? 'DARK — press Y for lights' : 'DARK');
  $('energy').firstElementChild.style.width = st.energy + '%';
  $('plasma').firstElementChild.style.width = st.plasma + '%';
  const gcss = ['', '#ff3a2a', '#4aa8ff', '#c060ff', '#ffc83a'][st.phaser];   // HUD matches the bolt colour
  $('plasma').firstElementChild.style.background = st.gunLock ? '#5a1a1a' : `linear-gradient(90deg, ${gcss}, #fff0e8)`;
  $('gun').style.color = gcss;
  $('turbo').firstElementChild.style.width = (st.turbo / 2) + '%';
  $('turbo').firstElementChild.style.background = st.turboLock ? '#7a3a1a'
    : st.turbo > 100 ? `linear-gradient(90deg, #ff7a1a 0%, #ffe08a ${100 / (st.turbo / 100)}%, #7ad8ff ${100 / (st.turbo / 100)}%, #e8f6ff 100%)` : 'linear-gradient(90deg, #ff7a1a, #ffe08a)';
  if (st.turbo > 150 && !st.boosting && !st.dead && !(st.dark > 0.3 && !st.lights)) $('speedo').textContent += '   ·   SUPERCHARGED';
  if (st.turboLock && !st.dead && !(st.dark > 0.3 && !st.lights)) $('speedo').textContent = 'TURBO RECHARGING';
  $('flash').style.opacity = st.flash * 0.35;
  comboTimer -= dt; if (comboTimer < 0) $('combo').style.opacity = 0;
}
// ------------------------------------------------------------------ replays
let recChecks = [], filmDesync = []; window.filmDesync = filmDesync;
let simT = 0, tickN = 0, recLog = [], recRun = null, recSeed = 0, REPLAY = null, filmRun = 0, filmIdx = 0;
const BITS = ['boost', 'brake', 'dashL', 'dashR', 'lights', 'fire', 'fireHeld'];
function recInput(inp, first) {      // edges (dash, lights, fire) only on the first tick of a frame
  const steer = Math.round(inp.steer * 1000) / 1000;
  let bits = 0; BITS.forEach((k, i) => { if (inp[k] && (first || i < 2 || k === 'fireHeld')) bits |= 1 << i; });
  if (recRun && recRun[1] === steer && recRun[2] === bits) recRun[0]++; else { recRun = [1, steer, bits]; recLog.push(recRun); }
  return unpackInput(steer, bits);
}
function unpackInput(steer, bits) { const o = { steer }; BITS.forEach((k, i) => { o[k] = !!(bits & (1 << i)); }); return o; }
function filmInput() {
  const L = REPLAY.inputs;
  while (filmIdx < L.length && filmRun >= L[filmIdx][0]) { filmRun = 0; filmIdx++; }
  if (filmIdx >= L.length) return unpackInput(0, 0);
  filmRun++; return unpackInput(L[filmIdx][1], L[filmIdx][2]);
}
function songMeta() { return { dur: songDur, onsets: onsets.length, plan: plan.length, planSum: Math.round(plan.reduce((m, e) => m + e.t * 1000, 0)) }; }
function saveReplay(complete, why) {
  if (!curSong || !tickN) return;
  const rp = { v: 1, song: { path: curSong.path, title: curSong.title, album: curSong.album }, mode, level: campLevel, seed: recSeed, mirrors: MIRRORS, wall: WALL,
    ticks: tickN, endT: simT, sr: actx ? actx.sampleRate : null, meta: songMeta(), complete: !!complete, why: why || '', score: Math.round(st.score), finishT: st.finishT || null,
    date: new Date().toISOString(), checks: recChecks, switches: recSwitches, inputs: recLog };
  const txt = JSON.stringify(rp);
  try { localStorage.setItem('ctr_last_replay', txt); } catch (e) {}
  fetch('replay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: txt })
    .then(r => r.ok ? r.text() : Promise.reject(r.status)).then(n => { $('msg').innerHTML += `<br><span style="font-size:13px;opacity:.7">replay saved: ${n}</span>`; })
    .catch(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
      a.download = `replay_${Date.now()}.json`; a.click(); });
}
resetState();
if (FILM) {
  REPLAY = await (await fetch(FILM)).json();
  mode = REPLAY.mode; campLevel = REPLAY.level || 0; MIRRORS = REPLAY.mirrors; WALL = REPLAY.wall; mat.uniforms.uWall.value = WALL;
  const song = songs.find(x => x.path === REPLAY.song.path) || allSongs.find(x => x.path === REPLAY.song.path) || REPLAY.song;
  vClock = 1000; await startSong(song);
  for (const w of REPLAY.switches || []) {     // decode every song the race switched to, up front
    const sg = songs.find(x => x.path === w.path) || allSongs.find(x => x.path === w.path) || w;
    filmSw.push(Object.assign({ segT0: w.segT0 }, await loadSongData(sg)));
  }
  // film.mjs calls this once per output frame: advance the virtual clock 1/60 s, simulate, render
  window.filmFrame = () => { vClock += 1 / 60; filmT += 1 / 60; frameBody(); return { t: filmT, done: state !== 'play' || filmT > REPLAY.endT + 0.05 }; };
  window.filmReady = true;
} else {
  if (TEST) startSong(songs[sel]);
  loop();
}
window.__ctr = { pits, shipCubes: () => st.att.filter(Boolean).length, rightIsRight: () => { const F = frame(st.s); const p0 = new THREE.Vector3(...tubePoint(F, st.a, SHIP_R)).project(camera), p1 = new THREE.Vector3(...tubePoint(F, st.a + 0.3, SHIP_R)).project(camera); return p1.x > p0.x; }, shipNDC: () => { const F = frame(st.s); const p = new THREE.Vector3(...tubePoint(F, st.a, SHIP_R)).project(camera); return [p.x, p.y]; }, st, get state() { return state; }, dbg: () => ({ sr: actx && actx.sampleRate, meta: songMeta(), want: REPLAY && REPLAY.meta, wantSr: REPLAY && REPLAY.sr }), finish: () => finish(false, 'test'), obstacles, plan: () => plan };
