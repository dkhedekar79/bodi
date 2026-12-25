// The landing page film: one camera flight through an Arctic valley, driven by scroll.
// Build: node film/build.mjs  ->  bodi-site/film/film.js. Time `t` is measured in screens scrolled.
import { WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, Group, Mesh, Vector3, Quaternion, Euler, Matrix4, MeshBasicMaterial, MeshStandardMaterial, MeshPhysicalMaterial, ShadowMaterial,
  DirectionalLight, HemisphereLight, TextureLoader, SRGBColorSpace, CanvasTexture, PlaneGeometry, BoxGeometry, TorusGeometry, SphereGeometry, CylinderGeometry, CatmullRomCurve3,
  ExtrudeGeometry, ShapePath, Shape, ShapeGeometry, InstancedMesh, BufferGeometry, BufferAttribute, Points, ShaderMaterial, DoubleSide, BackSide, MirroredRepeatWrapping, RepeatWrapping, PMREMGenerator, NeutralToneMapping, PCFShadowMap } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bodiKit } from './bodi.js';
import { landMaterial, tiling, LAND_MAPS } from './land.js';
import { makeLake } from './lake.js';
import SIZES from './cards.json';
import DIGITS from './digits.json';
import { SUMMIT } from './world.json';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a)), sm = (k) => k * k * (3 - 2 * k), ss = (t, a, b) => sm(seg(t, a, b));
const back = (k) => { const c = 1.35; return k <= 0 ? 0 : k >= 1 ? 1 : 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
const outE = (k) => 1 - (1 - k) ** 3, inE = (k) => k ** 3;

const base = document.currentScript?.src || import.meta.url, url = (p) => new URL(p, base).href + new URL(base).search;

// ---------- stations: places along the valley, each with its own local axes (camera looks down local -z) ----------
const cx = (z) => 16 * Math.sin(z / 95);
function station(z, o) {
  const g = new Group(), dx = -(16 / 95) * Math.cos(z / 95);
  if (o) g.position.set(o.x, o.y, o.z); else { g.position.set(cx(z), 0, z); g.rotation.y = Math.atan2(-dx, 1); }
  g.updateMatrixWorld(); return g;
}
const S = { hero: station(0), tabs: station(-62), work: station(-132), ring: station(-204), drift: station(-272), ice: station(-338), mem: station(-408), plan: station(-443), stake: station(-478), crew: station(-505), top: station(0, SUMMIT) };

// ---------- camera path: [t, station, camera, looks at, roll (turns), subject shift x, y (wide), shift x, y (tall)] ----------
const CAM = [
  [0, 'hero', [0, 1.5, 11], [0, 2.72, 3.5], 0, 0, 0],
  [.55, 'hero', [0, 2.1, 9.8], [0, 2.7, 2], 0, 0, 0],
  [1.0, 'hero', [1.5, 5.5, -14], [0, 5, -34], -.06, 0, 0],
  [1.3, 'tabs', [0, 5, 22], [0, 4.4, 0], .5, .2, .2],
  [1.75, 'tabs', [0, 4.6, 8], [0, 4.4, -10], 1, .2, .2],
  [2.35, 'tabs', [0, 4.6, -10], [0, 4.6, -30], 1, .2, .2],
  [2.75, 'work', [-5, 7, 22], [0, 3.6, 0], 1.07, .1, 0],
  [3.15, 'work', [-1.4, 3.5, 12.2], [0, 3.3, 0], 1, .165, .16],
  [4.15, 'work', [1.6, 3.4, 11.4], [0, 3.3, 0], 1, .165, .16],
  [4.65, 'ring', [7, 8.5, 22], [0, 3.8, 0], .93, 0, 0],
  [5.0, 'ring', [1.8, 3.7, 11.5], [0, 3.6, 0], 1, -.2, .16],
  [5.85, 'ring', [-.6, 3.6, 10], [0, 3.6, 0], 1, -.2, .16],
  [6.12, 'ring', [0, 3.6, 4], [0, 3.6, -14], 1, 0, 0],
  [6.38, 'ring', [0, 4.2, -14], [0, 5, -36], 1.5, 0, 0],
  [6.8, 'drift', [4, 5.5, 20], [0, 3.6, 0], 2.04, .08, 0],
  [7.15, 'drift', [1.7, 3.6, 12.2], [0, 3.4, 0], 2, .175, .16],
  [8.25, 'drift', [-1.3, 3.5, 11.6], [0, 3.4, 0], 2, .175, .16],
  [8.75, 'ice', [-6, 7, 20], [0, 2.4, 0], 1.94, 0, 0],
  [9.15, 'ice', [-1.4, 2.6, 11], [0, 3.15, 0], 2, 0, 0],
  [10.05, 'ice', [1.3, 2.7, 10.2], [0, 3.15, 0], 2, 0, 0],
  [10.5, 'mem', [3, 6, 24], [0, 4.4, 0], 2.06, 0, 0],
  // the memory scene orbits; its keys are filled in below
  [13.2, 'plan', [-3.5, 13.5, 13.5], [0, 1, -.6], 2, 0, 0],
  [13.9, 'plan', [2.4, 10.5, 11.5], [.5, 1.2, -.3], 2, 0, 0],
  [14.3, 'stake', [-5, 7, 20], [0, 3, 0], 2.04, .1, 0],
  [14.7, 'stake', [-1.4, 3.3, 12.6], [0, 2.62, 0], 2, .175, .16],
  [15.8, 'stake', [1.4, 3.1, 12], [0, 2.62, 0], 2, .175, .16],
  [16.12, 'crew', [6, 7.5, 21], [0, 2.4, 0], 1.95, 0, 0],
  [16.5, 'crew', [-1.6, 2.7, 11.6], [0, 3.0, 0], 2, 0, 0],
  [17.35, 'crew', [1.4, 2.9, 10.8], [0, 3.0, 0], 2, 0, 0],
  [17.66, 'crew', [2, 10, 9], [0, 34, -50], 1.95, 0, 0],
  [18.1, 'top', [-10, -9, 36], [0, 1.5, 0], 2.04, 0, 0],
  [18.55, 'top', [-1.6, 1.0, 9.6], [0, 2.35, 0], 2, 0, 0],
  [19.5, 'top', [1.6, 1.3, 9.2], [0, 2.4, 0], 2, 0, 0],
  [20.6, 'top', [6, 9, 13], [2, 12, -30], 2, 0, 0],
  [25.4, 'top', [18, 20, -10], [10, 22, -80], 2, 0, 0],
];
const ORBIT0 = 10.95, ORBIT1 = 12.55, orbit = [];
for (let i = 0; i <= 10; i++) { const k = i / 10, a = -k * Math.PI * 2, r = 9.6; orbit.push([mix(ORBIT0, ORBIT1, k), 'mem', [Math.sin(a) * r, 3.4 + k * 2.4, Math.cos(a) * r], [0, 3.2 + k * 2.6, 0], 2, .2, .15]); }
CAM.splice(CAM.findIndex((k) => k[0] === 13.2), 0, ...orbit);
const v = new Vector3(), v2 = new Vector3(), q = new Quaternion(), q2 = new Quaternion(), e = new Euler(), m4 = new Matrix4();
const KT = CAM.map((k) => k[0]);
const KV = CAM.map((k) => { const a = v.fromArray(k[2]).applyMatrix4(S[k[1]].matrixWorld).toArray(), b = v.fromArray(k[3]).applyMatrix4(S[k[1]].matrixWorld).toArray(); return [...a, ...b, k[4], k[5], k[6]]; });
// smooth curve through the keys that never overshoots
const KM = KV.map((val, i) => val.map((_, c) => {
  if (!i || i === KV.length - 1) return 0;
  const h0 = KT[i] - KT[i - 1], h1 = KT[i + 1] - KT[i], d0 = (KV[i][c] - KV[i - 1][c]) / h0, d1 = (KV[i + 1][c] - KV[i][c]) / h1;
  if (KT[i] > ORBIT0 && KT[i] < ORBIT1) return (d0 + d1) / 2;
  return d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
}));
const cur = new Array(9);
function camAt(t) {
  t = clamp(t, KT[0], KT.at(-1)); let i = 0; while (i < KT.length - 2 && t > KT[i + 1]) i++;
  const h = KT[i + 1] - KT[i], k = (t - KT[i]) / h, k2 = k * k, k3 = k2 * k;
  for (let c = 0; c < 9; c++) cur[c] = (2 * k3 - 3 * k2 + 1) * KV[i][c] + (k3 - 2 * k2 + k) * h * KM[i][c] + (-2 * k3 + 3 * k2) * KV[i + 1][c] + (k3 - k2) * h * KM[i + 1][c];
  return cur;
}

// ---------- Bodi: [t, frame ('cam' or a station), position, turn (pitch, yaw, roll in turns), size, pose] ----------
// pose: w wings out (0 down, 1 straight out), f feet back, h head pitch, y head yaw, j joy
const P = { stand: { w: .06, f: 0, h: 0, y: 0, j: 0 }, fly: { w: 1.0, f: 1, h: -.62, y: 0, j: 0 }, tuck: { w: .1, f: 1, h: -.5, y: 0, j: 0 }, joy: { w: 1.55, f: 0, h: -.1, y: 0, j: 1 }, sit: { w: .32, f: -.6, h: .16, y: 0, j: 0 }, point: { w: .75, f: 0, h: 0, y: .35, j: 0 }, cross: { w: .16, f: 0, h: .1, y: 0, j: 0 } };
const YOU = 1.06, CREW = [['p1', -3.18, .72], ['p2', -1.06, 1.38], ['p3', 3.18, .98]]; // friends on the podium: score plate, x, height
const BODI = [
  [0, 'hero', [0, 'g', 3.5], [0, 0, 0], 1.16, P.stand],
  [.3, 'hero', [0, 'g', 3.5], [0, 0, 0], 1.16, P.stand],
  [.42, 'hero', [0, 'g', 3.5], [.03, 0, 0], 1.16, { ...P.tuck, w: .5, f: 0, h: .1 }],
  [.62, 'hero', [.3, 1.9, 1.2], [-.04, .08, .04], 1.1, P.joy],
  [.86, 'cam', [1.7, .1, -7], [.17, .43, .12], 1, P.fly],
  [1.2, 'cam', [-.3, .3, -8], [.17, .57, -.9], 1, P.fly],
  [1.6, 'cam', [1.2, -.6, -7.4], [.17, .43, -1.1], 1, P.fly],
  [2.0, 'cam', [0, .1, -7.4], [.17, .57, -.92], 1, P.fly],
  [2.4, 'cam', [.6, -.5, -8.5], [.2, .52, -2], 1, P.fly],
  [2.75, 'work', [-6, 6, 6], [.14, .78, -2.1], 1.1, P.fly],
  [3.05, 'work', [-2.45, 1.15, 2.4], [0, .93, -2], 1.05, P.point],
  [4.05, 'work', [-2.45, 1.15, 2.4], [0, .95, -2], 1.05, P.point],
  [4.4, 'cam', [1.8, .3, -7.5], [.18, 1.45, -2.1], 1, P.fly],
  [4.75, 'ring', [4, 7, 5], [.1, 1.2, -2], 1.05, P.fly],
  [4.98, 'ring', [0, 1.14, .1], [0, 1.0, -2], 1.12, P.sit],
  [5.72, 'ring', [0, 1.14, .1], [0, 1.0, -2], 1.12, P.sit],
  [5.86, 'ring', [0, 2.6, .3], [-.03, 1, -2], 1.12, P.joy],
  [6.1, 'cam', [0, -.5, -7.5], [.2, 1.5, -2], 1, P.fly],
  [6.5, 'cam', [1.2, -.3, -8], [.2, 1.5, -3], 1, P.fly],
  [6.95, 'drift', [-8, 5, 4], [.12, 1.75, -3], 1, P.fly],
  [7.22, 'drift', [-2.85, 1.5, 2.5], [0, 1.9, -3], 1.05, P.point],
  [7.6, 'drift', [-2.85, 1.5, 2.5], [0, 1.93, -3], 1.05, P.point],
  [7.74, 'drift', [-2.5, 2.2, 2.2], [.1, 1.8, -3], 1.05, { ...P.fly, w: 1.2 }],
  [7.95, 'drift', [-2.85, 1.5, 2.5], [0, 1.95, -3], 1.05, { ...P.joy, w: .5 }],
  [8.3, 'drift', [-2.85, 1.5, 2.5], [0, 1.95, -3], 1.05, P.stand],
  [8.6, 'cam', [-1.4, .4, -7], [.18, 2.5, -3.1], 1, P.fly],
  [9.05, 'ice', [0, 5.6, 2], [0, 2.1, -3], 1, { ...P.joy, j: 0 }],
  [9.4, 'ice', [0, 'i', .3], [0, 2, -3], 1.05, P.cross],
  [10.1, 'ice', [0, 'i', .3], [0, 2, -3], 1.05, P.cross],
  [10.5, 'cam', [1.2, .2, -8], [.18, 2.5, -3], 1, P.fly],
  [10.9, 'mem', [0, 3.3, 0], [0, 3, -3], 1.25, { ...P.joy, w: .9, j: 0 }],
  [12.6, 'mem', [0, 6.0, 0], [0, 2, -3], 1.25, { ...P.joy, w: .9 }],
  [12.95, 'cam', [-1.6, .5, -8], [.18, 2.5, -3], 1, P.fly],
  [13.3, 'plan', [3, 6, 2], [.05, 2.1, -3], 1.1, { ...P.fly, h: .2 }],
  [13.46, 'plan', [.1, 'p', 2.7], [0, 2, -3], 1.1, { ...P.stand, h: -.2 }],
  [13.92, 'plan', [.1, 'p', 2.7], [0, 2, -3], 1.1, { ...P.stand, h: -.2 }],
  [14.2, 'cam', [1.4, .2, -8], [.18, 2.5, -3], 1, P.fly],
  [14.6, 'stake', [-6, 5, 5], [.1, 2.8, -3], 1.05, P.fly],
  [14.86, 'stake', [-2.6, 'k', 2.4], [0, 2.93, -3], 1.05, P.stand],
  [15.42, 'stake', [-2.6, 'k', 2.4], [0, 2.95, -3], 1.05, P.cross],
  [15.58, 'stake', [-2.6, 1.0, 2.4], [0, 2.97, -3], 1.05, P.joy],
  [15.72, 'stake', [-2.6, 'k', 2.4], [0, 2.95, -3], 1.05, { ...P.joy, w: .5 }],
  [15.86, 'stake', [-2.6, 'k', 2.4], [0, 2.95, -3], 1.05, P.stand],
  [16.15, 'cam', [1.4, .3, -8], [.18, 2.5, -3], 1, P.fly],
  [16.5, 'crew', [YOU, 'c', .1], [0, 3, -3], .84, { ...P.stand, w: .3 }],
  [16.85, 'crew', [YOU, 'c', .1], [0, 3, -3], .84, P.stand],
  [17.12, 'crew', [YOU, 'c', .1], [0, 3, -3], .84, P.joy],
  [17.38, 'crew', [YOU, 'c', .1], [0, 3, -3], .84, P.joy],
  [17.6, 'cam', [.8, -.5, -8], [.12, 2.5, -3], 1, P.fly],
  [18, 'cam', [-1.2, -.9, -8.5], [.1, 2.5, -4], 1, P.fly],
  [18.38, 'top', [0, 2.4, 1], [0, 3, -4], 1.15, P.joy],
  [18.52, 'top', [0, 's', 0], [0, 3, -4], 1.15, { ...P.joy, w: 1.2 }],
  [18.9, 'top', [0, 's', 0], [0, 3, -4], 1.15, P.stand],
  [19.7, 'top', [0, 's', 0], [0, 3, -4], 1.15, P.stand],
  [20.1, 'top', [2.6, 4.6, 2], [-.05, 3.2, -4], 1.1, P.joy],
  [20.5, 'cam', [5.2, 2.2, -10], [.16, 3.4, -4.1], .9, P.fly],
  [22, 'cam', [5.0, -1.4, -10], [.16, 3.45, -5], .9, P.fly],
  [23.4, 'cam', [-5.0, -.6, -10], [.16, 3.6, -5.4], .9, P.fly],
  [24.4, 'cam', [-4.9, 1.2, -10], [.16, 3.6, -6], .9, P.fly],
  [25.4, 'cam', [2.8, -1.6, -8], [0, 3, -6], .9, P.stand],
];
// other Bodis crossing the frame, in camera space: [t0, t1, from, to, spins]
const FLOCK = [
  [-1, 0.75, [-16, -5, -30], [16, -4.6, -32], .3], [0.35, 1, [7, 5, -26], [-9, -1, -5], 1], [0.55, 1.1, [-8, -3, -12], [7, 3, -18], -1.2],
  [1.15, 1.8, [1, 7, -24], [4.5, -4.5, -6], 1], [2, 2.65, [0, 6, -26], [6, -2, -7], -1], [2.45, 3, [8, 3, -30], [-7, 2.5, -9], 1], [2.55, 2.95, [-7, -3, -8], [8, 4, -26], 1.5],
  [4.1, 4.65, [-8, 3, -24], [6, -4, -5], 1], [4.25, 4.85, [8, 4, -30], [-9, 3, -14], -1], [6.05, 6.75, [-6, -3.5, -9], [7, 5, -26], 1], [6.2, 6.8, [6, -3, -8], [-7, 3, -24], -1.4], [6.4, 7, [2, 5, -28], [-6, -4, -5], 1],
  [8.2, 8.8, [7, 4, -26], [-8, -2, -6], 1], [8.35, 8.95, [-8, 4, -22], [7, 4, -30], 1], [10, 10.7, [-8, 3, -26], [7, -3, -6], -1], [10.2, 10.9, [8, 4, -30], [-8, 2, -14], 1.3],
  [12.6, 13.2, [-8, 4, -26], [8, -3, -7], 1], [12.75, 13.35, [8, 5, -26], [-8, 0, -12], -1], [17.42, 18, [-7, -4, -9], [8, 0, -26], 1.5], [17.68, 18.2, [7, -4, -8], [-7, -1, -28], -1.5], [17.75, 18.35, [-3, -5, -10], [9, -1, -30], 1],
  [19.7, 20.5, [-9, 3, -20], [9, 1, -14], .6], [22.4, 24, [-10, -2, -18], [10, 4, -26], .8], [23.4, 25.4, [9, 4, -24], [-9, 3, -20], -.5],
];

const LOOK = [ // [t, sky and haze, how far you can see]
  [0, '#BED5EE', 230], [1.2, '#BED5EE', 170], [2, '#B4CAE2', 120], [3.1, '#C6DAF0', 128], [4.1, '#C6DAF0', 128], [4.9, '#AFC8E4', 170], [6.3, '#BED5EE', 180], [7.2, '#C4D9F0', 180], [9.2, '#A9C4E2', 160], [10.9, '#C6DAF0', 92], [12.5, '#C6DAF0', 92], [13.4, '#C6DAF0', 170], [14.8, '#C6DAF0', 88], [15.9, '#C6DAF0', 88], [16.35, '#C8DCF2', 56], [17.3, '#C8DCF2', 56], [18, '#BFD6F0', 260], [18.6, '#B7D1EF', 420], [25.4, '#B7D1EF', 460]];

export async function start(canvas, { onReady, still } = {}) {
  const small = () => innerWidth < 700;
  // an opaque canvas: the edges of the down write partial alpha, which must not let the page show through
  const renderer = new WebGLRenderer({ canvas, context: canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!still }) });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.06; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  // never draw more than about two million pixels, however sharp the screen is
  let dpr = Math.min(devicePixelRatio || 1, small() ? 1.6 : 1.75);
  const ratio = () => Math.min(dpr, Math.sqrt(2.0e6 / (W * H)));
  const scene = new Scene(), camera = new PerspectiveCamera(38, 1, .1, 1400), world = new Group(); scene.add(world); scene.add(camera); camera.layers.enable(1);
  const sky = new Color('#BED5EE'); scene.background = sky; scene.fog = new Fog(sky, 20, 230);
  for (const k in S) world.add(S[k]);

  // soft studio light: white panels in a pale blue room, turned into reflections once
  { const room = new Scene(); const wall = new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: '#8FB0D6', side: BackSide })); room.add(wall);
    const panel = (x, y, z, w, h, i) => { const p = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(i, i, i * 1.04), side: DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p); };
    panel(-7, 6, 5, 7, 7, 5); panel(8, 3, 3, 3, 9, 3.2); panel(0, 9, -2, 9, 5, 3); panel(3, 2, -9, 9, 4, 2.4);
    const pm = new PMREMGenerator(renderer); scene.environment = pm.fromScene(room, .03).texture; scene.environmentIntensity = .72; pm.dispose(); }
  scene.add(new HemisphereLight('#F4F9FF', '#A9C3E2', .9));
  const sun = new DirectionalLight('#FFF6EA', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(768, 768); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 40 }); scene.add(sun, sun.target);

  // a cool light from behind, which draws a line around him
  const rim = new DirectionalLight('#CFE3FF', 1.5); rim.target = sun.target; scene.add(rim);

  // ---------- load ----------
  const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tl = new TextureLoader(), glb = (f) => gl.loadAsync(url(f));
  const tex = async (f, wrap) => { const x = await tl.loadAsync(url(f)); x.colorSpace = SRGBColorSpace; x.anisotropy = 8; if (wrap) x.wrapS = MirroredRepeatWrapping; return x; };
  const [bodiG, terrG, farT, cloudT, bankT, iceT, ...landT] = await Promise.all([glb('bodi.glb'), glb('terrain.glb'), tex('range.webp', true), tex('cloud.webp'), tex('bank.webp'), tex('ice.webp'), ...LAND_MAPS.map((f) => tex(small() ? f.replace(/^(land_\w+)/, '$1_s') : f))]);

  // ---------- land ----------
  const land = terrG.scene, landM = landMaterial(landT, small()); landM.userData.u.mist.value = 1; land.traverse((o) => { if (o.isMesh) o.material = landM; }); tiling(iceT);
  world.add(land); land.updateMatrixWorld(true);
  // unpack the ground into plain metres, and press it flat where a frozen lake lies: [station, x, z, radius, from t, to t, how clear of snow]
  land.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, P3 = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P3, i * 3); o.geometry.setAttribute('position', new BufferAttribute(P3, 3)); o.geometry.computeBoundingSphere(); });
  land.traverse((o) => { o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); }); land.updateMatrixWorld(true);
  const LAKES = [['hero', 0, -23, 25, -1, 1.4, .5], ['ice', 0, -3, 18, 8.1, 10.6, 1], ['crew', 0, -1, 14, 14.2, 17.7, .8]].map(([s_, x, z, r, a, b, clear]) => { v.set(x, 0, z).applyMatrix4(S[s_].matrixWorld); return { x: v.x, z: v.z, r, a, b, clear, y: 0 }; });
  land.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (const l of LAKES) { const ys = []; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - l.x, p.getZ(i) - l.z) < l.r * .7) ys.push(p.getY(i)); ys.sort((m, n) => m - n); l.y = ys[ys.length >> 1];
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), d = Math.hypot(p.getX(i) - l.x, p.getZ(i) - l.z) / l.r, k = (1 - ss(d, .86, 1.2)) * (1 - ss(y - l.y, .9, 2.6)); if (k > 0) p.setY(i, mix(y, l.y - .12, k)); } } });
  // ground height at a point: triangles sorted into squares once, so a lookup only tests a handful of them
  const CELL = 6, cells = new Map(), tri = [];
  land.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, ix = o.geometry.index, P3 = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P3, i * 3);
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i) * 3, b = ix.getX(i + 1) * 3, c = ix.getX(i + 2) * 3, id = tri.length / 9; for (const k of [a, b, c]) tri.push(P3[k], P3[k + 1], P3[k + 2]);
      const lo = (k) => Math.floor(Math.min(P3[a + k], P3[b + k], P3[c + k]) / CELL), hi = (k) => Math.floor(Math.max(P3[a + k], P3[b + k], P3[c + k]) / CELL); for (let x = lo(0); x <= hi(0); x++) for (let z = lo(2); z <= hi(2); z++) { const key = x * 65536 + z, l = cells.get(key); l ? l.push(id) : cells.set(key, [id]); } } });
  const groundY = (x, z) => { let y = -Infinity; for (const id of cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = tri.slice(id * 9, id * 9 + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (!d) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u >= -1e-6 && w >= -1e-6 && u + w <= 1.000001) y = Math.max(y, u * ay + w * by + (1 - u - w) * cy); } return y === -Infinity ? 0 : y; };
  const lake = makeLake({ ice: iceT, snow: landM.userData.u.mSnow.value, sky, w: 512, h: 512 }); world.add(lake.mesh); lake.mesh.getReflectionCamera(camera).layers.set(0);
  const floorY = (x, z) => { let y = groundY(x, z); for (const l of LAKES) if (Math.hypot(x - l.x, z - l.z) < l.r * .7) y = Math.max(y, l.y); return y; };
  // far range: a ring that travels with the camera
  const farM = new MeshBasicMaterial({ map: farT, transparent: true, fog: false, side: BackSide, depthWrite: false, toneMapped: false }); farT.repeat.set(4, 1);
  farM.onBeforeCompile = (sh) => { sh.uniforms.haze = { value: sky }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 haze;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,haze,.3);diffuseColor.a*=smoothstep(.07,.3,vMapUv.y);'); };
  const FR = 900, fa = (d) => Math.tan(d * Math.PI / 180) * FR, far = new Mesh(new CylinderGeometry(FR, FR, fa(12) + fa(2), 72, 1, true, 0), farM); far.renderOrder = -10; farT.offset.x = .5; scene.add(far);

  // ---------- Bodi ----------
  const kit = bodiKit(bodiG, { shells: small() ? 9 : 13, low: small(), crowd: small() ? 4 : 5 }), { pose } = kit, bodi = kit.make(true); scene.add(bodi.wrap);
  const flock = [null, ['#B8452F', '#F08A5B'], ['#1F7A5A', '#4FC08D'], ['#E8EEF6', '#FFFFFF'], ['#C98A12', '#F6C445']].map((tint) => { const b = kit.make(false, tint); b.wrap.visible = false; scene.add(b.wrap); return b; });
  // headphones on, laptop open: only in the lock-in scene
  const laptop = new Group(); { const c = new MeshStandardMaterial({ color: '#2C3A5C', roughness: .4, metalness: .3 }), base_ = new Mesh(rbox(1.05, .05, .68, .03), c), lid = new Group(), l = new Mesh(rbox(.98, .58, .035, .03), c); l.position.y = .29; lid.add(l); lid.rotation.x = .3; lid.position.set(0, .03, .33); laptop.add(base_, lid); laptop.traverse((o) => { o.castShadow = true; }); }
  S.ring.add(laptop); laptop.position.set(0, 1.25, 1.02);

  // ---------- slabs: app screens as real objects ----------
  // Glass ones let the 3D scene through: the slab bends and frosts whatever is behind it, and the screen is printed on its face.
  const GLASS = /^(ask|s\d|nudge|plan|m\d|n\d|deal|kept)$/, TINT = /^(k\d(on)?|e\d|p\d|y\d)$/, shadowT = softShadow(), U = 1 / 150, cards = {}, paper = new MeshStandardMaterial({ color: '#EAF1F9', roughness: .6 });
  const glassM = new MeshPhysicalMaterial({ color: '#D9EBFF', roughness: .18, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.35, transparent: true, opacity: .62, depthWrite: false }), blueM = glassM.clone(); blueM.color.set('#2F7BF5'); blueM.opacity = .86;
  // thicker-looking at the edges, the way real glass is
  for (const m of [glassM, blueM]) m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float edge=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.);outgoingLight=mix(outgoingLight,vec3(.93,.97,1.),edge*.55);diffuseColor.a=mix(diffuseColor.a,.96,edge);\n#include <opaque_fragment>'); };
  const iceM2 = new MeshPhysicalMaterial({ color: '#E3F0FF', roughness: .16, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.2 }), blueM2 = iceM2.clone(); blueM2.color.set('#1E6BEE');
  const BLUE = /^(e1|e3|e6|e7|k1on|y\d)$/;
  function slab(id, w, { d, r, back: bk } = {}) {
    const [pw, ph, pr, up] = SIZES[id], see = GLASS.test(id), soft = see || TINT.test(id); d = see ? Math.max(d || 0, .17) : d || .07;
    const h = w * ph / pw, rad = r ?? (pr ? pr / pw * w : .16), g = new Group(), bev = soft ? Math.min(.055, d * .42, rad * .5) : Math.min(.018, d * .3);
    const ge = new ExtrudeGeometry(rrect(w - bev * 2, h - bev * 2, Math.max(.01, rad - bev)), { depth: d - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: soft ? 6 : 2, curveSegments: 14 }); ge.translate(0, 0, -d + bev);
    const body = new Mesh(ge, see ? (BLUE.test(id) ? blueM : glassM) : soft ? (BLUE.test(id) ? blueM2 : iceM2) : paper); body.castShadow = true; g.add(body);
    const face = (tid, sgn) => { const m = new MeshBasicMaterial({ toneMapped: false, color: '#fff', transparent: soft, depthWrite: !soft }), k = soft ? bev * .9 : bev; const f = new Mesh(flat(w - k, h - k, rad - k / 2), m); f.position.z = sgn > 0 ? .004 : -d - .003; if (sgn < 0) f.rotation.y = Math.PI; if (soft) f.renderOrder = 6; g.add(f); load(tid, m); return f; };
    const f = face(id, 1); if (bk) face(bk, -1);
    let top; if (up) { const m = new MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false }); top = new Mesh(new PlaneGeometry(w, h), m); top.position.z = w * .032; top.renderOrder = 7; g.add(top); load(id + '_', m); }
    const sh = new Mesh(new PlaneGeometry(w * 1.36, h * 1.36), new MeshBasicMaterial({ map: shadowT, transparent: true, depthWrite: false, opacity: see ? .16 : .3, color: '#17375F', toneMapped: false })); sh.position.set(0, -h * .05 - .08, -d - .12); g.add(sh); g.userData = { w, h, f, sh, top }; cards[id] = g;
    if (see) g.traverse((o) => o.layers.set(1)); return g;      // glass is left out of the lake's mirror
  }
  function decal(id, w) { const [pw, ph] = SIZES[id], m = new MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false }); const g = new Mesh(new PlaneGeometry(w, w * ph / pw), m); load(id, m); return g; }
  const pending = []; function load(id, m) { m.visible = false; pending.push(async () => { const x = await tex(`cards/${id}.webp`); renderer.initTexture(x); m.map = x; m.visible = true; m.needsUpdate = true; }); }
  const put = (o, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.setScalar(Math.max(s, .0001)); o.visible = s > .002; };

  // tabs: everything that isn't the essay
  const tabs = Array.from({ length: 18 }, (_, i) => { const g = slab('t' + (i % 6 + 1), 2.5); const a = i * 2.4, r = 3.1 + (i * 7 % 5) * .75; g.userData.o = [Math.cos(a) * r * 1.25, 4.5 + Math.sin(a) * r * .8, 12 - i * 2.5, i]; S.tabs.add(g); return g; });
  // set up
  const doc = slab('doc', 6.4), ask = slab('ask', 4.6, { d: .1 }), lines = ['l1', 'l2', 'l3', 'l4'].map((i) => decal(i, 3.7)), srcs = ['s1', 's2', 's3'].map((i) => slab(i, 2.15, { d: .09 })); S.work.add(doc, ask, ...srcs); doc.add(...lines);
  // lock-in timer: numerals cut from ice. They start full of blue and drain as the minutes go.
  const ring = new Group(); S.ring.add(ring); ring.position.y = 4.12; const DH = 2.05, DX = [-2.78, -1.12, 0, 1.12, 2.78], level = { value: 9 };
  const digitM = glassM.clone(); Object.assign(digitM, { color: new Color('#fff'), roughness: .1, envMapIntensity: 1.5, transparent: false, opacity: 1, depthWrite: true });
  digitM.onBeforeCompile = (sh) => { sh.uniforms.level = level; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vD;uniform float level;').replace('#include <color_fragment>', `#include <color_fragment>
      float wv=level+.045*sin(vD.x*2.6)+.025*sin(vD.x*6.1+1.7),full=1.-smoothstep(-.012,.012,vD.y-wv);
      diffuseColor.rgb=mix(vec3(.50,.68,.90),vec3(.035,.23,.80),full);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.55,1.),(1.-smoothstep(0.,.05,abs(vD.y-wv+.03)))*full*.8);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal=normalize(normal+.16*vec3(sin(vD.x*3.1+vD.y*2.3)+.5*sin(vD.y*7.3-vD.x*4.),sin(vD.y*3.7-vD.x*1.9)+.5*sin(vD.x*8.1+vD.y*3.),0.));`)
      .replace('#include <opaque_fragment>', `float rimE=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.2);outgoingLight=mix(outgoingLight,vec3(.84,.92,1.),clamp(rimE*1.2,0.,.62));
      #include <opaque_fragment>`); };
  const digitG = Object.fromEntries(Object.entries(DIGITS).map(([ch, cmds]) => { const sp = new ShapePath(); for (const [o, ...n] of cmds) o === 'M' ? sp.moveTo(...n) : o === 'L' ? sp.lineTo(...n) : o === 'Q' ? sp.quadraticCurveTo(...n) : sp.bezierCurveTo(...n);
    const g = new ExtrudeGeometry(sp.toShapes(false), { depth: .1, bevelEnabled: true, bevelThickness: .085, bevelSize: .05, bevelOffset: -.034, bevelSegments: 8, curveSegments: 16 }); g.computeBoundingBox(); const bb = g.boundingBox; g.translate(-(bb.min.x + bb.max.x) / 2, -.5, -.065); g.scale(DH, DH, DH); return [ch, g]; }));
  const digits = DX.map((x, i) => { const m = new Mesh(digitG[i === 2 ? ':' : 0], digitM); m.castShadow = true; m.layers.set(1); ring.add(m); return m; }), clock = clockLabel(); clock.position.set(0, DH / 2 + .5, .1); clock.renderOrder = 9; clock.material.depthTest = false; ring.add(clock);
  // nudge
  const flip = slab('shorts', 6.6, { back: 'doc' }), nudge = slab('nudge', 3.5, { d: .1 }); const lines2 = ['l1', 'l2', 'l3', 'l4'].map((i) => decal(i, 3.8)); S.drift.add(flip, nudge); lines2.forEach((l, i) => { l.position.set(0, .42 - i * .55, -.09); l.rotation.y = Math.PI; flip.add(l); });
  // ice
  const apps = [], iceM = new MeshPhysicalMaterial({ color: '#CFE6FA', roughness: .12, transparent: true, opacity: .24, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.7, depthWrite: false }), iceB = iceM.clone(); iceB.side = BackSide; iceB.opacity = .22; const iceG = iceGeometry();
  // light gathers at the edges of ice and gets lost in the cracks inside it
  const icy = (m, body) => { m.onBeforeCompile = (sh) => { sh.uniforms.mIce = { value: iceT }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;uniform sampler2D mIce;').replace('#include <lights_physical_fragment>', `
      vec3 iv=normalize(vViewPosition);float fr=pow(1.-abs(dot(iv,normal)),2.2);vec3 li=vL+iv*vec3(.12,.12,0.);float ck=texture2D(mIce,li.xy*.31+li.z*.13).r,ck2=texture2D(mIce,li.zy*.31+li.x*.17+.4).r;ck=smoothstep(.34,1.,max(ck,ck2*.8));
      ${body ? 'diffuseColor.rgb=mix(mix(vec3(.23,.47,.76),vec3(.62,.80,.95),smoothstep(-1.9,.2,vL.y-2.5+ck*.5)),vec3(.93,.97,1.),clamp(fr*.8+ck*.24,0.,1.));' : 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),fr*.6+ck*.4);diffuseColor.a=clamp(diffuseColor.a*.72+fr*.46+ck*.13,0.,.92);'}
      #include <lights_physical_fragment>`); }; m.customProgramCacheKey = () => 'icy' + !!body; };
  icy(iceM); icy(iceB);
  for (let i = 0; i < 5; i++) { const g = new Group(), t = slab('a' + (i + 1), 1.15, { d: .24 }); t.userData.sh.visible = false; const ib = new Mesh(iceG, iceB), io = new Mesh(iceG, iceM); ib.renderOrder = 1; io.renderOrder = 2; io.castShadow = true; g.add(t, ib, io); g.userData = { t, ib, io }; S.ice.add(g); apps.push(g); }
  // memory
  const mem = [1, 2, 3, 4, 5, 6].map((i) => { const g = slab('m' + i, 2.75, { d: .1 }); S.mem.add(g); return g; });
  // planner
  const board = new Group(), cal = slab('cal', 13.5, { d: .22, r: .5 }); board.add(cal); cal.rotation.x = -Math.PI / 2; S.plan.add(board); board.position.y = .4; const cu = 13.5 / 1500;
  const EV = [['e1', 0, 130], ['e2', 1, 304], ['e4', 1, 478], ['e3', 2, 478], ['e7', 3, 130], ['e5', 3, 826], ['e6', 4, 304]].map(([id, dcol, y]) => { const w = 260 * cu, g = slab(id, w, { d: .2 }), h = g.userData.h; g.userData.sh.position.z = -.215; g.userData.sh.position.y = 0; g.userData.at = [(100 + dcol * 280 + 10 + 130 - 750) * cu, (y + 8) * cu + h / 2 - 500 * cu]; board.add(g); g.rotation.x = -Math.PI / 2; return g; });
  const remind = slab('plan', 3.5, { d: .1 }); S.plan.add(remind);
  // stakes: the deal, three things to put on it, and a coin on ice until the work is done
  const deal = slab('deal', 3.7, { d: .12 }), opts = ['k1', 'k2', 'k3'].map((i) => slab(i, 3.3, { d: .14 })), optOn = slab('k1on', 3.3, { d: .14 }), kept = slab('kept', 3.3, { d: .12 }); S.stake.add(deal, ...opts, optOn, kept);
  const coin = new Group(), gold = new MeshPhysicalMaterial({ color: '#E9A93A', metalness: .85, roughness: .3, clearcoat: .5 }), coinIce = [new Mesh(iceG, iceB), new Mesh(iceG, iceM)]; { const rim = new Mesh(new TorusGeometry(.6, .06, 14, 72), gold), disc = new Mesh(new CylinderGeometry(.6, .6, .09, 72), gold); disc.rotation.x = Math.PI / 2; coin.add(rim, disc); const ft = coinFace(); for (const s_ of [1, -1]) { const f = new Mesh(flat(1.04, 1.04, .52), new MeshPhysicalMaterial({ map: ft, metalness: .55, roughness: .36, clearcoat: .5 })); f.position.z = s_ * .049; f.rotation.y = s_ < 0 ? Math.PI : 0; coin.add(f); } coin.traverse((o) => { o.castShadow = true; }); }
  coinIce[0].renderOrder = 1; coinIce[1].renderOrder = 2; coinIce[1].castShadow = true; S.stake.add(coin, ...coinIce);
  // groups: a podium of ice, one block each. The blocks are long and slide up out of the snow
  const blockM = new MeshPhysicalMaterial({ color: '#DCEBFA', roughness: .28, clearcoat: .7, clearcoatRoughness: .2 }), crew = (icy(blockM, true), new Group()), blockG = rbox(1.98, 5, 1.9, .09); S.crew.add(crew);
  const block = (x, ids) => { const g = new Group(), b = new Mesh(blockG, blockM); b.position.y = -2.5; b.castShadow = b.receiveShadow = true; const pl = ids.map((i) => { const s_ = slab(i, 1.62, { d: .07 }); s_.position.set(0, -.36, 1.0); s_.userData.sh.visible = false; g.add(s_); return s_; }); const sh = new Mesh(new PlaneGeometry(1.7, 1.5), new MeshBasicMaterial({ map: shadowT, transparent: true, depthWrite: false, opacity: .4, color: '#17375F', toneMapped: false })); sh.rotation.x = -Math.PI / 2; sh.position.set(.12, .006, .05); sh.renderOrder = 1; g.add(b, sh); g.position.x = x; g.userData = { pl }; crew.add(g); return g; };
  const seats = CREW.map(([id, x]) => block(x, [id])), mine = block(YOU, ['y1', 'y2']); mine.userData.pl[1].rotation.x = Math.PI;
  // climb
  const stats = ['n1', 'n2', 'n3'].map((i) => { const g = slab(i, 4.6, { d: .14 }); world.add(g); return g; });
  // summit flag
  const pole = new Mesh(new CylinderGeometry(.03, .03, 2.9, 12), new MeshStandardMaterial({ color: '#F4F8FD', roughness: .4 })), flagG = new PlaneGeometry(1.3, .8, 24, 8), flag = new Mesh(flagG, new MeshStandardMaterial({ map: flagFace(), side: DoubleSide, roughness: .7 })); pole.position.set(1.25, 1.35, -.5); flag.position.set(1.9, 2.36, -.5); pole.castShadow = flag.castShadow = true; S.top.add(pole, flag); const fp = flagG.attributes.position, fp0 = fp.array.slice();
  // sunlight comes through the cloth
  flag.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if NUM_DIR_LIGHTS > 0\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.8,1.05,1.1)*max(0.,dot(-normal,directionalLights[0].direction))*.9;\n#endif'); };

  // ---------- clouds, snow in the air ----------
  const cloudM = new MeshBasicMaterial({ map: cloudT, transparent: true, depthWrite: false, toneMapped: false, fog: true }), bankM = cloudM.clone(), clouds = []; bankM.map = bankT; const cg = new PlaneGeometry(1, .5), bg = new PlaneGeometry(1.7, .345);
  const addCloud = (x, y, z, s, fl, bank) => { const c = new Mesh(bank ? bg : cg, bank ? bankM : cloudM); c.position.set(x, y, z); c.scale.set(s * (fl ? -1 : 1), s, 1); c.userData.x = x; c.material.side = DoubleSide; c.renderOrder = 3; world.add(c); clouds.push(c); };
  [[-34, 26, -90, 40], [40, 30, -150, 46, 1], [-44, 34, -250, 50], [38, 28, -330, 40], [-40, 30, -430, 46, 1]].forEach(([x, y, z, s, fl]) => addCloud(x, y, z, s, fl, 1));
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, r = 120 + (i * 37 % 90); addCloud(SUMMIT.x + Math.cos(a) * r, SUMMIT.y - 16 - (i % 3) * 5, SUMMIT.z + Math.sin(a) * r, 95 + (i % 4) * 22, i % 2, i % 3); }
  for (let i = 0; i < 16; i++) { const a = i * 2.399, r = 26 + i * 7; addCloud(SUMMIT.x + Math.cos(a) * r, SUMMIT.y - 13 - (i % 4) * 4, SUMMIT.z - 8 + Math.sin(a) * r * .9, 44 + (i % 3) * 14, i % 2); }
  const N = small() ? 500 : 1100, sg = new BufferGeometry(), sp = new Float32Array(N * 3), sr = new Float32Array(N); for (let i = 0; i < N; i++) { sp.set([Math.random() * 40, Math.random() * 24, Math.random() * 40], i * 3); sr[i] = Math.random(); } sg.setAttribute('position', new BufferAttribute(sp, 3)); sg.setAttribute('r', new BufferAttribute(sr, 1));
  const snowM = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new Vector3() }, time: { value: 0 }, px: { value: 1 }, op: { value: 1 } },
    vertexShader: 'attribute float r;uniform vec3 c;uniform float time,px;varying float a;void main(){vec3 b=vec3(40.,24.,40.);vec3 p=position+vec3(sin(time*.4+r*30.)*.8,-time*(.5+r*.7),cos(time*.3+r*20.)*.6);p=mod(p-c+b*.5,b)-b*.5+c;vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(px*(.035+r*.05)/-m.z,px*.03);a=smoothstep(.6,3.,-m.z)*(1.-smoothstep(12.,20.,-m.z));}',
    fragmentShader: 'uniform float op;varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,1.,1.,smoothstep(.5,.2,d)*a*op);}' });
  const snow = new Points(sg, snowM); snow.frustumCulled = false; snow.renderOrder = 5; scene.add(snow);

  // ---------- ground that catches Bodi's shadow ----------
  const catcher = (st, size, lift = .03) => { const g = new PlaneGeometry(size, size, 28, 28); g.rotateX(-Math.PI / 2); const a = g.attributes.position; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(st.matrixWorld); a.setY(i, floorY(v.x, v.z) - st.position.y + lift); } const m = new Mesh(g, new ShadowMaterial({ color: '#2B5488', opacity: .34 })); m.receiveShadow = true; st.add(m); return m; };
  const gAt = (st, x, z) => { v.set(x, 0, z).applyMatrix4(st.matrixWorld); return floorY(v.x, v.z) - st.position.y; };
  const G = { hero: gAt(S.hero, 0, 3.5), top: gAt(S.top, 0, 0), ice: [0, 0, 0, 0, 0] };
  catcher(S.hero, 14); catcher(S.top, 8); catcher(S.ice, 20); catcher(S.stake, 16); catcher(S.crew, 16); { const m = new Mesh(new PlaneGeometry(12.9, 8.4), new ShadowMaterial({ color: '#2B5488', opacity: .25 })); m.rotation.x = -Math.PI / 2; m.position.y = .012; m.receiveShadow = true; board.add(m); }
  // the dark patch right under anything that touches the ground
  const blobs = Array.from({ length: 7 }, () => { const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: shadowT, transparent: true, depthWrite: false, color: '#12305A', toneMapped: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.visible = false; scene.add(m); return m; });
  const blob = (i, p, w, d, h, op, turn = 0) => { const m = blobs[i], k = op * (1 - ss(h, 0, 1.5)); m.visible = k > .01; if (!m.visible) return; m.position.copy(p); m.rotation.z = turn; m.scale.set(w * (1 + h * .35), d * (1 + h * .35), 1); m.material.opacity = k; };
  pole.position.y += G.top; flag.position.y += G.top;

  // ---------- size ----------
  let W = 0, H = 0, tall = false;
  function size() { W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight; tall = W / H < .82; renderer.setPixelRatio(ratio()); renderer.setSize(W, H, false); camera.aspect = W / H; { const k = ratio() * (small() ? .3 : .32); lake.mesh.getRenderTarget().setSize(Math.round(W * k), Math.round(H * k)); } snowM.uniforms.px.value = H * ratio(); }
  size(); addEventListener('resize', size);

  // ---------- one frame ----------
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 }; if (matchMedia('(pointer:fine)').matches) addEventListener('pointermove', (ev) => { mouse.tx = ev.clientX / innerWidth * 2 - 1; mouse.ty = ev.clientY / innerHeight * 2 - 1; }, { passive: true });
  const A = { p: new Vector3(), q: new Quaternion() }, B = { p: new Vector3(), q: new Quaternion() };
  const IW = [-3.9, -1.95, 0, 1.95, 3.9];
  const icePos = (i) => tall ? [[-1.0, 0, 1.2], [1.0, 0, 1.2], [0, 1.62, .6], [-1.75, 1.62, .1], [1.75, 1.62, .1]][i] : [IW[i], 0, i === 2 ? .3 : .5 - Math.abs(i - 2) * .35];
  function frameOf(k, o) {
    const p = k[2]; let y = p[1];
    if (y === 'g') y = G.hero; else if (y === 's') y = G.top; else if (y === 'p') y = G.planY + .56; else if (y === 'k') y = G.stake; else if (y === 'c') y = G.you; else if (y === 'i') y = (tall ? 3.28 : 1.66) + G.iceY;
    e.set(k[3][0] * Math.PI * 2, k[3][1] * Math.PI * 2, k[3][2] * Math.PI * 2, 'YXZ'); q2.setFromEuler(e);
    if (k[1] === 'cam') { const f = tall ? .62 : 1; o.p.set(p[0] * f, y * (tall ? 1.25 : 1) - (tall ? .6 : 0), p[2] * (tall ? 1.15 : 1)).applyMatrix4(camera.matrixWorld); o.q.copy(camera.quaternion).multiply(q2); }
    else { const st = S[k[1]]; let x = p[0], z = p[2]; if (tall && k[1] === 'crew') { x *= CS; z *= CS; } if (tall && k[1] === 'stake' && x < 0) { x = -1.35; z += 1.4; } if (tall && (k[1] === 'work' || k[1] === 'drift') && x < 0) { x = -1.3; y -= 1.75; z += 1.2; } o.p.set(x, y, z).applyMatrix4(st.matrixWorld); o.q.copy(st.quaternion).multiply(q2); }
  }
  const CS = .64, size_ = (k) => k[4] * (tall && k[1] === 'crew' ? CS : 1);
  G.iceY = gAt(S.ice, 0, .3); G.stake = gAt(S.stake, -2, 2.4); G.crew = gAt(S.crew, 0, 0); G.coin = gAt(S.stake, 3.3, 1.7);
  const ps = {};
  function update(t, now) {
    // camera
    const c = camAt(t); mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05;
    camera.position.set(c[0], c[1], c[2]); v2.set(c[3], c[4], c[5]); const far_ = tall ? 1.42 : W / H < 1.45 ? mix(1.3, 1, seg(W / H, .82, 1.45)) : 1; if (far_ > 1) camera.position.sub(v2).multiplyScalar(far_).add(v2);
    camera.up.set(0, 1, 0); camera.lookAt(v2); camera.rotateZ(c[6] * Math.PI * 2); camera.translateX(mouse.x * .22); camera.translateY(-mouse.y * .14);
    camera.fov = tall ? 46 : 38; const sx = tall || still ? 0 : c[7], sy = tall ? c[8] : 0; camera.setViewOffset(W, H, -sx * W, -sy * H, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // light and haze
    let i = 0; while (i < LOOK.length - 2 && t > LOOK[i + 1][0]) i++; const lk = ss(t, LOOK[i][0], LOOK[i + 1][0]); sky.set(LOOK[i][1]).lerp(ca.set(LOOK[i + 1][1]), lk); scene.fog.color.copy(sky); scene.fog.near = 14; scene.fog.far = mix(LOOK[i][2], LOOK[i + 1][2], lk);
    farM.opacity = ss(scene.fog.far, 185, 228); far.visible = farM.opacity > .01;    // thick haze hides the far range too
    far.position.set(camera.position.x, camera.position.y * .82 + (fa(17) - fa(2)) / 2, camera.position.z); snowM.uniforms.c.value.copy(camera.position); snowM.uniforms.time.value = now * .001; snowM.uniforms.op.value = 1 - ss(t, 17.9, 18.6) * .6;
    const lead = back(seg(t, 16.88, 17.12)), rise = outE(seg(t, 16.05, 16.42)), youY = mix(-2.6, mix(1.06, 1.86, lead), rise); G.you = G.crew + youY * (tall ? CS : 1);
    // Bodi
    i = 0; while (i < BODI.length - 2 && t > BODI[i + 1][0]) i++; const a = BODI[i], b = BODI[i + 1], k = seg(t, a[0], b[0]), kk = sm(k); frameOf(a, A); frameOf(b, B);
    bodi.wrap.position.lerpVectors(A.p, B.p, kk); bodi.wrap.scale.setScalar(mix(size_(a), size_(b), kk));
    // turns are blended as angles, so he can roll all the way round
    { const fa_ = a[1] === 'cam' ? camera.quaternion : S[a[1]].quaternion, fb = b[1] === 'cam' ? camera.quaternion : S[b[1]].quaternion; q.copy(fa_).slerp(fb, kk); e.set(mix(a[3][0], b[3][0], kk) * Math.PI * 2, mix(a[3][1], b[3][1], kk) * Math.PI * 2, mix(a[3][2], b[3][2], kk) * Math.PI * 2, 'YXZ'); bodi.wrap.quaternion.copy(q); bodi.mid.quaternion.setFromEuler(e); }
    for (const n of ['w', 'f', 'h', 'y', 'j']) ps[n] = mix(a[5][n], b[5][n], kk);
    const live = 1 - clamp(ps.f); bodi.mid.position.y = 1 + (b[1] === 'cam' || a[1] === 'cam' || (t > 10.8 && t < 12.7) ? Math.sin(now * .0016) * .06 : 0);
    ps.wave = 0; ps.look = 0; ps.tilt = 0; ps.fw = 0;
    if (t < .4) { ps.wave = (1 - ss(t, .2, .36)) * (now % 5200 < 2600 ? sm(clamp((now % 5200) / 260)) * sm(clamp((2600 - now % 5200) / 260)) : 0); ps.look = mouse.x * .28; ps.h += mouse.y * .12; ps.tilt = ps.wave * .1; }
    const sit = ss(t, 4.92, 5.02) * (1 - ss(t, 5.7, 5.8)); if (sit) { ps.fw = -.95 * sit + Math.sin(now * .018) * .05 * sit; ps.h += .16 * sit; }
    if (t > 14.95 && t < 15.4) { ps.look = .45; ps.tilt = .07; } if (t > 9.3 && t < 10.15) ps.tilt = .06; if (t > 18.8 && t < 19.8) { ps.look = mouse.x * .28; ps.wave = now % 6400 < 2400 ? sm(clamp((now % 6400) / 260)) * sm(clamp((2400 - now % 6400) / 260)) : 0; }
    pose(bodi, ps, now); bodi.wrap.updateMatrixWorld();
    v.copy(bodi.wrap.position); sun.target.position.copy(v); if (t > 9 && t < 10.3) sun.target.position.y -= 1.5; sun.position.copy(sun.target.position).add(v2.set(-8, 11, 7.5)); { const big = (t > 8.9 && t < 10.4) || (t > 14.5 && t < 17.5) ? 7 : 4.5, sc = sun.shadow.camera; if (sc.right !== big) { sc.left = sc.bottom = -big; sc.right = sc.top = big; sc.updateProjectionMatrix(); } }
    // where he touches down
    { const f = bodi.wrap.position, live_ = b[1] !== 'cam' && a[1] !== 'cam' && ['hero', 'stake', 'top'].includes(b[1]), y = live_ ? floorY(f.x, f.z) : 0, sc = bodi.wrap.scale.x; for (const m of blobs) m.visible = false; if (live_) blob(0, v.set(f.x + .05, y + .045, f.z + .02), 1.75 * sc, 1.35 * sc, Math.max(0, f.y - y), .62); }
    { const l = LAKES.find((l) => t >= l.a && t <= l.b); lake.at(l); if (l) lake.u.fade.value = ss(t, l.a, l.a + .3) * (1 - ss(t, l.b - .2, l.b)); } lake.u.fogR.value.x = scene.fog.near; lake.u.fogR.value.y = scene.fog.far;
    rim.position.copy(sun.target.position).add(v2.set(5, 4.5, -8).applyQuaternion(camera.quaternion));
    // the others
    let n = 0; for (const f of flock) f.wrap.visible = false;
    for (const f of FLOCK) { if (t < f[0] || t > f[1] || n >= flock.length) continue; const o = flock[n++], u = f[0] < 0 ? ((now * .00006 + t * .6) % 1) : (t - f[0]) / (f[1] - f[0]); o.wrap.visible = true;
      const sxx = tall ? .6 : 1; o.wrap.position.set(mix(f[2][0], f[3][0], u) * sxx, mix(f[2][1], f[3][1], u) + Math.sin(u * Math.PI) * 1.2, mix(f[2][2], f[3][2], u)).applyMatrix4(camera.matrixWorld);
      v.set((f[3][0] - f[2][0]) * sxx, f[3][1] - f[2][1] + Math.cos(u * Math.PI) * 3, f[3][2] - f[2][2]).normalize(); q.setFromUnitVectors(v2.set(0, 1, 0), v); e.set(0, u * f[4] * Math.PI * 2 + 2.2, 0); q2.setFromEuler(e); o.wrap.quaternion.copy(camera.quaternion).multiply(q).multiply(q2); pose(o, P.fly, now); }

    // ---- scenes
    vis(S.tabs, t, .85, 2.6); vis(S.work, t, 2.3, 4.7); vis(S.ring, t, 4.2, 6.6); vis(S.drift, t, 6.2, 8.8); vis(S.ice, t, 8.2, 10.6); vis(S.mem, t, 10.1, 13); vis(S.plan, t, 12.5, 14.5); vis(S.stake, t, 14.05, 16.1); vis(S.crew, t, 15.85, 17.66); vis(S.top, t, 17.4, 40);
    if (S.tabs.visible) tabs.forEach((g) => { const [x, y, z, n] = g.userData.o, sp_ = now * .0002 + t * .55, hit = ss(t, 1.35 + n * .05, 1.75 + n * .05); put(g, x * (tall ? .6 : 1) * (1 + hit * .5), y + hit * .4 * (y - 4.5), z, Math.sin(sp_ + n) * .35 + hit * (n % 2 ? 1.6 : -1.1), Math.sin(sp_ * .8 + n * 2) * .5 + hit * (x > 0 ? -.7 : .7), Math.sin(n * 1.7) * .3 + hit * (n % 3 - 1) * .8);
      { v.copy(g.position).applyMatrix4(S.tabs.matrixWorld).project(camera); g.scale.multiplyScalar(Math.max(.001, tall ? 1 - ss(v.y, -.08, .1) : ss(v.x, -.32, .06) * (1 - ss(v.y, .42, .68)))); } // keep the words clear
    });
    if (S.work.visible) {
      const inA = back(seg(t, 2.6, 3.0)), up = ss(t, 3.12, 3.34); put(ask, .25 - (tall ? .25 : 0), mix(3.35, 5.62 - (tall ? .15 : 0), up), mix(1.5, .9, up), -.02, mix(-.5, .06, inA), 0, mix(1, tall ? .92 : .78, up) * clamp(inA, 0, 1.2));
      const d = outE(seg(t, 3.14, 3.46)); put(doc, .2 - (tall ? .2 : 0), mix(-5, 2.85, d), -.2, mix(1.2, 0, d), mix(-.8, -.03, d), 0, tall ? .84 : 1);
      lines.forEach((l, j) => { const kj = outE(seg(t, 3.42 + j * .1, 3.62 + j * .1)); l.position.set(mix(2.6, 0, kj), .48 - j * .52 - (j ? .02 : 0), mix(2.8, .06, kj)); l.rotation.y = mix(-1.1, 0, kj); l.material.opacity = kj; l.visible = kj > .01; });
      srcs.forEach((g, j) => { const kj = back(seg(t, 3.62 + j * .09, 3.88 + j * .09)); put(g, tall ? [.75, .95, .6][j] : mix(7, 3.0, kj), tall ? mix(-2, 1.35 - j * .62, kj) : 4.35 - j * 1.02, .7 + j * .12, 0, mix(-1.6, -.2, kj), 0, clamp(kj * 1.2) * (tall ? .86 : 1)); });
    }
    if (S.ring.visible) { const run = seg(t, 5.02, 5.72), left = Math.round(1500 * (1 - run)), str = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0'), part = sm(seg(t, 5.8, 6.1)), size = tall ? .76 : 1; ring.scale.setScalar(size);
      level.value = ring.getWorldPosition(v2).y + DH * size * (.62 - run * .98);
      digits.forEach((m, i) => { const k = outE(seg(t, 4.4 + i * .06, 4.86 + i * .06)); m.geometry = digitG[str[i]]; m.position.set(DX[i] + Math.sign(i - 2) * part * 4.6, (1 - k) * 7 + (i === 2 ? part * 7 : 0), 0); m.rotation.set(0, (1 - k) * (i - 2.5) * .9 - Math.sign(i - 2) * part * .7, 0); });      // the two halves slide apart and the camera flies between them
      clock.material.opacity = ss(t, 4.85, 5) * (1 - ss(t, 5.76, 5.86)); laptop.scale.setScalar(Math.max(.001, sit)); laptop.visible = sit > .01; }
    if (S.drift.visible) { const a_ = outE(seg(t, 6.6, 7.1)), f = sm(seg(t, 7.66, 7.98)); put(flip, .55 - (tall ? .55 : 0), mix(7, 3.35, a_) + Math.sin(f * Math.PI) * .5, -.3, mix(-.8, 0, a_), mix(1.4, -.05, a_) + f * Math.PI * 1.0 + f * .08, 0, tall ? .84 : 1); lines2.forEach((l) => { l.visible = f > .5; });
      const b_ = back(seg(t, 7.24, 7.42)), out = inE(seg(t, 7.7, 7.86)); put(nudge, (tall ? .8 : -.85) - out * 1.2, (tall ? 1.35 : 4.35) + out, 1.9, 0, .1, mix(.2, -.015, b_) + out * .3, clamp(b_, 0, 1.1) * (1 - out) * (tall ? 1 : 1)); }
    if (S.ice.visible) apps.forEach((g, i) => { const { t: tile, ib, io } = g.userData, [x, y, z] = icePos(i), a_ = outE(seg(t, 8.55 + i * .05, 8.95 + i * .05)), fr = back(seg(t, 9.02 + i * .05, 9.22 + i * .05)), dr = seg(t, 9.12 + i * .05, 9.34 + i * .05), fall = dr * dr, land_ = G.iceY + .815 + y, hover = 4.9 + Math.sin(now * .0012 + i) * .12;
      g.position.set(mix(x * 3, x, a_), mix(mix(10, hover, a_), land_, fall), mix(6, z, a_)); g.rotation.set((1 - a_) * 3, (1 - a_) * 4 + (i - 2) * -.07, (1 - fall) * Math.sin(now * .001 + i * 2) * .1); const bump = 1 + Math.sin(clamp((dr - 1 + .0001) * 0) * 3) * 0; ib.scale.setScalar(Math.max(.001, fr * bump)); io.scale.copy(ib.scale); ib.visible = io.visible = fr > .01;
      if (y === 0) { v.set(g.position.x, G.iceY + .04, g.position.z + .05).applyMatrix4(S.ice.matrixWorld); blob(i + 1, v, 2.35, 1.75, Math.max(0, g.position.y - land_), .6 * clamp(fr), S.ice.rotation.y); } });
    if (S.mem.visible) { mem.forEach((g, i) => { const k_ = outE(seg(t, 10.45 + i * .04, 10.95 + i * .04)), out = inE(seg(t, 12.5, 12.85)), a_ = -(.06 + i / 6 * .94) * Math.PI * 2 - .12 + (1 - k_) * 3 + out * 2, r = mix(16, tall ? 2.7 : 3.25, k_) + out * 14; g.position.set(Math.sin(a_) * r, 2.35 + i * .46 + Math.sin(now * .001 + i * 1.4) * .05 + (tall ? -1.2 : -.1), Math.cos(a_) * r); g.rotation.set(0, a_ + .1, 0); g.scale.setScalar(tall ? .82 : 1); }); }
    if (S.plan.visible) { const a_ = outE(seg(t, 12.65, 13.15)); board.position.y = mix(-6, G.planY + .55, a_); board.rotation.set((1 - a_) * .9, (1 - a_) * -.8 + .1, 0); board.scale.setScalar(tall ? .62 : 1);
      EV.forEach((g, i) => { const k_ = seg(t, 13.0 + i * .045, 13.24 + i * .045), d = outE(k_); g.position.set(g.userData.at[0], mix(9, .22, d), g.userData.at[1]); g.rotation.z = (1 - d) * (i % 2 ? 1.3 : -1.1); g.visible = k_ > 0; });
      const r_ = back(seg(t, 13.5, 13.66)); put(remind, tall ? .1 : -2.9, G.planY + (tall ? 3.9 : 2.5), tall ? 2.6 : 3.3, -.55, .06, 0, clamp(r_, 0, 1.1) * (1 - ss(t, 13.98, 14.1)) * (tall ? .85 : 1)); }
    if (S.stake.visible) { const a_ = outE(seg(t, 14.38, 14.8)), X = tall ? 0 : .75, sc = tall ? .8 : 1, on = seg(t, 15.0, 15.06), done = seg(t, 15.5, 15.66), cy = tall ? 3.45 : 2.78;
      put(deal, X, mix(9, cy, a_), -.2, mix(-.7, 0, a_), mix(1.6, -.07, a_), 0, sc);
      opts.forEach((g, i) => { const k_ = back(seg(t, 14.72 + i * .07, 14.9 + i * .07)); put(g, X + mix(3, .02, clamp(k_)), cy + (.17 - i * .72) * sc, mix(2.4, .22, clamp(k_)), 0, mix(-1, -.07, k_), 0, clamp(k_, 0, 1.05) * sc * (i ? 1 : 1 - on)); });
      put(optOn, X + .02, cy + .17 * sc, .22 + Math.sin(on * Math.PI) * .3, 0, -.07, 0, on * sc);
      // the coin drops, freezes, then comes back
      const cx_ = tall ? 1.15 : 3.35, cz = tall ? 3 : 1.7, gy = G.coin + .82, dr = seg(t, 15.06, 15.26), fr = back(seg(t, 15.24, 15.38)) * (1 - ss(t, 15.5, 15.58)), up = seg(t, 15.54, 15.82);
      put(coin, cx_, mix(tall ? 4.6 : 9, gy, dr * dr) + Math.sin(up * Math.PI) * 1.9, cz, 0, (1 - dr) * 9 + up * Math.PI * 4 - .25, 0, clamp(dr * 5)); coinIce.forEach((m) => put(m, cx_, gy, cz, 0, -.25, 0, fr * .98));
      put(kept, X + (tall ? 0 : .35), cy + (tall ? 1.95 : 2.3), .5, 0, -.07, mix(.12, .02, done), back(done) * sc); }
    if (S.crew.visible) { crew.position.y = G.crew; crew.scale.setScalar(tall ? CS : 1); mine.position.y = youY; const turn = sm(seg(t, 16.9, 17.06)); mine.userData.pl[0].rotation.x = turn * Math.PI; mine.userData.pl[1].rotation.x = Math.PI + turn * Math.PI; mine.userData.pl[0].visible = turn < .5; mine.userData.pl[1].visible = turn >= .5;
      CREW.forEach(([, x, h], i) => { const up = outE(seg(t, 16.1 + i * .06, 16.5 + i * .06)), y = mix(-2.6, h - (i === 1 ? .1 * lead : 0), up), g = seats[i], o = flock[i + 1], c1 = tall ? CS : 1; g.position.y = y; o.wrap.visible = true; o.wrap.position.set(x * c1, G.crew + y * c1, .1 * c1).applyMatrix4(S.crew.matrixWorld); o.wrap.quaternion.copy(S.crew.quaternion); o.wrap.scale.setScalar(.84 * c1);
        const L = clamp(lead); pose(o, { w: [.08, .1, .14][i] + (i ? 0 : L * .9), f: 0, h: [-.02, .1, .05][i] * (1 - L) - .08 * L, y: (i < 2 ? .5 : -.5) * L, j: i ? 0 : L }, now); }); }
    else for (const f of flock) f.wrap.scale.setScalar(1);
    stats.forEach((g, i) => { g.visible = t > 17.4 && t < 18.5; if (!g.visible) return;      // they rise, hold long enough to read, then sweep past the camera
      const u = (t - 17.62 - i * .07) / .3, go = Math.max(0, u - 1.25), [x, y] = tall ? [[-.75, 1.2], [.75, -.65], [-.6, -2.6]][i] : [[-5.7, .75], [5.6, .4], [-5.2, -2.1]][i], side = Math.sign(x);
      v.set(x + side * go * 5, y - (1 - ss(u, -.6, .3)) * 5 + go * (tall ? -.5 : 1.5), -15 + u * .8 + go * go * 16).applyMatrix4(camera.matrixWorld); g.position.copy(v); g.quaternion.copy(camera.quaternion); g.rotateY(-side * (.24 + go * .3)); g.rotateZ(side * go * .12); g.scale.setScalar(ss(u, -.6, .1) * (tall ? .62 : 1) + .001); });
    if (S.top.visible) { for (let i = 0; i < fp.count; i++) { const x = fp0[i * 3], u = (x + .65) / 1.3; fp.setZ(i, Math.sin(now * .004 - u * 5) * .11 * u); fp.setY(i, fp0[i * 3 + 1] + Math.sin(now * .003 - u * 3) * .03 * u); } fp.needsUpdate = true; flagG.computeVertexNormals(); }
    for (const c_ of clouds) { c_.visible = t > 17.6 || c_.position.distanceTo(camera.position) > c_.scale.y * .75; if (!c_.visible) continue; c_.quaternion.setFromEuler(e.set(0, Math.atan2(camera.position.x - c_.position.x, camera.position.z - c_.position.z), 0)); c_.position.x = c_.userData.x + Math.sin(now * .00004 + c_.userData.x) * 3; }
  }
  G.planY = gAt(S.plan, 0, 0);
  const ca = new Color(), vis = (g, t, a, b) => { g.visible = t >= a && t <= b; };

  // ---------- run ----------
  // on a slow machine, draw fewer pixels, one step at a time
  let slow = 0, last = 0;
  function render(t, now) { update(t, now); renderer.render(scene, camera);
    if (still) return; const dt = now - last; last = now; if (dt < 200) { slow = slow * .95 + (dt > 20 ? 1 : 0) * .05; if (slow > .5 && ratio() > .8) { dpr = Math.max(.8, ratio() * .84); slow = 0; size(); } } }
  // the opening shot first, then the rest of the screens in the background. Compiling before the first draw keeps the page responsive.
  update(0, 0); try { await renderer.compileAsync(scene, camera); } catch (err) { /* older browsers */ }
  render(0, 0); onReady?.();
  const rest = (async () => { const next = async () => { for (let f; (f = pending.shift());) { try { await f(); } catch (err) { console.warn('[film]', err); } if (!still) await new Promise((r) => setTimeout(r, 16)); } }; await Promise.all(Array.from({ length: 6 }, next)); })(); // six at a time, so a fast scroller never meets a blank card
  if (still) await rest;
  // compile everything early so no scene stutters the first time it appears, without holding up scrolling while it happens
  const warm = async () => { const seen = []; world.traverse((o) => { if (!o.visible) { seen.push(o); o.visible = true; } }); let jobs = [];
    try { jobs.push(renderer.compileAsync(scene, camera)); renderer.setRenderTarget(lake.mesh.getRenderTarget()); jobs.push(renderer.compileAsync(scene, camera)); renderer.setRenderTarget(null); } catch (err) { /* older browsers */ }
    seen.forEach((o) => { o.visible = false; }); await Promise.allSettled(jobs); };
  if (still) await warm(); else warm();
  return { render, size, camera, info: renderer.info, dbg: () => ({ groundY, cx, G, b: bodi.wrap.position }) };
}

