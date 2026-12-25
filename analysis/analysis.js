// Forehand analysis from pose landmarks (MediaPipe 33-point layout, pixel coordinates).
// Pure functions only, so the same code runs in the browser and in tests.

export const J = { nose: 0, ls: 11, rs: 12, le: 13, re: 14, lw: 15, rw: 16, lh: 23, rh: 24, lk: 25, rk: 26, la: 27, ra: 28 };

// Default criteria. The coach can change every number from the settings screen.
export const DEFAULTS = {
  readyKnee: [130, 150],
  backKnee: [110, 130],
  contactKneeMax: 150,
  followKneeMax: 160,
  trunkBack: [0, 35],       // degrees, + = leaning towards the table
  balanceMin: -0.15,        // shoulders vs middle of the feet, in torso lengths (+ = towards the table)
  footLiftMax: 0.25,        // front ankle above its floor level, in torso lengths
  handHighMax: 0.5,         // hand above the nose at the end of the stroke, in torso lengths
  speedThreshold: 7,        // racket-hand speed (torso lengths / s) that counts as a stroke
  kneeTolerance: 5,         // degrees of slack on every knee range
};

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const len = a => Math.hypot(a[0], a[1]);
const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const pct = (xs, q) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

export function angle(a, b, c) {
  const v1 = sub(a, b), v2 = sub(c, b);
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (len(v1) * len(v2) || 1);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}

// Same angle from MediaPipe's 3D estimate (metres). Too noisy to replace the 2D angle,
// but good at showing when the camera view distorts it.
export function angle3(a, b, c) {
  const u = a.map((v, i) => v - b[i]), w = c.map((v, i) => v - b[i]);
  const cos = u.reduce((s, v, i) => s + v * w[i], 0) / (Math.hypot(...u) * Math.hypot(...w) || 1);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}
const UNSURE_GAP = 12;      // degrees between 2D and 3D before a knee verdict can be doubted
const DIAGONAL_GAP = 11;    // median gap over the video that means the camera is not side-on
export const failed = c => !c.ok && !c.unsure;

// frames: array of (null | array of 33 [x, y, visibility]). Gaps are filled by linear interpolation.
export function fillGaps(frames) {
  const n = frames.length, out = frames.map(f => f && f.map(p => p.slice()));
  const first = out.findIndex(f => f);
  if (first < 0) return out;
  let last = first;
  for (let i = 0; i < first; i++) out[i] = out[first].map(p => p.slice());
  for (let i = first + 1; i < n; i++) {
    if (!out[i]) continue;
    for (let j = last + 1; j < i; j++) {
      const u = (j - last) / (i - last);
      out[j] = out[last].map((p, k) => [p[0] + (out[i][k][0] - p[0]) * u, p[1] + (out[i][k][1] - p[1]) * u, 0]);
    }
    last = i;
  }
  for (let i = last + 1; i < n; i++) out[i] = out[last].map(p => p.slice());
  return out;
}

