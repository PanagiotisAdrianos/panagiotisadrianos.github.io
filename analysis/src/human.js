// The 3D player: loads player.glb and poses it for each phase of the forehand.
// Model space: x = player's left, y = up, z = towards the table. Metres.
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, HemisphereLight, DirectionalLight, Group, Mesh, Vector3, Matrix4, Quaternion,
  MeshStandardMaterial, BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, ShadowMaterial, BufferGeometry, Float32BufferAttribute, LineSegments, LineBasicMaterial, PCFShadowMap, ACESFilmicToneMapping, SRGBColorSpace, DoubleSide,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0), rad = Math.PI / 180;
import { KEYS, PHASE_T } from './motion.js';
const ORDER = ['ready', 'back', 'contact', 'follow', 'recover'];

export const STANCE = { back: [0.33, -0.20, 34], front: [-0.31, 0.20, 2] };   // [right, forward, toe-out]

// Stroke parameters at phase i, u of the way to the next one. The body follows the reference video,
// the knees follow the coach's criteria.
export function mix(i, u, T, kind = 'power') {
  const K = KEYS[kind], n = K.length, span = PHASE_T[kind], end = span[5], a = span[i], b = span[i + 1];
  const t = a + (b - a) * u, out = {};
  let j = K.findIndex(k => k.t > t); if (j < 0) j = n;
  const at = q => { const m = ((q % n) + n) % n, c = Math.floor(q / n); return { k: K[m], t: K[m].t + c * (end - span[0]) }; };
  const P = [at(j - 2), at(j - 1), at(j), at(j + 1)], h = P[2].t - P[1].t, v = (t - P[1].t) / h;
  // cubic through the measured poses, with real time between them
  const f = (x0, x1, x2, x3) => { const m1 = (x2 - x0) / (P[2].t - P[0].t) * h, m2 = (x3 - x1) / (P[3].t - P[1].t) * h, v2 = v * v, v3 = v2 * v; return (2 * v3 - 3 * v2 + 1) * x1 + (v3 - 2 * v2 + v) * m1 + (3 * v2 - 2 * v3) * x2 + (v3 - v2) * m2; };
  for (const key of Object.keys(K[0])) { const X = P.map(p => p.k[key]); out[key] = Array.isArray(X[0]) ? X[0].map((_, c) => f(...X.map(x => x[c]))) : f(...X); }
  const s = u * u * (3 - 2 * u), A = T[ORDER[i]], B = T[ORDER[(i + 1) % 5]];
  out.knee = A.knee + (B.knee - A.knee) * s;
  return out;
}

const rgt = ([r, u, f]) => V(-r, u, f);
const basis = (y, x) => { const Y = y.clone().normalize(), X = x.clone().addScaledVector(Y, -x.dot(Y)).normalize(); return new Matrix4().makeBasis(X, Y, new Vector3().crossVectors(X, Y)); };
const turn = (y0, x0, y1, x1) => new Quaternion().setFromRotationMatrix(basis(y1, x1).multiply(basis(y0, x0).transpose()));

