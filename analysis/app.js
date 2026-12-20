import { analyze, DEFAULTS, ISSUES, sessionStats } from './analysis.js';
import { loadVideo, detectPeople, track, still } from './pose.js';
import { drawPhase, drawSkeleton, drawLive } from './draw.js';
import * as db from './store.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PHASES = [['ready', 'Αναμονή'], ['back', 'Προετοιμασία'], ['contact', 'Επαφή'], ['follow', 'Τελείωμα'], ['recover', 'Επαναφορά']];
const CHECK_TEXT = {
  readyKnee: ['Γόνατα λυγισμένα', v => `${Math.round(v)}°`],
  backKnee: ['Πίσω γόνατο λυγισμένο', v => `${Math.round(v)}°`],
  backTrunk: ['Κορμός ελαφρά μπροστά', v => `${Math.round(v)}° ${v < 0 ? 'πίσω' : 'μπροστά'}`],
  backBalance: ['Σώμα πάνω από τα πόδια', v => v < 0 ? 'γέρνει πίσω' : 'σε ισορροπία'],
  contactBalance: ['Σώμα πάνω από τα πόδια', v => v < 0 ? 'γέρνει πίσω' : 'σε ισορροπία'],
  footLift: ['Και τα δύο πόδια κάτω', v => v > 0.25 ? 'μπροστινό στον αέρα' : 'πατάνε'],
  contactKnee: ['Γόνατα λυγισμένα στην επαφή', v => `${Math.round(v)}°`],
  followKnee: ['Δεν σηκώνεται', v => `γόνατο ${Math.round(v)}°`],
  followHand: ['Χέρι στο ύψος του μετώπου', v => v > 0.5 ? 'πολύ ψηλά' : 'σωστό ύψος'],
  followTrunk: ['Κορμός δεν πάει πίσω', v => `${Math.round(v)}°`],
  recoverKnee: ['Ξανά χαμηλά', v => `${Math.round(v)}°`],
};

let criteria = { ...DEFAULTS }, prefs = { fps: 30, model: 'full', table: '' };
let liveVideo = null;          // { sessionId, url } — only while the app is open
let stack = [];

// ---------- navigation
function show(id, title, push = true) {
  for (const s of ['home', 'new', 'report', 'playerView', 'settings']) $(s).hidden = s !== id;
  $('title').textContent = title;
  if (push) stack.push([id, title]);
  $('back').hidden = stack.length < 2;
  $('toSettings').hidden = id === 'settings';
  scrollTo(0, 0);
}
$('back').onclick = () => {
  stack.pop();
  const [id, title] = stack[stack.length - 1] || ['home', 'Ανάλυση τεχνικής'];
  if (id === 'home') renderHome(); else if (id === 'playerView') openPlayer(currentPlayer, false); else show(id, title, false);
};
$('toSettings').onclick = () => { renderSettings(); show('settings', 'Ρυθμίσεις'); };

function ask(text) {
  $('dlgText').textContent = text; $('dlg').showModal();
  return new Promise(r => { $('dlgYes').onclick = () => { $('dlg').close(); r(true); }; $('dlgNo').onclick = () => { $('dlg').close(); r(false); }; });
}

