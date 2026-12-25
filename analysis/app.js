import { analyze, DEFAULTS, sessionStats, failed } from './analysis.js';
import { loadVideo, detectPeople, track, still } from './pose.js';
import { drawPhase, drawSkeleton, drawLive } from './draw.js';
import * as db from './store.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PHASES = [['ready', 'Αναμονή'], ['back', 'Προετοιμασία'], ['contact', 'Επαφή'], ['follow', 'Τελείωμα'], ['recover', 'Επαναφορά']];
const CHECK_TEXT = {
  readyKnee: ['Γόνατα λυγισμένα', v => `${Math.round(v)}°`],
  backKnee: ['Πίσω γόνατο λυγισμένο', v => `${Math.round(v)}°`],
  backTrunk: ['Κορμός ελαφρά μπροστά', v => `${Math.round(Math.abs(v))}° ${v < 0 ? 'πίσω' : 'μπροστά'}`],
  backBalance: ['Σώμα πάνω από τα πόδια', (v, ok) => ok ? 'σε ισορροπία' : 'γέρνει πίσω'],
  contactBalance: ['Σώμα πάνω από τα πόδια', (v, ok) => ok ? 'σε ισορροπία' : 'γέρνει πίσω'],
  footLift: ['Και τα δύο πόδια κάτω', (v, ok) => ok ? 'πατάνε' : 'μπροστινό στον αέρα'],
  contactKnee: ['Γόνατα λυγισμένα', v => `${Math.round(v)}°`],
  followKnee: ['Δεν σηκώνεται', v => `γόνατο ${Math.round(v)}°`],
  followHand: ['Χέρι στο μέτωπο', (v, ok) => ok ? 'σωστό ύψος' : 'πολύ ψηλά'],
  followTrunk: ['Κορμός δεν πάει πίσω', v => `${Math.round(v)}°`],
  recoverKnee: ['Ξανά χαμηλά', v => `${Math.round(v)}°`],
};

let criteria = { ...DEFAULTS }, prefs = { fps: 30, model: 'full', table: '' };
let liveVideo = null;          // { sessionId, url } — only while the app is open
let stack = [];
let currentPlayer = null;

// ---------- small UI helpers
const scoreColor = s => s >= 0.75 ? 'var(--ok)' : s >= 0.5 ? 'var(--warn)' : 'var(--bad)';
function ring(el, frac, size, color, text, w = 8) {
  const r = (size - w) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
  el.style.width = el.style.height = size + 'px';
  el.innerHTML = `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="${w}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - f)}" style="transition:stroke-dashoffset .3s"/></svg><b>${text}</b>`;
}
function seg(id, value, onPick) {
  const el = $(id);
  const sync = v => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
  sync(value);
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; sync(b.dataset.v); onPick(b.dataset.v); };
}

// ---------- navigation
const TABS = { home: 'tabHome', new: 'tabNew', settings: 'tabSettings', report: 'tabHome', playerView: 'tabHome' };
function show(id, title, push = true) {
  for (const s of ['home', 'new', 'report', 'playerView', 'settings']) $(s).hidden = s !== id;
  $('title').textContent = title;
  if (push) stack.push([id, title]);
  $('back').hidden = stack.length < 2;
  for (const t of ['tabHome', 'tabSettings']) $(t).classList.toggle('on', TABS[id] === t);
  scrollTo(0, 0);
}
$('back').onclick = () => {
  stack.pop();
  const [id, title] = stack[stack.length - 1] || ['home', 'Ανάλυση τεχνικής'];
  if (id === 'home') renderHome(); else if (id === 'playerView') openPlayer(currentPlayer, false); else show(id, title, false);
};
$('tabHome').onclick = () => renderHome();
$('tabNew').onclick = () => startNew();
$('tabSettings').onclick = () => { stack = []; renderSettings(); show('settings', 'Ρυθμίσεις'); };
$('newAnalysis').onclick = () => startNew();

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
    const sc = ss.map(s => sessionStats(runAnalysis(s)).score);
    const tr = sc.length > 1 ? Math.round((sc[0] - sc[1]) * 100) : null;
    const trend = tr === null ? '' : `<span class="tr ${tr >= 0 ? 'up' : 'down'}">${tr >= 0 ? '▲' : '▼'} ${Math.abs(tr)}</span>`;
    return `<button class="pl" data-id="${esc(p.id)}"><span class="av">${esc((p.name.trim()[0] || '?').toUpperCase())}</span><span class="grow"><b>${esc(p.name)}</b><span class="mute">${ss.length} ${ss.length === 1 ? 'ανάλυση' : 'αναλύσεις'}${ss[0] ? ' · ' + new Date(ss[0].date).toLocaleDateString('el-GR') : ''}</span> ${trend}</span><span class="ring" data-s="${sc[0] ?? ''}"></span></button>`;
  }).join('');
  document.querySelectorAll('#players .ring').forEach(el => {
    const s = el.dataset.s === '' ? NaN : +el.dataset.s;
    ring(el, s, 52, Number.isFinite(s) ? scoreColor(s) : 'transparent', Number.isFinite(s) ? Math.round(s * 100) : '–', 5);
    el.querySelector('b').style.fontSize = '15px';
  });
}
$('players').onclick = e => { const b = e.target.closest('.pl'); if (b) openPlayer(b.dataset.id); };

