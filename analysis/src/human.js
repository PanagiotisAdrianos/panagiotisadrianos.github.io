// The 3D player: loads player.glb and poses it for each phase of the forehand.
// Model space: x = player's left, y = up, z = towards the table. Metres.
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, HemisphereLight, DirectionalLight, Group, Mesh, Vector3, Matrix4, Quaternion,
  MeshStandardMaterial, BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, ShadowMaterial, PCFShadowMap, ACESFilmicToneMapping, SRGBColorSpace, DoubleSide,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0), rad = Math.PI / 180;
const ORDER = ['ready', 'back', 'contact', 'follow', 'recover'];

// Coach's reference forehand, right-handed. Yaw: + turns to the player's right (backswing).
// hand / free: wrist from the middle of the shoulders, along [right, up, forward]
// palm: where the palm faces, tip: where the blade points, both [right, up, forward]
const POSES = {
  ready: { w: 0.55, hipYaw: 12, shYaw: 14, hand: [0.22, -0.34, 0.36], elbow: [0.6, -0.8, -0.3], palm: [-0.9, -0.1, 0.35], tip: [-0.1, 0.45, 0.9], free: [-0.24, -0.33, 0.36], freeEl: [-0.7, -0.7, -0.2], heel: 0 },
  back: { w: 0.40, hipYaw: 48, shYaw: 82, hand: [0.40, -0.42, -0.30], elbow: [0.5, -0.1, -0.8], palm: [0.62, -0.45, 0.62], tip: [0.45, -0.45, -0.75], free: [-0.04, -0.22, 0.46], freeEl: [-0.8, -0.6, 0.1], heel: 0 },
  contact: { w: 0.60, hipYaw: 14, shYaw: 18, hand: [0.46, -0.20, 0.34], elbow: [0.5, -0.8, -0.2], palm: [-0.12, -0.36, 0.92], tip: [0.9, 0.12, 0.3], free: [-0.30, -0.28, 0.24], freeEl: [-0.7, -0.6, -0.4], heel: 12 },
  follow: { w: 0.72, hipYaw: -16, shYaw: -34, hand: [-0.04, 0.17, 0.33], elbow: [0.75, -0.35, 0.55], palm: [-0.55, -0.72, -0.2], tip: [-0.45, 0.80, 0.25], free: [-0.33, -0.34, 0.05], freeEl: [-0.6, -0.4, -0.7], heel: 28 },
};
POSES.recover = POSES.ready;
const STANCE = { back: [0.27, -0.27, 38], front: [-0.24, 0.27, -6] };   // [right, forward, toe-out]

const cr = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
function mix(i, u, T) {
  const k = [0, 1, 2, 3].map(j => ORDER[(i + j + 4) % 5]), P = k.map(n => ({ ...POSES[n], knee: T[n].knee, tr: T[n].tr })), out = {};
  // two equal poses in a row (recover, ready) must not make the curve overshoot
  const f = (a, b, c, d) => b === c ? b : Math.min(Math.max(cr(a, b, c, d, u), Math.min(b, c) - Math.abs(b - c) * 0.25), Math.max(b, c) + Math.abs(b - c) * 0.25);
  for (const key of Object.keys(P[0])) out[key] = Array.isArray(P[1][key]) ? P[1][key].map((_, j) => f(...P.map(p => p[key][j]))) : f(...P.map(p => p[key]));
  return out;
}

const rgt = ([r, u, f]) => V(-r, u, f);
const basis = (y, x) => { const Y = y.clone().normalize(), X = x.clone().addScaledVector(Y, -x.dot(Y)).normalize(); return new Matrix4().makeBasis(X, Y, new Vector3().crossVectors(X, Y)); };
const turn = (y0, x0, y1, x1) => new Quaternion().setFromRotationMatrix(basis(y1, x1).multiply(basis(y0, x0).transpose()));