// ---------- home
async function renderHome() {
  stack = [];
  show('home', 'Ανάλυση τεχνικής');
  const players = await db.all('players');
  const sessions = await db.all('sessions');
  $('homeEmpty').hidden = players.length > 0;
  $('players').innerHTML = players.sort((a, b) => a.name.localeCompare(b.name, 'el')).map(p => {
    const ss = sessions.filter(s => s.playerId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    const last = ss[0];
    const sc = last ? Math.round(sessionStats(runAnalysis(last)).score * 100) + '%' : '–';
    return `<button class="pl" data-id="${esc(p.id)}"><span><b>${esc(p.name)}</b><span class="mute">${ss.length} ${ss.length === 1 ? 'ανάλυση' : 'αναλύσεις'}${last ? ' · τελευταία ' + new Date(last.date).toLocaleDateString('el-GR') : ''}</span></span><span class="sc">${sc}</span></button>`;
  }).join('');
}
$('players').onclick = e => { const b = e.target.closest('.pl'); if (b) openPlayer(b.dataset.id); };

// ---------- new analysis
let ctrl = null;
$('newAnalysis').onclick = async () => {
  const players = await db.all('players');
  $('playerSel').innerHTML = players.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('') + '<option value="">Νέος παίκτης…</option>';
  if (currentPlayer && players.some(p => p.id === currentPlayer)) $('playerSel').value = currentPlayer;
  syncPlayerSel(players);
  $('file').value = ''; $('pickCard').hidden = true; $('runCard').hidden = true;
  show('new', 'Νέα ανάλυση');
};
async function syncPlayerSel(players) {
  players ??= await db.all('players');
  const id = $('playerSel').value;
  $('newPlayerBox').hidden = !!id;
  const p = players.find(x => x.id === id);
  if (p) $('handSel').value = p.hand || 'right';
}
$('playerSel').onchange = () => syncPlayerSel();

$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  let pid = $('playerSel').value;
  if (!pid) {
    const name = $('playerName').value.trim();
    if (!name) { $('playerName').focus(); $('file').value = ''; alertNote('Γράψε πρώτα το όνομα του παίκτη.'); return; }
    pid = db.uid();
    await db.put('players', { id: pid, name, hand: $('handSel').value });
  } else {
    const p = await db.get('players', pid);
    p.hand = $('handSel').value; await db.put('players', p);
  }
  currentPlayer = pid;
  let v;
  try { v = await loadVideo(file); } catch { alertNote('Δεν μπόρεσα να ανοίξω αυτό το βίντεο.'); return; }
  $('pickCard').hidden = false; $('pickNote').textContent = 'Φορτώνω το μοντέλο και ψάχνω άτομα στο πρώτο καρέ…';
  $('pickCard').scrollIntoView({ behavior: 'smooth' });
  let found;
  try {
    for (const t of [0.3, 1, 2, Math.max(0, v.duration / 2)]) { found = await detectPeople(v, Math.min(t, v.duration - 0.05), prefs.model); if (found.people.length) break; }
  } catch (e) { $('pickNote').textContent = 'Το μοντέλο δεν φόρτωσε. Χρειάζεται σύνδεση στο ίντερνετ την πρώτη φορά.'; return; }
  const pc = $('pickCanvas'), cx = pc.getContext('2d');
  pc.width = found.canvas.width; pc.height = found.canvas.height;
  cx.drawImage(found.canvas, 0, 0);
  if (!found.people.length) { $('pickNote').textContent = 'Δεν βρήκα κανέναν στο βίντεο. Δοκίμασε λήψη με όλο το σώμα στο κάδρο.'; return; }
  found.people.forEach((p, i) => drawSkeleton(cx, p, q => q, ['#facc15', '#38bdf8', '#f472b6'][i], 4));
  $('pickNote').textContent = found.people.length === 1 ? 'Βρήκα έναν παίκτη. Πάτησε πάνω του για να ξεκινήσει η ανάλυση.' : `Βρήκα ${found.people.length} άτομα. Πάτησε πάνω σε αυτόν που θέλεις να αναλύσεις.`;
  pc.onclick = e => {
    const r = pc.getBoundingClientRect();
    const x = (e.clientX - r.left) * pc.width / r.width, y = (e.clientY - r.top) * pc.height / r.height;
    const c = p => [(p[23][0] + p[24][0]) / 2, (p[23][1] + p[24][1]) / 2];
    const best = found.people.reduce((a, p) => Math.hypot(c(p)[0] - x, c(p)[1] - y) < Math.hypot(c(a)[0] - x, c(a)[1] - y) ? p : a);
    pc.onclick = null;
    run(file, v, c(best), pid);
  };
};

function alertNote(t) { $('pickCard').hidden = false; $('pickNote').textContent = t; }

