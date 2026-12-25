import { J, angle, correctedPose, failed } from './analysis.js';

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
    cx.font = `bold ${Math.round(canvas.height / 22)}px Figtree, system-ui`;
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
    const g = correctedPose(frame, stroke, phase, info.C, info.torso, info.fwd, info.hand);
    const G = OK, w = canvas.height / 70;
    for (const [a, b, s] of [[g.sh, g.oel, .8], [g.oel, g.ohand, .7], [g.hip, g.frontKnee, 1], [g.frontKnee, g.frontFoot, .9],
      [g.hip, g.sh, 1.4], [g.hip, g.backKnee, 1.1], [g.backKnee, g.backFoot, 1], [g.sh, g.el, .9], [g.el, g.hand, .8]]) line(cx, map(a), map(b), G, w * s);
    cx.fillStyle = G; cx.beginPath(); cx.arc(...map(g.head), g.headR * k, 0, 7); cx.fill();
    const bl = map([g.hand[0] + g.racketDir[0] * 0.25 * info.torso, g.hand[1] + g.racketDir[1] * 0.25 * info.torso]);
    line(cx, map(g.hand), bl, '#7c5a3a', w * 0.6);
    cx.fillStyle = '#dc2626'; cx.beginPath(); cx.arc(...bl, canvas.height / 40, 0, 7); cx.fill();
    cx.fillStyle = '#fff';
    for (const p of [g.hip, g.backKnee, g.frontKnee, g.sh, g.el, g.hand]) { cx.beginPath(); cx.arc(...map(p), w * 0.55, 0, 7); cx.fill(); }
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