export function analyze(rawFrames, fps, opts = {}) {
  const C = { ...DEFAULTS, ...(opts.criteria || {}) };
  const F = fillGaps(rawFrames);
  const n = F.length;
  if (!n || !F[0]) return { error: 'no-player' };
  const seen = rawFrames.filter(Boolean).length;
  if (seen < n * 0.5) return { error: 'player-lost', seen, n };

  const world = opts.world || [];
  const P = (i, j) => F[i][j];
  const hip = i => mid(P(i, J.lh), P(i, J.rh));
  const sh = i => mid(P(i, J.ls), P(i, J.rs));
  const torso = median(F.map((_, i) => len(sub(sh(i), hip(i)))));

  // racket hand: the setting, or the wrist that moves more
  const speedOf = j => {
    const v = [0];
    for (let i = 1; i < n; i++) v.push(len(sub(P(i, j), P(i - 1, j))) * fps / torso);
    return v.map((_, i) => (v[Math.max(0, i - 1)] + v[i] + v[Math.min(n - 1, i + 1)]) / 3);
  };
  const sL = speedOf(J.lw), sR = speedOf(J.rw);
  const hand = opts.hand || (sR.reduce((a, b) => a + b) >= sL.reduce((a, b) => a + b) ? 'right' : 'left');
  const W = hand === 'right' ? J.rw : J.lw, S_ = hand === 'right' ? J.rs : J.ls, E = hand === 'right' ? J.re : J.le;
  const sp = hand === 'right' ? sR : sL;

  // stroke peaks: local maxima of racket-hand speed
  const peaks = [];
  let lastPeak = -1e9;
  for (let i = 3; i < n - 3; i++) {
    const win = sp.slice(i - 3, i + 4);
    if (sp[i] > C.speedThreshold && sp[i] === Math.max(...win) && i - lastPeak > 0.45 * fps) { peaks.push(i); lastPeak = i; }
  }

  // which way is the table: the racket hand swings towards it in a forehand
  let fwd = opts.tableSide === 'left' ? -1 : opts.tableSide === 'right' ? 1 : 0;
  if (!fwd) {
    let s = 0;
    for (const p of peaks) s += P(Math.min(n - 1, p + 2), W)[0] - P(Math.max(0, p - 2), W)[0];
    fwd = s >= 0 ? 1 : -1;
  }
  const fx = v => v * fwd;    // turns any x difference into "towards the table is positive"

  // feet: the back foot is the one further from the table
  const secs = s => Math.round(s * fps);
  const strokes = [];
  for (const p of peaks) {
    const a = Math.max(0, p - secs(0.6)), b = Math.min(n - 1, p + secs(0.6));
    const pre = []; for (let i = Math.max(0, p - secs(0.5)); i < p; i++) pre.push(i);
    if (pre.length < 3) continue;
    // forehand = the racket hand goes behind the hips before the hit
    const back = pre.reduce((m, i) => fx(P(i, W)[0] - hip(i)[0]) < fx(P(m, W)[0] - hip(m)[0]) ? i : m, pre[0]);
    const behind = fx(P(back, W)[0] - hip(back)[0]) / torso;
    const type = behind < -0.25 ? 'FH' : 'other';
    if (type !== 'FH') { strokes.push({ peak: p, t: p / fps, type }); continue; }

    let follow = p;
    for (let i = p; i <= Math.min(n - 1, p + secs(0.4)); i++) if (P(i, W)[1] < P(follow, W)[1]) follow = i;
    const contact = Math.max(back + 1, p - Math.max(1, secs(0.06)));
    const ready = Math.max(0, back - secs(0.3));
    const recover = Math.min(n - 1, follow + secs(0.3));

    const lAnkleX = median(range(a, b).map(i => P(i, J.la)[0])), rAnkleX = median(range(a, b).map(i => P(i, J.ra)[0]));
    const backSide = fx(lAnkleX) < fx(rAnkleX) ? 'l' : 'r';
    const BH = backSide === 'l' ? J.lh : J.rh, BK = backSide === 'l' ? J.lk : J.rk, BA = backSide === 'l' ? J.la : J.ra;
    const FA = backSide === 'l' ? J.ra : J.la;
    const ground = pct(range(Math.max(0, p - secs(1)), Math.min(n - 1, p + secs(1))).map(i => P(i, FA)[1]), 0.95);

    const m = i => ({
      frame: i, t: i / fps,
      knee: angle(P(i, BH), P(i, BK), P(i, BA)),
      knee3: world[i] ? angle3(world[i][BH], world[i][BK], world[i][BA]) : NaN,
      trunk: Math.atan2(fx(sh(i)[0] - hip(i)[0]), hip(i)[1] - sh(i)[1]) * 180 / Math.PI,
      balance: fx(sh(i)[0] - mid(P(i, J.la), P(i, J.ra))[0]) / torso,
      footLift: (ground - P(i, FA)[1]) / torso,
      handHigh: (P(i, J.nose)[1] - P(i, W)[1]) / torso,
      elbow: angle(P(i, S_), P(i, E), P(i, W)),
    });
    const ph = { ready: m(ready), back: m(back), contact: m(contact), follow: m(follow), recover: m(recover) };
    strokes.push({ peak: p, t: p / fps, type, backSide, phases: ph, checks: evaluate(ph, C) });
  }

  const fh = strokes.filter(s => s.type === 'FH');
  const gaps = [];
  world.forEach((w, i) => {
    if (!w || !rawFrames[i]) return;
    for (const [h, k, a] of [[J.lh, J.lk, J.la], [J.rh, J.rk, J.ra]])
      if (Math.min(P(i, k)[2], P(i, a)[2]) > 0.5) gaps.push(Math.abs(angle(P(i, h), P(i, k), P(i, a)) - angle3(w[h], w[k], w[a])));
  });
  const viewGap = median(gaps);
  return { viewGap, diagonal: viewGap > DIAGONAL_GAP, fps, n, torso, hand, fwd, strokes, forehands: fh.length, issues: summarize(fh), criteria: C };
}

function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }

// Every check: phase, id, pass, measured value
export function evaluate(ph, C) {
  const tol = C.kneeTolerance;
  const inR = (v, [lo, hi]) => v >= lo - tol && v <= hi + tol;
  // a knee verdict is unsure when 2D and 3D are far apart and lead to different answers
  const knee = (id, phase, test) => {
    const { knee: v, knee3 } = ph[phase], ok = test(v);
    return { id, phase, ok, v, unsure: Number.isFinite(knee3) && Math.abs(v - knee3) > UNSURE_GAP && test(knee3) !== ok };
  };
  return [
    knee('readyKnee', 'ready', v => inR(v, C.readyKnee)),
    knee('backKnee', 'back', v => v <= C.backKnee[1] + tol),
    { id: 'backTrunk', phase: 'back', ok: ph.back.trunk >= C.trunkBack[0] - 5 && ph.back.trunk <= C.trunkBack[1] + 5, v: ph.back.trunk },
    { id: 'backBalance', phase: 'back', ok: ph.back.balance >= C.balanceMin, v: ph.back.balance },
    { id: 'contactBalance', phase: 'contact', ok: ph.contact.balance >= C.balanceMin, v: ph.contact.balance },
    { id: 'footLift', phase: 'contact', ok: Math.max(ph.back.footLift, ph.contact.footLift) <= C.footLiftMax, v: Math.max(ph.back.footLift, ph.contact.footLift) },
    knee('contactKnee', 'contact', v => v <= C.contactKneeMax + tol),
    knee('followKnee', 'follow', v => v < C.followKneeMax + tol),
    { id: 'followHand', phase: 'follow', ok: ph.follow.handHigh <= C.handHighMax, v: ph.follow.handHigh },
    { id: 'followTrunk', phase: 'follow', ok: ph.follow.trunk >= -5, v: ph.follow.trunk },
    knee('recoverKnee', 'recover', v => inR(v, C.readyKnee)),
  ];
}

// What each check means for the player, and what to tell them
export const ISSUES = {
  backBalance: { title: 'Γέρνει πίσω στην προετοιμασία', tip: 'Το σώμα να μένει πάνω από τα πόδια. Χαμηλώνει με τα γόνατα, όχι γέρνοντας πίσω.', rank: 1 },
  contactBalance: { title: 'Χτυπάει με το σώμα πίσω', tip: 'Στην επαφή το βάρος περνά μπροστά, προς το τραπέζι.', rank: 2 },
  footLift: { title: 'Το μπροστινό πόδι σηκώνεται', tip: 'Και τα δύο πόδια πατάνε μέχρι μετά την επαφή. Από εκεί σπρώχνει.', rank: 3 },
  backKnee: { title: 'Δεν λυγίζει το πίσω γόνατο', tip: 'Κάθεται στο πίσω πόδι πριν από κάθε χτύπημα, σαν να πάει να κάτσει σε καρέκλα.', rank: 4 },
  backTrunk: { title: 'Ο κορμός δεν είναι μπροστά', tip: 'Κορμός ελαφρά μπροστά (20–30°), πλάτη ίσια.', rank: 5 },
  contactKnee: { title: 'Ίσια πόδια στην επαφή', tip: 'Τα γόνατα μένουν λυγισμένα ενώ σπρώχνει προς τη μπάλα.', rank: 6 },
  followKnee: { title: 'Σηκώνεται στο τελείωμα', tip: 'Μετά το χτύπημα μένει χαμηλά, δεν ισιώνει τα πόδια.', rank: 7 },
  followTrunk: { title: 'Γέρνει πίσω στο τελείωμα', tip: 'Το βάρος τελειώνει στο μπροστινό πόδι, ο κορμός δεν πάει πίσω.', rank: 8 },
  followHand: { title: 'Το χέρι τελειώνει πολύ ψηλά', tip: 'Το χέρι σταματά στο ύψος του μετώπου. Η ρακέτα μπορεί να βγαίνει πάνω από το κεφάλι.', rank: 9 },
  readyKnee: { title: 'Όρθιος στη θέση αναμονής', tip: 'Πριν από κάθε μπάλα γόνατα λυγισμένα, βάρος στις μύτες.', rank: 10 },
  recoverKnee: { title: 'Δεν ξαναχαμηλώνει μετά', tip: 'Μετά το χτύπημα γυρνά αμέσως χαμηλά, με τη ρακέτα μπροστά.', rank: 11 },
};

export function summarize(fh) {
  if (!fh.length) return [];
  const ids = Object.keys(ISSUES);
  return ids.map(id => {
    const vals = fh.map(s => s.checks.find(c => c.id === id)).filter(c => !c.unsure);
    const bad = vals.filter(failed).length, of = vals.length;
    // too few clear views of this criterion: say nothing rather than guess
    if (of < fh.length * 0.4) return { id, share: 0 };
    return { id, ...ISSUES[id], share: bad / of, bad, of, median: median(vals.map(c => c.v)) };
  }).filter(x => x.share >= 0.3).sort((a, b) => b.share - a.share || a.rank - b.rank);
}

// Share of strokes that miss each criterion, for comparing two sessions
export function missShares(result) {
  const fh = result.strokes.filter(s => s.type === 'FH');
  return Object.fromEntries(Object.keys(ISSUES).map(id => {
    const cs = fh.map(s => s.checks.find(c => c.id === id)).filter(c => !c.unsure);
    return [id, cs.length ? cs.filter(failed).length / cs.length : NaN];
  }));
}