async function run(file, v, start, pid) {
  $('runCard').hidden = false; $('runTitle').textContent = 'Ανάλυση…';
  $('runCard').scrollIntoView({ behavior: 'smooth' });
  ctrl = new AbortController();
  const hand = $('handSel').value;
  try {
    const fps = +prefs.fps;
    const tr = await track(v, {
      fps, variant: prefs.model, start, signal: ctrl.signal,
      onProgress: (f, eta) => { $('runBar').style.width = (f * 100).toFixed(1) + '%'; $('runNote').textContent = `${Math.round(f * 100)}% · περίπου ${fmtTime(eta)} ακόμα`; },
    });
    $('runNote').textContent = 'Βρίσκω τα χτυπήματα…';
    const session = { id: db.uid(), playerId: pid, date: new Date().toISOString(), file: file.name, duration: v.duration, width: tr.width, height: tr.height, fps, hand, table: prefs.table, frames: tr.frames, stills: {}, feedback: {} };
    const res = runAnalysis(session);
    if (res.error) { $('runTitle').textContent = 'Η ανάλυση δεν ολοκληρώθηκε'; $('runNote').textContent = res.error === 'player-lost' ? 'Ο παίκτης χάθηκε από το κάδρο στο μεγαλύτερο μέρος του βίντεο.' : 'Δεν βρέθηκε παίκτης.'; return; }
    const fh = res.strokes.filter(s => s.type === 'FH');
    if (!fh.length) { $('runTitle').textContent = 'Δεν βρήκα forehand'; $('runNote').textContent = 'Δοκίμασε λήψη από το πλάι, με όλο το σώμα στο κάδρο. Αν το τραπέζι είναι στην άλλη πλευρά, άλλαξέ το στις ρυθμίσεις.'; return; }
    // stills: up to 24 forehands spread across the video
    const pickN = Math.min(24, fh.length), picked = [...new Set(Array.from({ length: pickN }, (_, i) => fh[Math.round(i * (fh.length - 1) / Math.max(1, pickN - 1))]))];
    for (let i = 0; i < picked.length; i++) {
      $('runNote').textContent = `Φωτογραφίες φάσεων ${i + 1}/${picked.length}…`;
      $('runBar').style.width = (100 * (i + 1) / picked.length) + '%';
      const s = picked[i], box = cropBox(session.frames, Object.values(s.phases).map(p => p.frame), tr.width, tr.height);
      const imgs = {};
      for (const [ph] of PHASES) imgs[ph] = await still(tr.thumbs[s.phases[ph].frame], tr.thumbScale, box);
      session.stills[s.peak] = { box, imgs };
    }
    await db.put('sessions', session);
    if (liveVideo) URL.revokeObjectURL(liveVideo.url);
    liveVideo = { sessionId: session.id, url: v.src };
    stack = [['home', 'Ανάλυση τεχνικής']];
    await openPlayer(pid);
    openReport(session.id);
  } catch (e) {
    if (e.message === 'cancelled') { renderHome(); return; }
    $('runTitle').textContent = 'Κάτι πήγε στραβά'; $('runNote').textContent = String(e.message || e);
  }
}
$('cancel').onclick = () => ctrl?.abort();
const fmtTime = s => s > 90 ? Math.round(s / 60) + ' λεπτά' : Math.max(1, Math.round(s)) + ' δευτ.';

function cropBox(frames, idx, W, H) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const i of idx) for (const p of frames[i] || []) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const h = Math.min(H, (y1 - y0) * 1.35), w = Math.min(W, Math.max(h * 0.62, (x1 - x0) * 1.25));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - (y1 - y0) * 0.05;
  const x = Math.max(0, Math.min(W - w, cx - w / 2)), y = Math.max(0, Math.min(H - h, cy - h / 2));
  return { x, y, w, h };
}

function runAnalysis(s) {
  return analyze(s.frames, s.fps, { criteria, hand: s.hand, tableSide: s.table || undefined });
}