// ---------- new analysis
let ctrl = null, selPlayer = '', selHand = 'right';
function setStep(n) { for (let i = 1; i <= 4; i++) $('st' + i).classList.toggle('on', i <= n); }
function setupNote(t) { $('setupNote').hidden = !t; $('setupNote').textContent = t || ''; }

async function startNew(playerId) {
  stack = [];
  const players = (await db.all('players')).sort((a, b) => a.name.localeCompare(b.name, 'el'));
  selPlayer = playerId ?? (players.some(p => p.id === currentPlayer) ? currentPlayer : players[0]?.id ?? '');
  const renderChips = () => {
    $('playerChips').innerHTML = players.map(p => `<button data-id="${esc(p.id)}" aria-pressed="${p.id === selPlayer}">${esc(p.name)}</button>`).join('') + `<button data-id="" aria-pressed="${!selPlayer}">+ Νέος</button>`;
    $('newPlayerBox').hidden = !!selPlayer;
    selHand = players.find(x => x.id === selPlayer)?.hand || selHand;
    seg('handSeg', selHand, v => selHand = v);
  };
  $('playerChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; selPlayer = b.dataset.id; renderChips(); if (!selPlayer) $('playerName').focus(); };
  renderChips();
  $('file').value = ''; $('pickText').textContent = 'Τράβηξε ή διάλεξε βίντεο'; setupNote('');
  $('setupCard').hidden = false; $('pickCard').hidden = true; $('runCard').hidden = true;
  ctrl = null;
  setStep(1);
  show('new', 'Νέα ανάλυση');
}

$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  $('pickText').textContent = 'Φόρτωση βίντεο…'; setupNote('');
  let pid = selPlayer;
  if (!pid) {
    // no name typed: still go on, with a name the coach can see in the list
    const name = $('playerName').value.trim() || `Παίκτης ${(await db.all('players')).length + 1}`;
    pid = db.uid();
    await db.put('players', { id: pid, name, hand: selHand });
  } else {
    const p = await db.get('players', pid);
    p.hand = selHand; await db.put('players', p);
  }
  currentPlayer = pid;
  let v;
  try { v = await loadVideo(file); }
  catch (e) { $('pickText').textContent = 'Τράβηξε ή διάλεξε βίντεο'; $('file').value = ''; setupNote(e.message === 'timeout' ? 'Το βίντεο άργησε πολύ να ανοίξει. Δοκίμασε ένα πιο σύντομο κομμάτι.' : 'Δεν μπόρεσα να ανοίξω αυτό το βίντεο.'); return; }
  $('pickText').textContent = file.name;
  setStep(2);
  $('setupCard').hidden = true; $('pickCard').hidden = false;
  // long videos: choose which part to analyse
  let from = 0, len = v.duration > 40 ? 30 : 0;
  const to = () => len ? Math.min(v.duration, from + len) : v.duration;
  const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const label = () => { $('partText').textContent = `Από ${clock(from)} έως ${clock(to())}`; $('partFrom').disabled = !len; };
  $('partBox').hidden = v.duration <= 20;
  $('partFrom').max = Math.max(0, Math.floor(v.duration - 5)); $('partFrom').value = 0;
  $('partFrom').oninput = () => { from = +$('partFrom').value; label(); };
  $('partFrom').onchange = () => findPlayers();
  seg('partSeg', String(len), x => { len = +x; if (!len && from) { from = 0; $('partFrom').value = 0; findPlayers(); } label(); });
  label();

  const pc = $('pickCanvas'), cx = pc.getContext('2d');
  let turn = 0;
  async function findPlayers() {
    const mine = ++turn;
    pc.onclick = null;
    $('pickNote').textContent = 'Ψάχνω τον παίκτη… Την πρώτη φορά κατεβαίνει και το μοντέλο (περίπου 10 MB).';
    let found;
    try {
      for (const d of [0.3, 1, 2, (to() - from) / 2]) {
        found = await detectPeople(v, Math.min(from + d, v.duration - 0.05), prefs.model);
        if (mine !== turn) return;
        if (found.people.length) break;
      }
    } catch { if (mine === turn) $('pickNote').textContent = 'Το μοντέλο δεν φόρτωσε. Χρειάζεται σύνδεση στο ίντερνετ την πρώτη φορά.'; return; }
    pc.width = found.canvas.width; pc.height = found.canvas.height;
    cx.drawImage(found.canvas, 0, 0);
    if (!found.people.length) { $('pickNote').textContent = 'Δεν βρήκα κανέναν εδώ. Διάλεξε άλλο σημείο ή λήψη με όλο το σώμα στο κάδρο.'; return; }
    found.people.forEach((p, i) => drawSkeleton(cx, p, q => q, ['#ff8a1f', '#38bdf8', '#f472b6'][i], 4));
    $('pickNote').textContent = found.people.length === 1 ? 'Βρήκα έναν παίκτη. Πάτησε πάνω του για να ξεκινήσει.' : `Βρήκα ${found.people.length} άτομα. Πάτησε πάνω σε αυτόν που θέλεις.`;
    pc.onclick = e => {
      const r = pc.getBoundingClientRect();
      const x = (e.clientX - r.left) * pc.width / r.width, y = (e.clientY - r.top) * pc.height / r.height;
      const c = p => [(p[23][0] + p[24][0]) / 2, (p[23][1] + p[24][1]) / 2];
      const best = found.people.reduce((a, p) => Math.hypot(c(p)[0] - x, c(p)[1] - y) < Math.hypot(c(a)[0] - x, c(a)[1] - y) ? p : a);
      pc.onclick = null; turn++;
      run(file, v, c(best), pid, from, to());
    };
  }
  findPlayers();
};

