import { J, angle, correctedPose, failed, phaseTargets } from './analysis.js';

const OK = '#22c55e', BAD = '#ef4444', YEL = '#facc15', WHITE = 'rgba(255,255,255,.85)';
const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];

export function drawSkeleton(cx, pts, map, color = WHITE, w = 3) {
  cx.strokeStyle = color; cx.lineWidth = w; cx.lineCap = 'round';
  for (const [a, b] of BONES) {
    const p = map(pts[a]), q = map(pts[b]);
    cx.beginPath(); cx.moveTo(...p); cx.lineTo(...q); cx.stroke();
  }
}

const line = (cx, a, b, col, w, dash) => {
  cx.save(); cx.strokeStyle = col; cx.lineWidth = w; cx.lineCap = 'round';
  if (dash) cx.setLineDash(dash);
  cx.beginPath(); cx.moveTo(...a); cx.lineTo(...b); cx.stroke(); cx.restore();
};

// One phase picture: the frame, the player's skeleton, and what the checks found
export function drawPhase(canvas, img, st, frame, stroke, phase, info) {
  const cx = canvas.getContext('2d');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const k = canvas.height / st.box.h;
  const map = p => [(p[0] - st.box.x) * k, (p[1] - st.box.y) * k];
  cx.drawImage(img, 0, 0);
  if (info.ghost) { cx.fillStyle = 'rgba(10,15,30,.45)'; cx.fillRect(0, 0, canvas.width, canvas.height); }
  const checks = stroke.checks.filter(c => c.phase === phase || (phase === 'back' && c.id === 'footLift'));
  const bad = id => checks.some(c => c.id === id && failed(c));
  drawSkeleton(cx, frame, map, info.ghost ? 'rgba(239,68,68,.8)' : WHITE, info.ghost ? 3 : 3);

  const L = stroke.backSide === 'l';
  const BH = L ? J.lh : J.rh, BK = L ? J.lk : J.rk, BA = L ? J.la : J.ra, FA = L ? J.ra : J.la;
  const kneeId = { ready: 'readyKnee', back: 'backKnee', contact: 'contactKnee', follow: 'followKnee', recover: 'recoverKnee' }[phase];
  const kc = checks.some(c => c.id === kneeId && c.unsure) ? '#cbd5e1' : bad(kneeId) ? BAD : OK;
  if (!info.ghost) {
    line(cx, map(frame[BH]), map(frame[BK]), kc, 7);
    line(cx, map(frame[BK]), map(frame[BA]), kc, 7);
    const kp = map(frame[BK]);
    cx.font = `bold ${Math.round(canvas.height / 22)}px 'Sofia Sans', system-ui`;
    cx.fillStyle = kc; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.lineWidth = 4;
    const txt = Math.round(angle(frame[BH], frame[BK], frame[BA])) + '°';
    const tx = kp[0] - info.fwd * canvas.height / 9 - (info.fwd > 0 ? 0 : 0);
    cx.strokeText(txt, tx - 20, kp[1] + 8); cx.fillText(txt, tx - 20, kp[1] + 8);
    // balance: middle of the feet vs shoulders
    const fm = map([(frame[J.la][0] + frame[J.ra][0]) / 2, Math.max(frame[J.la][1], frame[J.ra][1])]);
    line(cx, fm, [fm[0], map(frame[J.nose])[1] - 30], YEL, 3, [10, 8]);
    const sh = map([(frame[J.ls][0] + frame[J.rs][0]) / 2, (frame[J.ls][1] + frame[J.rs][1]) / 2]);
    const balBad = bad(phase === 'contact' ? 'contactBalance' : 'backBalance') && (phase === 'back' || phase === 'contact');
    cx.fillStyle = balBad ? BAD : OK; cx.beginPath(); cx.arc(...sh, canvas.height / 55, 0, 7); cx.fill();
    if ((phase === 'back' || phase === 'contact') && bad('footLift')) {
      cx.strokeStyle = BAD; cx.lineWidth = 5; cx.beginPath(); cx.arc(...map(frame[FA]), canvas.height / 28, 0, 7); cx.stroke();
    }
    if (phase === 'follow') {
      cx.strokeStyle = bad('followHand') ? BAD : OK; cx.lineWidth = 4;
      const w = map(frame[info.hand === 'right' ? J.rw : J.lw]);
      cx.beginPath(); cx.arc(...w, canvas.height / 40, 0, 7); cx.stroke();
    }
  } else {
    if (stage) { drawHumanOver(cx, stroke, phase, info, map, k, frame); return; }
    const g = correctedPose(frame, stroke, phase, info.C, info.torso, info.fwd, info.hand);
    drawFigure(cx, g, map, k, info.torso, OK, canvas.height / 70);
  }
}