export class Player {
  constructor(gltf) {
    this.root = gltf.scene;
    this.b = {}; this.rest = {};
    this.root.updateMatrixWorld(true);
    this.root.traverse(o => {
      if (o.isBone) { this.b[o.name] = o; this.rest[o.name] = o.getWorldPosition(new Vector3()); }
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = o.name !== 'brows' && o.name !== 'lashes'; o.receiveShadow = true; if (o.material.normalMap) o.material.normalScale.setScalar(1.9); }
    });
    const ex = gltf.parser.json.extras;
    this.hands = ex.hands; this.q = {};
    this.racket = makeRacket(); this.b.handR.add(this.racket);
    const h = this.hands.R, d = V(...h.dir), palm = V(...h.palm), th = V(...h.thumb);
    // handle lies across the palm, blade comes out between thumb and index finger
    this.tip0 = d.clone().multiplyScalar(0.80).add(th.clone().multiplyScalar(0.60)).normalize(); this.palm0 = palm;
    this.racket.quaternion.setFromRotationMatrix(basis(this.tip0, palm));
    this.racket.position.copy(d).multiplyScalar(0.075).addScaledVector(palm, 0.028).addScaledVector(this.tip0, 0.0);
  }
  len(a, b) { return this.rest[a].distanceTo(this.rest[b]); }
  // world rotation of a bone (rest pose = no rotation)
  set(name, q) {
    const p = this.b[name].parent, pq = p.isBone ? this.q[p.name] : new Quaternion();
    this.q[name] = q.clone(); this.b[name].quaternion.copy(pq.clone().invert().multiply(q));
  }
  pos(name) {      // world position from the rotations set so far
    const p = this.b[name].parent;
    if (!p.isBone) return this.b[name].position.clone();
    return this.pos(p.name).add(this.b[name].position.clone().applyQuaternion(this.q[p.name]));
  }
  // two-bone reach: returns the middle joint
  limb(up, lo, end, target, pole) {
    const a = this.pos(up), L1 = this.len(up, lo), L2 = this.len(lo, end), v = target.clone().sub(a);
    const d = Math.min(Math.max(v.length(), Math.abs(L1 - L2) + 0.01), L1 + L2 - 0.004), dir = v.normalize();
    const c = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), s = Math.sqrt(Math.max(0, 1 - c * c));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const mid = a.clone().addScaledVector(dir, L1 * c).addScaledVector(side, L1 * s), tip = a.clone().addScaledVector(dir, d);
    const r1 = this.rest[lo].clone().sub(this.rest[up]), r2 = this.rest[end].clone().sub(this.rest[lo]);
    return { mid, tip, side, d1: mid.clone().sub(a), d2: tip.clone().sub(mid), r1, r2 };
  }
  pose(p) {
    this.arms(p, this.body(p));
  }
  trunk() { const s = this.pos('uarmR').add(this.pos('uarmL')).multiplyScalar(0.5), h = this.pos('thighR').add(this.pos('thighL')).multiplyScalar(0.5).sub(s).negate(); return Math.atan2(h.z, h.y) / rad; }
  // what the app's own checks would measure on this figure
  measure() {
    const s = this.pos('uarmR').add(this.pos('uarmL')).multiplyScalar(0.5), f = this.pos('footR').add(this.pos('footL')).multiplyScalar(0.5), h = this.pos('thighR').add(this.pos('thighL')).multiplyScalar(0.5);
    const a = this.pos('thighR').sub(this.pos('shinR')), b = this.pos('footR').sub(this.pos('shinR'));
    return { trunk: this.trunk(), balance: (s.z - f.z) / s.distanceTo(h), knee: a.angleTo(b) / rad, elbow: this.elbow() };
  }
  elbow() { const e = this.pos('farmR'); return this.pos('uarmR').sub(e).angleTo(this.pos('handR').sub(e)) / rad;
  }
  body(p) {
    const yaw = (a) => new Quaternion().setFromAxisAngle(UP, -a * rad), slerp = (a, b, t) => a.clone().slerp(b, t), id = new Quaternion();
    // lean: trunk direction in degrees towards the table and towards the player's right
    const lean = new Quaternion().setFromUnitVectors(UP, rgt([Math.tan(p.side * rad), 1, Math.tan(p.lean * rad)]).normalize());
    // feet stay planted; only the back heel lifts after contact
    const ank = this.rest.footR.y, foot = (s, [r, f, out]) => ({ p: V(-r, ank, f), q: new Quaternion().setFromAxisAngle(UP, -out * rad), s });
    const B = foot('R', STANCE.back), F = foot('L', STANCE.front);
    if (p.heel > 0) {
      const toe = this.rest.toeR.clone().sub(this.rest.footR).applyQuaternion(B.q), piv = B.p.clone().add(toe);
      const ax = V(1, 0, 0).applyQuaternion(B.q), h = new Quaternion().setFromAxisAngle(ax, p.heel * rad);
      B.p = piv.sub(toe.applyQuaternion(h)); B.toe = B.q.clone(); B.q = h.multiply(B.q);
    }
    // pelvis: between the feet, as low as the back knee angle asks for
    const hipQ = slerp(id, lean, 0.45).multiply(yaw(p.hipYaw)), T = this.len('thighR', 'shinR'), S = this.len('shinR', 'footR');
    const reach = Math.sqrt(T * T + S * S - 2 * T * S * Math.cos(p.knee * rad));
    const hx = STANCE.back[0] + (STANCE.front[0] - STANCE.back[0]) * p.w, hz = STANCE.back[1] + (STANCE.front[1] - STANCE.back[1]) * p.w - 0.05;
    const off = this.b.thighR.position.clone().applyQuaternion(hipQ), dx = -hx + off.x - B.p.x, dz = hz + off.z - B.p.z;
    let hy = B.p.y + Math.sqrt(Math.max(0.05, reach * reach - dx * dx - dz * dz)) - off.y;
    // the front leg must also reach the floor
    const offL = this.b.thighL.position.clone().applyQuaternion(hipQ), lx = -hx + offL.x - F.p.x, lz = hz + offL.z - F.p.z, mx = (T + S) * 0.995;
    hy = Math.min(hy, F.p.y + Math.sqrt(mx * mx - lx * lx - lz * lz) - offL.y);
    this.b.hips.position.set(-hx, hy, hz); this.set('hips', hipQ);
    const shQ = slerp(id, lean, 1.12).multiply(yaw(p.shYaw));
    this.set('spine', slerp(hipQ, shQ, 0.4)); this.set('chest', shQ);
    // head keeps looking at the ball
    const look = slerp(id, lean, 0.45).multiply(yaw(p.look));
    this.set('neck', slerp(shQ, look, 0.55)); this.set('head', look);
    for (const [s, f] of [['R', B], ['L', F]]) {
      const kneeOut = V(0, 0, 1).applyQuaternion(f.toe || f.q).add(V(s === 'R' ? -0.12 : 0.1, 0, 0.35));
      const l = this.limb('thigh' + s, 'shin' + s, 'foot' + s, f.p, kneeOut), z0 = V(0, 0, 1);
      this.set('thigh' + s, turn(l.r1, z0, l.d1, l.side)); this.set('shin' + s, turn(l.r2, z0, l.d2, l.side));
      this.set('foot' + s, f.q); this.set('toe' + s, f.toe || f.q);
    }
    this.set('clavL', shQ); this.set('clavR', shQ);
    return shQ;
  }
  arms(p, shQ) {
    const slerp = (a, b, t) => a.clone().slerp(b, t), id = new Quaternion();
    for (const s of ['R', 'L']) {
      const right = s === 'R', d1 = rgt(right ? p.ua : p.ul).normalize().multiplyScalar(this.len('uarm' + s, 'farm' + s)), d2 = rgt(right ? p.fa : p.fl).normalize().multiplyScalar(this.len('farm' + s, 'hand' + s));
      // the shoulder follows the arm a little
      this.set('clav' + s, shQ);
      const from = this.pos('uarm' + s).sub(this.pos('clav' + s)), to = from.clone().add(d1).add(d2).normalize().multiplyScalar(from.length());
      this.set('clav' + s, new Quaternion().setFromUnitVectors(from.clone().normalize(), from.clone().lerp(to, 0.16).normalize()).multiply(shQ));
      const l = { d1, d2, r1: this.rest['farm' + s].clone().sub(this.rest['uarm' + s]), r2: this.rest['hand' + s].clone().sub(this.rest['farm' + s]) };
      const hinge0 = new Vector3().crossVectors(l.r1, l.r2).normalize(), hinge = new Vector3().crossVectors(l.d1, l.d2);
      hinge.normalize();
      // the upper arm's turn builds up from the shoulder to the elbow, so the sleeve does not wring
      const full = turn(l.r1, hinge0, l.d1, hinge), swing = new Quaternion().setFromUnitVectors(l.r1.clone().applyQuaternion(shQ).normalize(), l.d1.clone().normalize()).multiply(shQ);
      this.set('uarm' + s, slerp(swing, full, 0.3)); this.set('utw' + s, slerp(swing, full, 0.75));
      const fq = turn(l.r2, hinge0, l.d2, hinge); this.set('farm' + s, fq);
      let hq;
      if (right) hq = turn(this.tip0, this.palm0, rgt(p.tip), rgt(p.palm));
      else { const h = this.hands.L; hq = turn(V(...h.dir), V(...h.palm), l.d2, rgt([0.25, -1, -0.15])); }
      // half of the hand's turn happens in the forearm
      const rel = fq.clone().invert().multiply(hq), ax = l.r2.clone().normalize(), pr = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z;
      const tw = new Quaternion(ax.x * pr, ax.y * pr, ax.z * pr, rel.w).normalize();
      this.set('ftw' + s, fq.clone().multiply(slerp(id, tw.w < 0 ? tw.set(-tw.x, -tw.y, -tw.z, -tw.w) : tw, 0.6))); this.set('hand' + s, hq);
    }
  }
}