// The phone would lock its screen in the middle of a long analysis and stop it
function keepAwake() {
  let lock = null, on = true;
  const get = async () => { try { if (on && !document.hidden) lock = await navigator.wakeLock?.request('screen'); if (!on) lock?.release(); } catch {} };
  document.addEventListener('visibilitychange', get);
  get();
  return () => { on = false; document.removeEventListener('visibilitychange', get); lock?.release().catch(() => {}); };
}

async function run(file, v, start, pid, from, to) {
  setStep(3);
  $('pickCard').hidden = true; $('runCard').hidden = false; $('runTitle').textContent = 'Ανάλυση…';
  $('runNote').textContent = 'Ξεκινάω…';
  ring($('runRing'), 0, 140, 'var(--ball)', '0%', 10);
  ctrl = new AbortController();
  const unlock = keepAwake();
  try {
    const fps = +prefs.fps;
    const tr = await track(v, {
      fps, variant: prefs.model, start, from, to, signal: ctrl.signal,
      onProgress: (f, eta) => { ring($('runRing'), f, 140, 'var(--ball)', Math.round(f * 100) + '%', 10); $('runNote').textContent = Number.isFinite(eta) ? `Περίπου ${fmtTime(eta)} ακόμα` : 'Ανάλυση καρέ…'; },
    });
    $('runNote').textContent = 'Βρίσκω τα χτυπήματα…';
    const session = { id: db.uid(), playerId: pid, date: new Date().toISOString(), file: file.name, duration: to - from, width: tr.width, height: tr.height, fps, hand: selHand, table: prefs.table, frames: tr.frames, // the 3D cross-check was only validated with the full model
      world: prefs.model === 'full' ? tr.world : null, from, stills: {}, feedback: {} };
    const res = runAnalysis(session);
    if (res.error) { $('runTitle').textContent = 'Η ανάλυση δεν ολοκληρώθηκε'; $('runNote').textContent = res.error === 'player-lost' ? 'Ο παίκτης χάθηκε από το κάδρο στο μεγαλύτερο μέρος του βίντεο.' : 'Δεν βρέθηκε παίκτης.'; ctrl = null; return; }
    const fh = res.strokes.filter(s => s.type === 'FH');
    if (!fh.length) { $('runTitle').textContent = 'Δεν βρήκα forehand'; $('runNote').textContent = 'Δοκίμασε λήψη από το πλάι, με όλο το σώμα στο κάδρο. Αν το τραπέζι είναι στην άλλη πλευρά, όρισέ το στις Ρυθμίσεις.'; ctrl = null; return; }
    setStep(4);
    const pickN = Math.min(24, fh.length), picked = [...new Set(Array.from({ length: pickN }, (_, i) => fh[Math.round(i * (fh.length - 1) / Math.max(1, pickN - 1))]))];
    for (let i = 0; i < picked.length; i++) {
      $('runNote').textContent = `Φωτογραφίες φάσεων ${i + 1}/${picked.length}`;
      const s = picked[i], box = cropBox(session.frames, Object.values(s.phases).map(p => p.frame), tr.width, tr.height);
      const imgs = {};
      for (const [ph] of PHASES) imgs[ph] = await still(tr.thumbs[s.phases[ph].frame], tr.thumbScale, box);
      session.stills[s.peak] = { box, imgs };
    }
    await db.put('sessions', session);
    if (liveVideo) URL.revokeObjectURL(liveVideo.url);
    liveVideo = { sessionId: session.id, url: v.src };
    ctrl = null;
    stack = [['home', 'Ανάλυση τεχνικής']];
    await openPlayer(pid);
    openReport(session.id);
  } catch (e) {
    ctrl = null;
    if (e.message === 'cancelled') { renderHome(); return; }
    $('runTitle').textContent = 'Κάτι πήγε στραβά'; $('runNote').textContent = String(e.message || e);
  } finally { unlock(); }
}
$('cancel').onclick = () => ctrl ? ctrl.abort() : renderHome();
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
  return analyze(s.frames, s.fps, { criteria, hand: s.hand, tableSide: s.table || undefined, world: s.world });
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
  ring($('repRing'), st.score, 84, scoreColor(st.score), Math.round(st.score * 100) + '%', 8);
  $('repTitle').textContent = new Date(s.date).toLocaleString('el-GR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  $('repSub').textContent = `${fh.length} forehand · ${Math.round(s.duration)} δευτ. βίντεο. Το σκορ δείχνει πόσα κριτήρια περνάει κατά μέσο όρο.`;
  $('viewWarn').hidden = !r.diagonal;
  const card = i => {
    const fb = s.feedback[i.id];
    return `<div class="issue ${i.share < 0.6 ? 'mid' : ''}"><div class="row"><h3>${esc(i.title)}</h3><span class="pct">${Math.round(i.share * 100)}%</span></div>
      <div class="bar"><i style="width:${Math.round(i.share * 100)}%"></i></div>
      <p class="mute" style="margin-bottom:8px">${esc(i.tip)} <span style="opacity:.75">(${i.bad} από ${i.of})</span></p>
      <div class="fb" data-id="${i.id}"><button data-v="1" aria-pressed="${fb === true}">Συμφωνώ</button><button data-v="0" aria-pressed="${fb === false}">Διαφωνώ</button></div></div>`;
  };
  const top3 = r.issues.slice(0, 3), rest = r.issues.slice(3);
  $('issues').innerHTML = r.issues.length
    ? top3.map(card).join('') + (rest.length ? `<details><summary>Και άλλα ${rest.length}</summary>${rest.map(card).join('')}</details>` : '')
    : '<p style="margin:0">Κανένα κριτήριο δεν αποτυγχάνει σε πάνω από 3 στα 10 forehand. Καλή τεχνική σε αυτό το βίντεο.</p>';
  const withStills = fh.filter(x => s.stills[x.peak]);
  const top = r.issues[0];
  sel = (top && withStills.find(x => failed(x.checks.find(c => c.id === top.id)))) || withStills[0];
  $('strokes').innerHTML = withStills.map(x => {
    const bad = x.checks.filter(failed).length;
    return `<button data-p="${x.peak}" class="${bad ? 'x' : ''}">${(x.t + (s.from || 0)).toFixed(1)}s · ${bad ? bad + ' λάθη' : 'σωστό'}</button>`;
  }).join('');
  renderPhases();
  const has = liveVideo && liveVideo.sessionId === s.id;
  $('playerBox').hidden = !has; $('noVideo').hidden = has; $('spdSeg').hidden = !has;
  if (has) { $('vid').src = liveVideo.url; $('vid').playbackRate = 0.5; seg('spdSeg', '0.5', v => $('vid').playbackRate = +v); startLive(); }
}