// ---------- report
let current = null, ghost = false, sel = null;
async function openReport(id, push = true) {
  const s = await db.get('sessions', id);
  const p = await db.get('players', s.playerId);
  const r = runAnalysis(s);
  current = { s, p, r };
  show('report', p.name, push);
  const fh = r.strokes.filter(x => x.type === 'FH');
  const st = sessionStats(r);
  $('repTitle').textContent = new Date(s.date).toLocaleString('el-GR', { dateStyle: 'medium', timeStyle: 'short' });
  $('repSub').textContent = `${fh.length} forehand σε ${Math.round(s.duration)} δευτ. βίντεο · ${s.hand === 'left' ? 'αριστερόχειρας' : 'δεξιόχειρας'}`;
  $('repScore').textContent = Math.round(st.score * 100) + '%';
  const card = i => {
    const fb = s.feedback[i.id];
    return `<div class="issue"><div class="row"><h3 class="grow">${esc(i.title)}</h3><span class="pct">${Math.round(i.share * 100)}%</span></div>
      <div class="bar"><i style="width:${Math.round(i.share * 100)}%"></i></div>
      <p class="mute" style="margin-top:6px">Σε ${i.bad} από ${fh.length} forehand. ${esc(i.tip)}</p>
      <div class="fb" data-id="${i.id}"><button class="sec" data-v="1" aria-pressed="${fb === true}">Συμφωνώ</button><button class="sec" data-v="0" aria-pressed="${fb === false}">Διαφωνώ</button></div></div>`;
  };
  const top3 = r.issues.slice(0, 3), rest = r.issues.slice(3);
  $('issues').innerHTML = r.issues.length
    ? top3.map(card).join('') + (rest.length ? `<details><summary>Και άλλα ${rest.length}</summary>${rest.map(card).join('')}</details>` : '')
    : '<p>Κανένα κριτήριο δεν αποτυγχάνει σε πάνω από 3 στα 10 forehand. Καλή τεχνική σε αυτό το βίντεο.</p>';
  // the stroke to show first: one that has the top issue, else the first
  const withStills = fh.filter(x => s.stills[x.peak]);
  const top = r.issues[0];
  sel = (top && withStills.find(x => !x.checks.find(c => c.id === top.id).ok)) || withStills[0];
  $('strokes').innerHTML = withStills.map((x, i) => {
    const bad = x.checks.filter(c => !c.ok).length;
    return `<button data-p="${x.peak}" class="${bad ? 'x' : ''}">${x.t.toFixed(1)}s${bad ? ' · ' + bad : ''}</button>`;
  }).join('');
  renderPhases();
  // slow motion only while the video is still in memory
  const has = liveVideo && liveVideo.sessionId === s.id;
  $('playerBox').hidden = !has; $('noVideo').hidden = has;
  document.querySelectorAll('.spd').forEach(b => b.hidden = !has);
  if (has) { $('vid').src = liveVideo.url; $('vid').playbackRate = 0.5; startLive(); }
}

function renderPhases() {
  const { s, r } = current;
  if (!sel) { $('phases').innerHTML = ''; $('strokeNote').textContent = ''; return; }
  document.querySelectorAll('#strokes button').forEach(b => b.classList.toggle('on', +b.dataset.p === sel.peak));
  $('strokeNote').textContent = `Forehand στο ${sel.t.toFixed(1)}s. ${ghost ? 'Πράσινο: η σωστή κίνηση με τις αναλογίες του παίκτη. Κόκκινο: αυτό που έκανε.' : 'Πράσινο = σωστό, κόκκινο = θέλει διόρθωση. Κίτρινη γραμμή: μέση των ποδιών.'}`;
  const stl = s.stills[sel.peak];
  $('phases').innerHTML = PHASES.map(([ph, name]) => {
    const cs = sel.checks.filter(c => c.phase === ph);
    return `<figure><canvas data-ph="${ph}"></canvas><figcaption><b>${name}</b>${cs.map(c => `<span class="chk ${c.ok ? '' : 'x'}">${c.ok ? '✓' : '✗'} ${CHECK_TEXT[c.id][0]} · ${CHECK_TEXT[c.id][1](c.v)}</span>`).join('')}</figcaption></figure>`;
  }).join('');
  for (const cv of $('phases').querySelectorAll('canvas')) {
    const ph = cv.dataset.ph, img = new Image();
    img.onload = () => drawPhase(cv, img, stl, s.frames[sel.phases[ph].frame], sel, ph, { ghost, C: r.criteria, torso: r.torso, fwd: r.fwd, hand: r.hand });
    img.src = stl.imgs[ph];
  }
}
$('strokes').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  sel = current.r.strokes.find(x => x.peak === +b.dataset.p); renderPhases();
  if (liveVideo && liveVideo.sessionId === current.s.id) { $('vid').currentTime = Math.max(0, sel.t - 1); }
};
$('ghostBtn').onclick = () => { ghost = !ghost; $('ghostBtn').setAttribute('aria-pressed', ghost); $('ghostBtn').textContent = ghost ? 'Δείξε τις μετρήσεις' : 'Δείξε τη σωστή κίνηση'; renderPhases(); };
$('issues').onclick = async e => {
  const b = e.target.closest('.fb button'); if (!b) return;
  const id = b.parentElement.dataset.id, v = b.dataset.v === '1';
  const s = current.s;
  s.feedback[id] = s.feedback[id] === v ? undefined : v;
  await db.put('sessions', s);
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', s.feedback[id] === (x.dataset.v === '1')));
};
document.querySelectorAll('.spd').forEach(b => b.onclick = () => { $('vid').playbackRate = +b.dataset.s; });
$('delSession').onclick = async () => {
  if (!(await ask('Να διαγραφεί αυτή η ανάλυση;'))) return;
  await db.del('sessions', current.s.id); openPlayer(current.s.playerId);
};