// The solid figure of the correct technique
export function drawFigure(cx, g, map, k, torso, color, w) {
  const far = [[g.sh, g.oel, .8], [g.oel, g.ohand, .7], [g.hip, g.frontKnee, 1], [g.frontKnee, g.frontFoot, .9]];
  const near = [[g.hip, g.sh, 1.4], [g.hip, g.backKnee, 1.1], [g.backKnee, g.backFoot, 1], [g.sh, g.el, .9], [g.el, g.hand, .8]];
  for (const [a, b, s] of [...far, ...near]) line(cx, map(a), map(b), color, w * s);
  cx.fillStyle = color; cx.beginPath(); cx.arc(...map(g.head), g.headR * k, 0, 7); cx.fill();
  const bl = map([g.hand[0] + g.racketDir[0] * 0.25 * torso, g.hand[1] + g.racketDir[1] * 0.25 * torso]);
  line(cx, map(g.hand), bl, '#c98d52', w * 0.6);
  cx.fillStyle = '#e02b24'; cx.beginPath(); cx.arc(...bl, w * 1.75, 0, 7); cx.fill();
}

// ---------- the reference forehand on the "Το σωστό" and home screens
const ORDER = ['ready', 'back', 'contact', 'follow', 'recover'];
const STEP = [0.66, 0.52, 0.47, 0.62, 0.46];           // seconds from each phase to the next
const HOLD = 0;
const MODEL = (() => {                                // average proportions, torso = 100
  const f = Array.from({ length: 33 }, () => [0, 0, 1]);
  f[J.lk] = [0, -80, 1]; f[J.lh] = [0, -160, 1]; f[J.la] = [0, 0, 1]; f[J.ra] = [85, 0, 1];
  f[J.rs] = [0, -260, 1]; f[J.re] = [0, -200, 1]; f[J.rw] = [0, -148, 1];
  return f;
})();
export const strokeLength = STEP.reduce((a, b) => a + b + HOLD, 0);
export function phaseAt(t) {
  t %= strokeLength;
  for (let i = 0; i < 5; i++) { if (t < HOLD + STEP[i]) return { i, u: Math.max(0, t - HOLD) / STEP[i] }; t -= HOLD + STEP[i]; }
  return { i: 0, u: 0 };
}
export const phaseTime = i => STEP.slice(0, i).reduce((a, b) => a + b + HOLD, 0);

// The 3D player is loaded once, on first use. If the phone cannot show it, the line figure stays.
let stage = null, stageJob = null;
export function loadHuman() {
  return stageJob ||= import('./human.js').then(m => m.createStage(document.createElement('canvas'), new URL('./man.glb', import.meta.url).href, 'grid'))
    .then(s => (stage = s)).catch(e => { console.warn('3D player', e); stage = false; return false; });
}