function renderPhases() {
  const { s, r } = current;
  if (!sel) { $('phases').innerHTML = ''; return; }
  document.querySelectorAll('#strokes button').forEach(b => b.classList.toggle('on', +b.dataset.p === sel.peak));
  $('strokeNote').textContent = `forehand στο ${(sel.t + (s.from || 0)).toFixed(1)}s`;
  $('legend').textContent = ghost
    ? 'Πράσινο: η σωστή κίνηση με τις αναλογίες του παίκτη. Κόκκινο: αυτό που έκανε.'
    : 'Πράσινο = σωστό, κόκκινο = θέλει διόρθωση. Κίτρινη γραμμή: η μέση των ποδιών. Κουκκίδα: οι ώμοι. Γκρι = δεν φαίνεται καθαρά, δεν μετράει στο σκορ.';
  const stl = s.stills[sel.peak];
  $('phases').innerHTML = PHASES.map(([ph, name]) => {
    const cs = sel.checks.filter(c => c.phase === ph);
    return `<figure><canvas data-ph="${ph}"></canvas><figcaption><b>${name}</b>${cs.map(c => `<span class="chk ${c.unsure ? 'q' : c.ok ? '' : 'x'}">${c.unsure ? '?' : c.ok ? '✓' : '✗'} ${CHECK_TEXT[c.id][0]} · ${c.unsure ? 'δεν φαίνεται καθαρά' : CHECK_TEXT[c.id][1](c.v, c.ok)}</span>`).join('')}</figcaption></figure>`;
  }).join('');
  $('dots').innerHTML = PHASES.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('');
  for (const cv of $('phases').querySelectorAll('canvas')) {
    const ph = cv.dataset.ph, img = new Image();
    img.onload = () => drawPhase(cv, img, stl, s.frames[sel.phases[ph].frame], sel, ph, { ghost, C: r.criteria, torso: r.torso, fwd: r.fwd, hand: r.hand });
    img.src = stl.imgs[ph];
  }
}
const phaseIndex = () => {
  const el = $('phases'), figs = [...el.children];
  if (!figs.length) return 0;
  const mid = el.scrollLeft + el.clientWidth / 2;
  const centre = f => f.offsetLeft - el.offsetLeft + f.clientWidth / 2;
  return figs.reduce((b, f, i) => Math.abs(centre(f) - mid) < Math.abs(centre(figs[b]) - mid) ? i : b, 0);
};
const goPhase = d => $('phases').children[Math.max(0, Math.min(4, phaseIndex() + d))]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
$('prevPh').onclick = () => goPhase(-1);
$('nextPh').onclick = () => goPhase(1);
$('phases').addEventListener('scroll', () => { const i = phaseIndex(); $('dots').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i)); }, { passive: true });