function startLive() {
  const v = $('vid'), cv = $('live');
  const draw = () => {
    if (!current || $('report').hidden || v.src !== liveVideo?.url) return;
    const i = Math.round(v.currentTime * current.s.fps);
    drawLive(cv, v, current.s.frames[i], current.s.width);
    v.requestVideoFrameCallback ? v.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
  };
  draw();
  v.onseeked = v.onpause = () => drawLive(cv, v, current.s.frames[Math.round(v.currentTime * current.s.fps)], current.s.width);
}

// ---------- player history
let currentPlayer = null;
async function openPlayer(id, push = true) {
  currentPlayer = id;
  const p = await db.get('players', id);
  if (!p) return renderHome();
  const ss = (await db.byPlayer(id)).sort((a, b) => a.date.localeCompare(b.date));
  show('playerView', p.name, push);
  $('pvName').textContent = p.name;
  $('pvSub').textContent = `${ss.length} ${ss.length === 1 ? 'ανάλυση' : 'αναλύσεις'} · ${p.hand === 'left' ? 'αριστερόχειρας' : 'δεξιόχειρας'}`;
  const stats = ss.map(s => ({ s, st: sessionStats(runAnalysis(s)) }));
  $('sessions').innerHTML = stats.slice().reverse().map(({ s, st }) =>
    `<button class="sess" data-id="${esc(s.id)}"><span>${new Date(s.date).toLocaleDateString('el-GR')}<br><span class="mute">${st.forehands} forehand · γόνατο ${Math.round(st.backKnee) || '–'}°</span></span><b>${Math.round(st.score * 100) || 0}%</b></button>`).join('') || '<p class="mute">Καμία ανάλυση ακόμα.</p>';
  drawChart(stats);
}
$('sessions').onclick = e => { const b = e.target.closest('.sess'); if (b) openReport(b.dataset.id); };
$('delPlayer').onclick = async () => {
  if (!(await ask('Να διαγραφεί ο παίκτης και όλες οι αναλύσεις του;'))) return;
  for (const s of await db.byPlayer(currentPlayer)) await db.del('sessions', s.id);
  await db.del('players', currentPlayer); currentPlayer = null; renderHome();
};