function makeRacket() {
  const g = new Group(), red = new MeshStandardMaterial({ color: 0xc81f1c, roughness: 0.55 }), black = new MeshStandardMaterial({ color: 0x15161a, roughness: 0.55 });
  const wood = new MeshStandardMaterial({ color: 0xc08a50, roughness: 0.7 });
  // local y = handle to tip, local x = the way the palm faces
  const disc = (m, r, h, x) => { const c = new Mesh(new CylinderGeometry(r, r, h, 40), m); c.rotation.z = Math.PI / 2; c.position.set(x, 0.135, 0); c.scale.z = 0.95; c.castShadow = true; return c; };
  const handle = new Mesh(new BoxGeometry(0.024, 0.11, 0.031), wood); handle.position.y = -0.005; handle.castShadow = true;
  g.add(disc(wood, 0.079, 0.007, 0), disc(red, 0.077, 0.004, 0.0055), disc(black, 0.077, 0.004, -0.0055), handle);
  return g;
}

// Every quad of the body carries its own 0-1 corners, so the shader can draw the grid lines
function gridMaterial() {
  const m = new MeshStandardMaterial({ color: 0x4a3bab, roughness: 0.58, emissive: 0x120c38, vertexColors: true });
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 gw = max(fwidth(vUv), vec2(1e-5)), gd = min(vUv, 1.0 - vUv) / gw;
      float grid = (1.0 - smoothstep(0.25, 1.05, min(gd.x, gd.y))) * clamp(0.13 / max(gw.x, gw.y), 0.08, 1.0) * 0.72;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.68, 1.0), grid);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = (totalEmissiveRadiance + vec3(0.20, 0.17, 0.36) * grid) * vColor.rgb;');
  };
  return m;
}