// ---------- helpers ----------
function rrect(w, h, r) { const s = new Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
function flat(w, h, r) { const g = new ShapeGeometry(rrect(w, h, r), 12), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return g; }
function rbox(w, h, d, r) { const b = Math.min(r, d / 2.1, h / 2.1), g = new ExtrudeGeometry(rrect(w - b * 2, h - b * 2, b), { depth: d - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 6 }); g.translate(0, 0, -d / 2 + b); return g; }
function softShadow() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), im = x.createImageData(128, 128); const f = (v) => { const d = Math.max(0, Math.abs(v / 127 * 2 - 1) - .52) / .48; return (1 - d) ** 2 * (1 + 2 * d) * (d < 1 ? 1 : 0); }; for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const o = (j * 128 + i) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = 255 * f(i) * f(j); } x.putImageData(im, 0, 0); return new CanvasTexture(c); }
function iceGeometry() { const g = new BoxGeometry(1.62, 1.62, 1.1, 5, 5, 4), p = g.attributes.position, h = (x, y, z) => { const s = Math.sin(x * 12.98 + y * 78.23 + z * 37.7) * 43758.5; return s - Math.floor(s) - .5; }; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.max(Math.abs(x) / .81, 0) ** 6 * Math.max(Math.abs(y) / .81, 0) ** 6; p.setXYZ(i, x * (1 - .05 * k) + h(x, y, z) * .05, Math.max(-.81, y * (1 - .05 * k) + h(y, z, x) * .05), z * (1 - .06 * k) + h(z, x, y) * .06); } const f = g.toNonIndexed(); f.computeVertexNormals(); return f; }
function clockLabel() { const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'), t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; const draw = () => { x.clearRect(0, 0, 1024, 128); x.font = '500 74px Mona, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.letterSpacing = '-2px'; x.fillStyle = '#0B1E3F'; x.fillText('English essay', 512, 66); t.needsUpdate = true; }; draw(); document.fonts?.load('500 74px Mona').then(draw);
  return new Mesh(new PlaneGeometry(4, .5), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false })); }
function flagFace() { const c = document.createElement('canvas'); c.width = 520; c.height = 320; const x = c.getContext('2d'); x.fillStyle = '#1F6FE0'; x.fillRect(0, 0, 520, 320); x.fillStyle = '#fff'; for (const p of [205, 283]) { x.beginPath(); x.roundRect(p, 105, 32, 110, 16); x.fill(); } const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; }
function coinFace() { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; const draw = () => { x.fillStyle = '#F2B84B'; x.fillRect(0, 0, 512, 512); x.strokeStyle = '#C98A1E'; x.lineWidth = 8; x.beginPath(); x.arc(256, 256, 214, 0, 7); x.stroke(); x.font = '600 230px Mona, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#FFE0A0'; x.fillText('£5', 254, 270); x.fillStyle = '#A86B10'; x.fillText('£5', 257, 274); t.needsUpdate = true; }; draw(); document.fonts?.load('600 100px Mona').then(draw); return t; }