class Player {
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
    // `tr` is the hip-to-shoulder angle the app measures; the spine bends a bit more to get there
    let bend = p.tr;
    for (let k = 0; k < 4; k++) { this.body(p, bend); bend += p.tr - this.trunk(); }
    this.arms(p, this.body(p, bend));
  }
  trunk() { const s = this.pos('uarmR').add(this.pos('uarmL')).multiplyScalar(0.5), h = this.pos('thighR').add(this.pos('thighL')).multiplyScalar(0.5).sub(s).negate(); return Math.atan2(h.z, h.y) / rad; }
  // what the app's own checks would measure on this figure
  measure() {
    const s = this.pos('uarmR').add(this.pos('uarmL')).multiplyScalar(0.5), f = this.pos('footR').add(this.pos('footL')).multiplyScalar(0.5), h = this.pos('thighR').add(this.pos('thighL')).multiplyScalar(0.5);
    const a = this.pos('thighR').sub(this.pos('shinR')), b = this.pos('footR').sub(this.pos('shinR'));
    return { trunk: this.trunk(), balance: (s.z - f.z) / s.distanceTo(h), knee: a.angleTo(b) / rad };
  }
  body(p, bend) {
    const yaw = (a) => new Quaternion().setFromAxisAngle(UP, -a * rad), slerp = (a, b, t) => a.clone().slerp(b, t), id = new Quaternion();
    const lean = new Quaternion().setFromAxisAngle(V(1, 0, 0), bend * rad);
    // feet stay planted; only the back heel lifts after contact
    const ank = this.rest.footR.y, foot = (s, [r, f, out]) => ({ p: V(-r, ank, f), q: new Quaternion().setFromAxisAngle(UP, -out * rad), s });
    const B = foot('R', STANCE.back), F = foot('L', STANCE.front);
    if (p.heel > 0) {
      const toe = this.rest.toeR.clone().sub(this.rest.footR).applyQuaternion(B.q), piv = B.p.clone().add(toe);
      const ax = V(1, 0, 0).applyQuaternion(B.q), h = new Quaternion().setFromAxisAngle(ax, p.heel * rad);
      B.p = piv.sub(toe.applyQuaternion(h)); B.toe = B.q.clone(); B.q = h.multiply(B.q);
    }
    // pelvis: between the feet, as low as the back knee angle asks for
    const hipQ = yaw(p.hipYaw).premultiply(slerp(id, lean, 0.35)), T = this.len('thighR', 'shinR'), S = this.len('shinR', 'footR');
    const reach = Math.sqrt(T * T + S * S - 2 * T * S * Math.cos(p.knee * rad));
    const hx = STANCE.back[0] + (STANCE.front[0] - STANCE.back[0]) * p.w, hz = STANCE.back[1] + (STANCE.front[1] - STANCE.back[1]) * p.w - 0.05;
    const off = this.b.thighR.position.clone().applyQuaternion(hipQ), dx = -hx + off.x - B.p.x, dz = hz + off.z - B.p.z;
    let hy = B.p.y + Math.sqrt(Math.max(0.05, reach * reach - dx * dx - dz * dz)) - off.y;
    // the front leg must also reach the floor
    const offL = this.b.thighL.position.clone().applyQuaternion(hipQ), lx = -hx + offL.x - F.p.x, lz = hz + offL.z - F.p.z, mx = (T + S) * 0.985;
    hy = Math.min(hy, F.p.y + Math.sqrt(mx * mx - lx * lx - lz * lz) - offL.y);
    this.b.hips.position.set(-hx, hy, hz); this.set('hips', hipQ);
    const shQ = yaw(p.shYaw).premultiply(slerp(id, lean, 1.12));
    this.set('spine', slerp(hipQ, shQ, 0.4)); this.set('chest', shQ);
    // head keeps looking at the ball
    const look = yaw(p.shYaw * 0.18 + 4).premultiply(slerp(id, lean, 0.45));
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
      const right = s === 'R', want = rgt(right ? p.hand : p.free), el = rgt(right ? p.elbow : p.freeEl);
      const mid = () => this.pos('uarmR').add(this.pos('uarmL')).multiplyScalar(0.5);
      this.set('clav' + s, shQ);
      if (right) { this.set('clavL', shQ); this.mid = mid(); }
      const target = this.mid.clone().add(want);
      // the shoulder follows the hand a little
      const from = this.pos('uarm' + s).sub(this.pos('clav' + s)), to = target.clone().sub(this.pos('clav' + s)).normalize().multiplyScalar(from.length());
      this.set('clav' + s, new Quaternion().setFromUnitVectors(from.clone().normalize(), from.clone().lerp(to, 0.16).normalize()).multiply(shQ));
      const l = this.limb('uarm' + s, 'farm' + s, 'hand' + s, target, el);
      const hinge0 = new Vector3().crossVectors(l.r1, l.r2).normalize(), hinge = new Vector3().crossVectors(l.d1, l.d2);
      if (hinge.length() < 1e-4) hinge.crossVectors(l.d1, l.side).negate(); hinge.normalize();
      this.set('uarm' + s, turn(l.r1, hinge0, l.d1, hinge));
      const fq = turn(l.r2, hinge0, l.d2, hinge); this.set('farm' + s, fq);
      let hq;
      if (right) hq = turn(this.tip0, this.palm0, rgt(p.tip), rgt(p.palm));
      else { const h = this.hands.L; hq = turn(V(...h.dir), V(...h.palm), l.d2, V(-0.8, -0.5, 0)); }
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

export async function createStage(canvas, url) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const gltf = await new GLTFLoader().loadAsync(url);
  const scene = new Scene(), player = new Player(gltf), body = new Group();
  body.add(player.root); scene.add(body);
  scene.add(new HemisphereLight(0xffffff, 0x5a78ad, 1.7));
  const sun = new DirectionalLight(0xfff4e4, 2.6); sun.position.set(-1.3, 5.0, 1.5); sun.target.position.set(0, 0.8, 0.2);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.015;
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.4, near: 1, far: 9 }); scene.add(sun, sun.target);
  const rim = new DirectionalLight(0xbcd4ff, 1.4); rim.position.set(2, 2.5, -3); scene.add(rim);
  // table, net, ball, floor shadow
  const set = new Group(), blue = new MeshStandardMaterial({ color: 0x0f3a80, roughness: 0.6 }), white = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), dark = new MeshStandardMaterial({ color: 0x0c1f42, roughness: 0.7 });
  const box = (w, h, d, m, x, y, z) => { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.receiveShadow = true; set.add(b); return b; };
  const Z = 0.98, X = -0.25;
  box(1.50, 0.029, 2.715, blue, X, 0.745, Z + 1.37);
  for (const s of [-1, 1]) box(0.02, 0.0315, 2.74, white, X + s * 0.7525, 0.7455, Z + 1.37);
  for (const z of [0.01, 2.73]) box(1.525, 0.0315, 0.02, white, X, 0.7455, Z + z);
  box(0.004, 0.0312, 2.74, white, X, 0.7455, Z + 1.37);
  for (const s of [-1, 1]) for (const z of [0.4, 2.3]) box(0.05, 0.73, 0.05, dark, X + s * 0.6, 0.365, Z + z);
  const net = new Mesh(new PlaneGeometry(1.83, 0.15), new MeshStandardMaterial({ color: 0xdfe8f7, transparent: true, opacity: 0.45, side: DoubleSide })); net.position.set(X, 0.835, Z + 1.37); set.add(net);
  box(1.83, 0.012, 0.006, white, X, 0.912, Z + 1.37);
  const floor = new Mesh(new PlaneGeometry(9, 9), new ShadowMaterial({ opacity: 0.3 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const ball = new Mesh(new SphereGeometry(0.021, 20, 14), new MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.5 })); ball.castShadow = true;
  scene.add(set, floor, ball);
  const persp = new PerspectiveCamera(24, 1, 0.1, 30), ortho = new OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  let W = 0, H = 0, D = 0;
  const size = (w, h, d) => { if (w !== W || h !== H || d !== D) { W = w; H = h; D = d; renderer.setPixelRatio(d); renderer.setSize(w, h, false); } };
  const hitPoint = T => { player.pose(mix(2, 0, T)); player.root.updateMatrixWorld(true); return player.racket.localToWorld(V(0.03, 0.135, 0)); };

  return {
    // i, u: phase and progress to the next; view: degrees around the player (0 = side view)
    draw({ i, u, targets, w, h, dpr, view = 0, dt = null, tilt = 7, dist = 4.95 }) {
      size(w, h, dpr);
      body.scale.x = 1; set.visible = floor.visible = true; ball.visible = false;
      if (dt !== null && dt > -0.34 && dt < 0.5) {
        const p = hitPoint(targets), s = dt < 0 ? -dt / 0.34 : dt / 0.36, a = V(-0.15, 0.79, Z + 0.35), far = V(-0.35, 1.0, Z + 1.9);
        ball.position.lerpVectors(p, dt < 0 ? a : far, s); ball.position.y += Math.sin(Math.min(1, s) * Math.PI) * (dt < 0 ? 0.03 : 0.14); ball.visible = true;
      }
      player.pose(mix(i, u, targets));
      const a = (view + 90) * rad, asp = w / h, tall = Math.min(1, asp / 1.12), R = dist / tall, c = V(0, 0.90, 0.28);
      persp.aspect = asp; persp.position.set(c.x - Math.sin(a) * R * Math.cos(tilt * rad), c.y + R * Math.sin(tilt * rad), c.z + Math.cos(a) * R * Math.cos(tilt * rad)); persp.lookAt(c); persp.updateProjectionMatrix();
      renderer.render(scene, persp);
      const kn = player.b.shinR.getWorldPosition(new Vector3()).project(persp);
      return { canvas, knee: [(kn.x + 1) / 2 * w, (1 - kn.y) / 2 * h] };
    },
    // The body alone, flat side view, for laying over a player's photo.
    // Returns the picture with the back foot's position and the body's size in it.
    cutout({ phase, targets, px, left, facing }) {
      size(px, px, 1);
      body.scale.x = left ? -1 : 1; set.visible = floor.visible = ball.visible = false;
      player.pose(mix(ORDER.indexOf(phase), 0, targets)); body.updateMatrixWorld(true);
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
    measure: (phase, targets) => { player.pose(mix(ORDER.indexOf(phase), 0, targets)); return player.measure(); },
    info: () => ({ tri: renderer.info.render.triangles }),
  };
}