$('strokes').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  sel = current.r.strokes.find(x => x.peak === +b.dataset.p); renderPhases(); $('phases').scrollLeft = 0;
  if (liveVideo && liveVideo.sessionId === current.s.id) $('vid').currentTime = Math.max(0, sel.t + (current.s.from || 0) - 1);
};
seg('viewSeg', '0', v => { ghost = v === '1'; const sl = $('phases').scrollLeft; renderPhases(); $('phases').scrollLeft = sl; });
$('issues').onclick = async e => {
  const b = e.target.closest('.fb button'); if (!b) return;
  const id = b.parentElement.dataset.id, v = b.dataset.v === '1';
  const s = current.s;
  s.feedback[id] = s.feedback[id] === v ? undefined : v;
  await db.put('sessions', s);
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(s.feedback[id] === (x.dataset.v === '1'))));
};
$('delSession').onclick = async () => {
  if (!(await ask('Να διαγραφεί αυτή η ανάλυση;'))) return;
  await db.del('sessions', current.s.id); stack = [['home', 'Ανάλυση τεχνικής']]; openPlayer(current.s.playerId);
};

function startLive() {
  const v = $('vid'), cv = $('live');
  const frame = () => current.s.frames[Math.round((v.currentTime - (current.s.from || 0)) * current.s.fps)];
  const draw = () => {
    if (!current || $('report').hidden || v.src !== liveVideo?.url) return;
    drawLive(cv, v, frame(), current.s.width);
    v.requestVideoFrameCallback ? v.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
  };
  draw();
  v.onseeked = v.onpause = () => drawLive(cv, v, frame(), current.s.width);
}