// One number per session for the history chart
export function sessionStats(result) {
  const fh = result.strokes.filter(s => s.type === 'FH');
  return {
    forehands: fh.length,
    backKnee: median(fh.map(s => s.phases.back.knee)),
    balanceOk: fh.length ? fh.filter(s => s.checks.find(c => c.id === 'backBalance').ok).length / fh.length : NaN,
    score: fh.length ? fh.reduce((a, s) => a + s.checks.filter(c => c.ok && !c.unsure).length / s.checks.filter(c => !c.unsure).length, 0) / fh.length : NaN,
  };
}

// Joint angles of the correct forehand in each phase
export const phaseTargets = C => ({
  ready: { w: 0.5, knee: avg(C.readyKnee), tr: 22, ua: 30, fa: 70, ou: 40, of: 95 },
  back: { w: 0.3, knee: avg(C.backKnee), tr: 28, ua: -40, fa: -30, ou: 70, of: 110 },
  contact: { w: 0.5, knee: Math.min(C.contactKneeMax - 15, 130), tr: 22, ua: 70, fa: 85, ou: 40, of: 75 },
  follow: { w: 0.68, knee: Math.min(C.followKneeMax - 15, 145), tr: 16, ua: 100, fa: 230, ou: 75, of: 85 },
  recover: { w: 0.5, knee: avg(C.readyKnee), tr: 22, ua: 30, fa: 70, ou: 40, of: 95 },
});

// A corrected pose for drawing the green figure: the player's limb lengths and feet, target angles
export function correctedPose(frame, stroke, phase, C, torso, fwd, hand, tgt) {
  const backL = stroke.backSide === 'l';
  const BH = backL ? J.lh : J.rh, BK = backL ? J.lk : J.rk, BA = backL ? J.la : J.ra, FA = backL ? J.ra : J.la;
  const T = len(sub(frame[BK], frame[BH])), S = len(sub(frame[BA], frame[BK]));
  const ground = Math.max(frame[J.la][1], frame[J.ra][1]);
  const backFoot = [frame[BA][0], ground];
  const stance = Math.max(0.45 * torso, Math.abs(frame[FA][0] - frame[BA][0]));
  const frontFoot = [backFoot[0] + fwd * stance, ground];
  const target = tgt || phaseTargets(C)[phase];
  const d = Math.sqrt(T * T + S * S - 2 * T * S * Math.cos(target.knee * Math.PI / 180));
  const hx = backFoot[0] + target.w * (frontFoot[0] - backFoot[0]);
  const hy = backFoot[1] - Math.sqrt(Math.max(d * d - (hx - backFoot[0]) ** 2, 1));
  const hipP = [hx, hy];
  const dir = (a, f = 1) => [Math.sin(a * Math.PI / 180) * fwd * f, Math.cos(a * Math.PI / 180) * f];
  const tr = [Math.sin(target.tr * Math.PI / 180) * fwd, -Math.cos(target.tr * Math.PI / 180)];
  const shP = add(hipP, [tr[0] * torso, tr[1] * torso]);
  const head = add(shP, [tr[0] * torso * 0.42, tr[1] * torso * 0.42]);
  const W = hand === 'right' ? J.rw : J.lw, Sx = hand === 'right' ? J.rs : J.ls, Ex = hand === 'right' ? J.re : J.le;
  const U = len(sub(frame[Ex], frame[Sx])), Fa = len(sub(frame[W], frame[Ex]));
  const el = add(shP, dir(target.ua, U)), hnd = add(el, dir(target.fa, Fa));
  const oel = add(shP, dir(target.ou, U * 0.95)), ohnd = add(oel, dir(target.of, Fa * 0.95));
  const leg = (h, f) => {
    const v = sub(f, h), dd = Math.min(len(v), T + S - 0.5);
    const a = Math.acos((T * T + dd * dd - S * S) / (2 * T * dd)), base = Math.atan2(v[1], v[0]);
    const k1 = add(h, [T * Math.cos(base + a), T * Math.sin(base + a)]), k2 = add(h, [T * Math.cos(base - a), T * Math.sin(base - a)]);
    return fwd * k1[0] > fwd * k2[0] ? k1 : k2;
  };
  const racketDir = dir(target.fa + (target.fa > 200 ? -50 : 10));
  return { hip: hipP, sh: shP, head, headR: torso * 0.2, backKnee: leg(hipP, backFoot), frontKnee: leg(hipP, frontFoot), backFoot, frontFoot, el, hand: hnd, oel, ohand: ohnd, racketDir, knee: target.knee, trunk: target.tr };
}
const avg = ([a, b]) => (a + b) / 2;