export function drawReference(canvas, t, C, showKnee, view = 0, kind = 'power') {
  if (stage === false) return drawLines(canvas, t, C, showKnee);
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio);
  if (!w || !stage) return;
  t %= strokeLength;
  let i = 0, s = t;
  while (i < 4 && s >= HOLD + STEP[i]) s -= HOLD + STEP[i++];
  const r = stage.draw({ i, u: s / (HOLD + STEP[i]), targets: phaseTargets(C), kind, w, h, dpr, view, dt: t - phaseTime(2) });
  if (canvas.width !== r.canvas.width) canvas.width = r.canvas.width;
  if (canvas.height !== r.canvas.height) canvas.height = r.canvas.height;
  const cx = canvas.getContext('2d');
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, canvas.width, canvas.height); cx.drawImage(r.canvas, 0, 0);
  if (showKnee) {
    // the racket arm and its elbow angle, drawn over the figure
    const [S, E, H] = r.arm, col = kind === 'power' ? '#ff3b5c' : '#ffe04a';
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.strokeStyle = col; cx.lineWidth = 2.5; cx.lineCap = cx.lineJoin = 'round';
    cx.beginPath(); cx.moveTo(...S); cx.lineTo(...E); cx.lineTo(...H); cx.stroke();
    const a1 = Math.atan2(S[1] - E[1], S[0] - E[0]), a2 = Math.atan2(H[1] - E[1], H[0] - E[0]), turn = Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1));
    cx.beginPath(); cx.arc(...E, 13, a1, a1 + turn, turn < 0); cx.stroke();
    cx.font = '800 25px "Sofia Sans XC", sans-serif'; cx.fillStyle = col; cx.textAlign = 'center';
    // the number sits outside the bend, or beside the arm when it is folded
    let m = a1 + turn / 2 + Math.PI;
    if (Math.cos(m) * (r.body[0] - E[0]) + Math.sin(m) * (r.body[1] - E[1]) > 0) m += Math.PI;   // never over the body
    cx.lineJoin = 'round'; cx.lineWidth = 5; cx.strokeStyle = 'rgba(11,13,20,.85)';
    const lx = Math.min(w - 22, Math.max(22, E[0] + Math.cos(m) * 40)), ly = E[1] + Math.sin(m) * 32 + 8;
    cx.strokeText(Math.round(r.elbowDeg) + '°', lx, ly);
    cx.fillText(Math.round(r.elbowDeg) + '°', lx, ly);
  }
  if (showKnee && Math.abs(view) < 60) {
    const { i: a, u } = phaseAt(t), T = phaseTargets(C), k = T[ORDER[a]].knee + (T[ORDER[(a + 1) % 5]].knee - T[ORDER[a]].knee) * u;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.font = '800 30px "Sofia Sans XC", sans-serif'; cx.fillStyle = '#ffb469'; cx.textAlign = 'right';
    cx.fillText(Math.round(k) + '°', r.knee[0] - 26, r.knee[1] + 10);
  }
}

// Elbow angle of the reference stroke in one phase, or null before the player has loaded
export const refElbow = (phase, C, kind) => stage ? stage.measure(phase, phaseTargets(C), kind).elbow : null;

// The 3D player over a photo, standing on the player's back foot, at the player's size
function drawHumanOver(cx, stroke, phase, info, map, k, frame) {
  const L = stroke.backSide === 'l', BA = L ? J.la : J.ra;
  const cut = stage.cutout({ phase, targets: phaseTargets(info.C), kind: info.kind, px: 1000, left: info.hand === 'left', facing: info.fwd });
  const d = (f, a, b) => Math.hypot(f[a][0] - f[b][0], f[a][1] - f[b][1]);
  // the longest view of each leg over the stroke, so a turned leg does not shrink the figure
  const legs = Math.max(...info.around.map(f => Math.max(d(f, J.lh, J.lk) + d(f, J.lk, J.la), d(f, J.rh, J.rk) + d(f, J.rk, J.ra))));
  const metre = (legs + info.torso) / (cut.limbs.thigh + cut.limbs.shin + cut.limbs.torso) * k, q = metre / cut.metre;
  const [x, y] = map([frame[BA][0], Math.max(...info.around.map(f => Math.max(f[J.la][1], f[J.ra][1])))]);
  // step back if the racket would leave the picture
  const end = x + (cut.reach - cut.foot[0]) * q, W = cx.canvas.width, over = info.fwd > 0 ? Math.max(0, end - W + 6) : Math.min(0, end - 6);
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(cut.canvas, x - over - cut.foot[0] * q, y - Math.max(cut.foot[1], cut.front[1]) * q, 1000 * q, 1000 * q);
}