function drawChart(stats) {
  const svg = $('chart'), W = svg.clientWidth || 340, H = 220, pad = 28;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (stats.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" opacity=".6" font-size="15">Το γράφημα εμφανίζεται από τη 2η ανάλυση</text>`; return; }
  const x = i => pad + i * (W - 2 * pad) / (stats.length - 1);
  const yS = v => H - pad - v * (H - 2 * pad);
  const yK = v => pad + (Math.min(180, Math.max(90, v)) - 90) / 90 * (H - 2 * pad);
  const path = (f, key) => stats.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${f(d.st[key]).toFixed(1)}`).join('');
  svg.innerHTML = `<path d="${path(yS, 'score')}" fill="none" stroke="#ff8a1f" stroke-width="3"/>
    <path d="${path(yK, 'backKnee')}" fill="none" stroke="#1550b8" stroke-width="3"/>
    ${stats.map((d, i) => `<circle cx="${x(i)}" cy="${yS(d.st.score)}" r="4" fill="#ff8a1f"/><circle cx="${x(i)}" cy="${yK(d.st.backKnee)}" r="4" fill="#1550b8"/>
    <text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="12" fill="currentColor" opacity=".7">${new Date(d.s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'numeric' })}</text>`).join('')}`;
}

// ---------- settings
const CRIT_FIELDS = [
  ['readyKnee', 'Γόνατο στην αναμονή (από–έως °)', 2],
  ['backKnee', 'Πίσω γόνατο στην προετοιμασία (από–έως °)', 2],
  ['contactKneeMax', 'Γόνατο στην επαφή, το πολύ (°)', 1],
  ['followKneeMax', 'Γόνατο στο τελείωμα, το πολύ (°)', 1],
  ['trunkBack', 'Κορμός στην προετοιμασία (από–έως ° μπροστά)', 2],
  ['balanceMin', 'Ώμοι πίσω από τα πόδια, το πολύ (μήκη κορμού, αρνητικό)', 1],
  ['footLiftMax', 'Μπροστινό πόδι στον αέρα, το πολύ (μήκη κορμού)', 1],
  ['handHighMax', 'Χέρι πάνω από τη μύτη στο τελείωμα, το πολύ (μήκη κορμού)', 1],
  ['speedThreshold', 'Ταχύτητα χεριού που μετράει ως χτύπημα', 1],
  ['kneeTolerance', 'Ανοχή στις γωνίες γονάτου (°)', 1],
];
function renderSettings() {
  $('critList').innerHTML = CRIT_FIELDS.map(([k, label, n]) => {
    const v = criteria[k];
    return `<div class="crit"><span>${label}</span>${n === 2
      ? `<input id="c_${k}_0" type="number" inputmode="decimal" step="any" value="${v[0]}"><input id="c_${k}_1" type="number" inputmode="decimal" step="any" value="${v[1]}">`
      : `<input id="c_${k}" type="number" inputmode="decimal" step="any" value="${v}"><span></span>`}</div>`;
  }).join('');
  $('fpsSel').value = prefs.fps; $('modelSel').value = prefs.model; $('tableSel').value = prefs.table;
  $('critSaved').textContent = '';
}
$('saveCrit').onclick = async () => {
  for (const [k, , n] of CRIT_FIELDS) criteria[k] = n === 2 ? [+$(`c_${k}_0`).value, +$(`c_${k}_1`).value] : +$(`c_${k}`).value;
  await db.put('kv', criteria, 'criteria'); $('critSaved').textContent = 'Αποθηκεύτηκε. Ισχύει και για τις παλιές αναλύσεις.';
};
$('resetCrit').onclick = async () => { criteria = { ...DEFAULTS }; await db.put('kv', criteria, 'criteria'); renderSettings(); $('critSaved').textContent = 'Επαναφέρθηκαν οι αρχικές τιμές.'; };
for (const [id, key] of [['fpsSel', 'fps'], ['modelSel', 'model'], ['tableSel', 'table']]) $(id).onchange = async () => { prefs[key] = $(id).value; await db.put('kv', prefs, 'prefs'); };
$('exportBtn').onclick = async () => {
  const players = await db.all('players');
  const sessions = (await db.all('sessions')).map(({ stills, ...s }) => ({ ...s, result: runAnalysis(s) }));
  const blob = new Blob([JSON.stringify({ app: 'analysi-texnikis', version: 1, criteria, players, sessions })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `analysi-texnikis-${new Date().toLocaleDateString('el-GR').replaceAll('/', '-')}.json`;
  document.body.append(a); a.click(); a.remove();
};
$('wipeBtn').onclick = async () => { if (await ask('Να διαγραφούν όλοι οι παίκτες και όλες οι αναλύσεις;')) { await db.clearAll(); criteria = { ...DEFAULTS }; renderHome(); } };

// ---------- start
(async () => {
  criteria = { ...DEFAULTS, ...((await db.get('kv', 'criteria')) || {}) };
  prefs = { ...prefs, ...((await db.get('kv', 'prefs')) || {}) };
  renderHome();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