// ---------- player history
async function openPlayer(id, push = true) {
  currentPlayer = id;
  const p = await db.get('players', id);
  if (!p) return renderHome();
  const ss = (await db.byPlayer(id)).sort((a, b) => a.date.localeCompare(b.date));
  if (push && !stack.length) stack = [['home', 'Ανάλυση τεχνικής']];
  show('playerView', p.name, push);
  $('pvName').textContent = p.name;
  $('pvSub').textContent = `${ss.length} ${ss.length === 1 ? 'ανάλυση' : 'αναλύσεις'} · ${p.hand === 'left' ? 'αριστερόχειρας' : 'δεξιόχειρας'}`;
  const stats = ss.map(s => ({ s, st: sessionStats(runAnalysis(s)) }));
  $('sessions').innerHTML = stats.slice().reverse().map(({ s, st }) =>
    `<button class="sess" data-id="${esc(s.id)}"><span>${new Date(s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'short', year: 'numeric' })}<br><span class="mute">${st.forehands} forehand · γόνατο ${Math.round(st.backKnee) || '–'}°</span></span><b style="color:${scoreColor(st.score)}">${Math.round(st.score * 100) || 0}%</b></button>`).join('') || '<p class="mute" style="margin:0">Καμία ανάλυση ακόμα.</p>';
  drawChart(stats);
}
$('sessions').onclick = e => { const b = e.target.closest('.sess'); if (b) openReport(b.dataset.id); };
$('pvNew').onclick = () => startNew(currentPlayer);
$('delPlayer').onclick = async () => {
  if (!(await ask('Να διαγραφεί ο παίκτης και όλες οι αναλύσεις του;'))) return;
  for (const s of await db.byPlayer(currentPlayer)) await db.del('sessions', s.id);
  await db.del('players', currentPlayer); currentPlayer = null; renderHome();
};

function drawChart(stats) {
  const svg = $('chart'), W = svg.clientWidth || 340, H = 200, pad = 26;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (stats.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#9fb0cc" font-size="15">Το γράφημα εμφανίζεται από τη 2η ανάλυση</text>`; return; }
  const x = i => pad + i * (W - 2 * pad) / (stats.length - 1);
  const yS = v => H - pad - v * (H - 2 * pad);
  const yK = v => pad + (Math.min(180, Math.max(90, v)) - 90) / 90 * (H - 2 * pad);
  const path = (f, key) => stats.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${f(d.st[key]).toFixed(1)}`).join('');
  svg.innerHTML = `${[0.25, 0.5, 0.75].map(g => `<line x1="${pad}" x2="${W - pad}" y1="${yS(g)}" y2="${yS(g)}" stroke="rgba(255,255,255,.08)"/>`).join('')}
    <path d="${path(yS, 'score')}" fill="none" stroke="#ff8a1f" stroke-width="3" stroke-linejoin="round"/>
    <path d="${path(yK, 'backKnee')}" fill="none" stroke="#3b7bff" stroke-width="3" stroke-linejoin="round"/>
    ${stats.map((d, i) => `<circle cx="${x(i)}" cy="${yS(d.st.score)}" r="4" fill="#ff8a1f"/><circle cx="${x(i)}" cy="${yK(d.st.backKnee)}" r="4" fill="#3b7bff"/>
    <text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="12" fill="#9fb0cc">${new Date(d.s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'numeric' })}</text>`).join('')}`;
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
  const save = () => db.put('kv', prefs, 'prefs');
  seg('fpsSeg', prefs.fps, v => { prefs.fps = +v; save(); });
  seg('modelSeg', prefs.model, v => { prefs.model = v; save(); });
  seg('tableSeg', prefs.table, v => { prefs.table = v; save(); });
  $('critSaved').textContent = '';
}
$('saveCrit').onclick = async () => {
  for (const [k, , n] of CRIT_FIELDS) criteria[k] = n === 2 ? [+$(`c_${k}_0`).value, +$(`c_${k}_1`).value] : +$(`c_${k}`).value;
  await db.put('kv', criteria, 'criteria'); $('critSaved').textContent = 'Αποθηκεύτηκε. Ισχύει και για τις παλιές αναλύσεις.';
};
$('resetCrit').onclick = async () => { criteria = { ...DEFAULTS }; await db.put('kv', criteria, 'criteria'); renderSettings(); $('critSaved').textContent = 'Επαναφέρθηκαν οι αρχικές τιμές.'; };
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