export async function createStage(canvas, url, look = 'clothes') {
  const grid = look === 'grid';
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const gltf = await new GLTFLoader().loadAsync(url);
  const scene = new Scene(), player = new Player(gltf), body = new Group();
  if (grid) player.root.traverse(o => { if (o.isMesh && o.isSkinnedMesh) o.material = gridMaterial(); });
  body.add(player.root); scene.add(body);
  scene.add(new HemisphereLight(0xffffff, 0x5a78ad, 1.7));
  const sun = new DirectionalLight(0xfff4e4, 2.6); sun.position.set(-1.3, 5.0, 1.5); sun.target.position.set(0, 0.8, 0.2);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.015;
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.4, near: 1, far: 9 }); scene.add(sun, sun.target);
  const rim = new DirectionalLight(0xbcd4ff, 1.4); rim.position.set(2, 2.5, -3); scene.add(rim);
  // table, net, ball, floor shadow
  const set = new Group(), blue = new MeshStandardMaterial({ color: grid ? 0x141a2c : 0x0f3a80, roughness: 0.6 }), white = grid ? new MeshStandardMaterial({ color: 0x9a7bff, emissive: 0x6a48e8, roughness: 0.6 }) : new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), dark = new MeshStandardMaterial({ color: 0x0c1f42, roughness: 0.7 });
  const box = (w, h, d, m, x, y, z) => { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.receiveShadow = true; set.add(b); return b; };
  const Z = 0.98, X = -0.25;
  box(1.50, 0.029, 2.715, blue, X, 0.745, Z + 1.37);
  for (const s of [-1, 1]) box(0.02, 0.0315, 2.74, white, X + s * 0.7525, 0.7455, Z + 1.37);
  for (const z of [0.01, 2.73]) box(1.525, 0.0315, 0.02, white, X, 0.7455, Z + z);
  box(0.004, 0.0312, 2.74, white, X, 0.7455, Z + 1.37);
  for (const s of [-1, 1]) for (const z of [0.4, 2.3]) box(0.05, 0.73, 0.05, dark, X + s * 0.6, 0.365, Z + z);
  const net = new Mesh(new PlaneGeometry(1.83, 0.15), new MeshStandardMaterial({ color: 0xdfe8f7, transparent: true, opacity: 0.45, side: DoubleSide })); net.position.set(X, 0.835, Z + 1.37); set.add(net);
  box(1.83, 0.012, 0.006, white, X, 0.912, Z + 1.37);
  if (grid) {
    const pts = [], n = 9, st = 0.6;
    for (let i = -n; i <= n; i++) pts.push(i * st, 0, -n * st, i * st, 0, n * st, -n * st, 0, i * st, n * st, 0, i * st);
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    const lines = new LineSegments(g, new LineBasicMaterial({ color: 0x5b4bd0, transparent: true, opacity: 0.32 })); lines.position.y = -0.002; set.add(lines);
  }
  const floor = new Mesh(new PlaneGeometry(9, 9), new ShadowMaterial({ opacity: 0.3 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const ball = new Mesh(new SphereGeometry(0.021, 20, 14), new MeshStandardMaterial({ color: grid ? 0xffffff : 0xff8a1f, roughness: 0.5 })); ball.castShadow = true;
  scene.add(set, floor, ball);
  const persp = new PerspectiveCamera(24, 1, 0.1, 30), ortho = new OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  let W = 0, H = 0, D = 0;
  const size = (w, h, d) => { if (w !== W || h !== H || d !== D) { W = w; H = h; D = d; renderer.setPixelRatio(d); renderer.setSize(w, h, false); } };
  const hitPoint = (T, kind) => { player.pose(mix(2, 0, T, kind)); player.root.updateMatrixWorld(true); return player.racket.localToWorld(V(0.03, 0.135, 0)); };

  return {
    // i, u: phase and progress to the next; view: degrees around the player (0 = side view)
    draw({ i, u, targets, kind, w, h, dpr, view = 0, dt = null, tilt = 7, dist = 4.95 }) {
      size(w, h, dpr);
      body.scale.x = 1; set.visible = floor.visible = true; ball.visible = false;
      if (dt !== null && dt > -0.34 && dt < 0.5) {
        const p = hitPoint(targets, kind), s = dt < 0 ? -dt / 0.34 : dt / 0.36, a = V(-0.15, 0.79, Z + 0.35), far = V(-0.35, 1.0, Z + 1.9);
        ball.position.lerpVectors(p, dt < 0 ? a : far, s); ball.position.y += Math.sin(Math.min(1, s) * Math.PI) * (dt < 0 ? 0.03 : 0.14); ball.visible = true;
      }
      player.pose(mix(i, u, targets, kind));
      const a = (view + 90) * rad, asp = w / h, tall = Math.min(1, asp / 1.12), front = Math.min(1, Math.max(0, (-view - 45) / 45)), R = dist / tall * (1 - 0.24 * front), c = V(-0.13 * front, 0.90 + 0.2 * front, 0.28);
      persp.aspect = asp; persp.position.set(c.x - Math.sin(a) * R * Math.cos(tilt * rad), c.y + R * Math.sin(tilt * rad), c.z + Math.cos(a) * R * Math.cos(tilt * rad)); persp.lookAt(c); persp.updateProjectionMatrix();
      renderer.render(scene, persp);
      const kn = player.b.shinR.getWorldPosition(new Vector3()).project(persp);
      const el = player.b.farmR.getWorldPosition(new Vector3()).project(persp);
      const pt = n => { const q = player.b[n].getWorldPosition(new Vector3()).project(persp); return [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]; };
      return { canvas, arm: ['uarmR', 'farmR', 'handR'].map(pt), body: pt('chest'), elbow: [(el.x + 1) / 2 * w, (1 - el.y) / 2 * h], elbowDeg: player.elbow(), knee: [(kn.x + 1) / 2 * w, (1 - kn.y) / 2 * h] };
    },
    // The body alone, flat side view, for laying over a player's photo.
    // Returns the picture with the back foot's position and the body's size in it.
    cutout({ phase, targets, kind, px, left, facing }) {
      size(px, px, 1);
      body.scale.x = left ? -1 : 1; set.visible = floor.visible = ball.visible = false;
      player.pose(mix(ORDER.indexOf(phase), 0, targets, kind)); body.updateMatrixWorld(true);
      const half = 1.15, side = facing > 0 ? 1 : -1;
      Object.assign(ortho, { left: -half, right: half, top: half, bottom: -half }); ortho.position.set(-side * 6, 1.0, 0); ortho.lookAt(0, 1.0, 0); ortho.updateProjectionMatrix(); ortho.updateMatrixWorld(true);
      renderer.render(scene, ortho);
      const at = n => { const q = player.b[n].getWorldPosition(new Vector3()).project(ortho); return [(q.x + 1) / 2 * px, (1 - q.y) / 2 * px]; };
      const foot = at('footR'), front = at('footL'), tip = player.racket.localToWorld(V(0, 0.215, 0)).project(ortho), fh = at('handL')[0], tx = (tip.x + 1) / 2 * px;
      // furthest point towards the table: racket or free hand
      const reach = facing > 0 ? Math.max(tx, fh + 40) : Math.min(tx, fh - 40);
      body.scale.x = 1;
      return { canvas, foot, front, reach, floorY: (1 - (0 - 1.0) / half) / 2 * px, metre: px / (2 * half), limbs: { thigh: player.len('thighR', 'shinR'), shin: player.len('shinR', 'footR'), torso: player.rest.uarmR.y - player.rest.thighR.y } };
    },
    check({ t, kind, targets, w, h, off }) {
      const S = PHASE_T[kind]; let i = 0; while (i < 4 && t >= S[i + 1]) i++;
      size(w, h, 1); set.visible = false; ball.visible = false; body.scale.x = 1;
      player.pose(mix(i, (t - S[i]) / (S[i + 1] - S[i]), targets, kind));
      const c = new PerspectiveCamera(2 * Math.atan(190 / (324 * 3.4)) / rad, w / h, .1, 30); c.position.set(0, 1.12, 4.35); c.lookAt(0, 1.12, 0); c.setViewOffset(w, h, (250 - 205) * w / 500, (190 - 219) * h / 380, w, h); c.updateProjectionMatrix(); renderer.render(scene, c); return canvas;
    },
    measure: (phase, targets, kind) => { player.pose(mix(ORDER.indexOf(phase), 0, targets, kind)); return player.measure(); },
    info: () => ({ tri: renderer.info.render.triangles }),
  };
}