function drawLines(canvas, t, C, showKnee) {
  const W = canvas.clientWidth, H = canvas.clientHeight, d = devicePixelRatio;
  if (!W) return;
  if (canvas.width !== Math.round(W * d)) canvas.width = Math.round(W * d);
  if (canvas.height !== Math.round(H * d)) canvas.height = Math.round(H * d);
  const cx = canvas.getContext('2d');
  cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, W, H);
  const { i, u } = phaseAt(t), T = phaseTargets(C), a = T[ORDER[i]], b = T[ORDER[(i + 1) % 5]], e = u * u * (3 - 2 * u);
  const tg = Object.fromEntries(Object.keys(a).map(k => [k, a[k] + (b[k] - a[k]) * e]));
  const g = correctedPose(MODEL, { backSide: 'l' }, null, C, 100, 1, 'right', tg);
  const k = H / 352, floor = H - 14, x0 = W * 0.3;
  const map = p => [x0 + p[0] * k, floor + p[1] * k];
  // table seen from the side: white edge, net
  const tx = x0 + 165 * k, ty = floor - 122 * k;
  cx.fillStyle = '#143c7c'; cx.fillRect(tx, ty, W - tx + 10, 9 * k); cx.fillRect(tx + 34 * k, ty, 7 * k, 122 * k);
  line(cx, [tx, ty], [W + 10, ty], '#fff', 3.5);
  const nx = Math.min(W - 14, tx + 150 * k);
  line(cx, [nx, ty], [nx, ty - 26 * k], '#fff', 2);
  line(cx, [0, floor + 6 * k], [W, floor + 6 * k], 'rgba(255,255,255,.35)', 2);
  // the ball meets the racket at contact, then flies over the net
  const tc = phaseTime(2) + HOLD / 2, dt = t % strokeLength - tc, gc = correctedPose(MODEL, { backSide: 'l' }, null, C, 100, 1, 'right', T.contact);
  const hit = map([gc.hand[0] + gc.racketDir[0] * 25 + 12, gc.hand[1] + gc.racketDir[1] * 25]);
  if (dt > -0.3 && dt < 0.55) {
    const s = dt < 0 ? -dt / 0.3 : dt / 0.4, end = dt < 0 ? [tx + 60 * k, ty - 6 * k] : [W + 30, ty - 40 * k];
    const x = hit[0] + (end[0] - hit[0]) * s, y = hit[1] + (end[1] - hit[1]) * s - Math.sin(Math.min(1, s) * Math.PI) * 26 * k;
    cx.fillStyle = '#ff8a1f'; cx.beginPath(); cx.arc(x, y, 6.5 * k + 1, 0, 7); cx.fill();
  }
  drawFigure(cx, g, map, k, 100, '#fff', 11 * k);
  if (showKnee) {
    const kp = map(g.backKnee);
    cx.font = `800 ${Math.round(30 * k + 4)}px "Sofia Sans XC", sans-serif`; cx.fillStyle = '#ffb469'; cx.textAlign = 'right';
    cx.fillText(Math.round(tg.knee) + '°', kp[0] - 16 * k, kp[1] + 6);
  }
}

// Live skeleton over the playing video
export function drawLive(canvas, video, frame, frameW) {
  const cx = canvas.getContext('2d');
  canvas.width = video.clientWidth * devicePixelRatio; canvas.height = video.clientHeight * devicePixelRatio;
  cx.clearRect(0, 0, canvas.width, canvas.height);
  if (!frame) return;
  const k = canvas.width / frameW;
  drawSkeleton(cx, frame, p => [p[0] * k, p[1] * k], '#facc15', 3 * devicePixelRatio);
}
