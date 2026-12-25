import { analyze, DEFAULTS, ISSUES, sessionStats, missShares, failed } from './analysis.js';
import { loadVideo, detectPeople, track, still } from './pose.js';
import { drawPhase, drawSkeleton, drawLive, drawReference, loadHuman, refElbow, phaseAt, phaseTime, strokeLength } from './draw.js';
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

// One practice idea per mistake
const DRILLS = {
  backBalance: 'Σκιά χωρίς μπάλα με στάση 2″ στην προετοιμασία. Οι ώμοι πάνω από τα πόδια.',
  contactBalance: 'Αργό multiball. Μετά από κάθε χτύπημα κάνει ένα μικρό βήμα μπροστά.',
  footLift: 'Σκιά 3×10. Τα δύο πόδια μένουν κάτω μέχρι να τελειώσει η κίνηση.',
  backKnee: 'Σκιά με καρέκλα πίσω του. Την ακουμπά ελαφρά σε κάθε προετοιμασία.',
  backTrunk: 'Σκιά 3×10 στο πλάι σε καθρέφτη, με τον κορμό ελαφρά μπροστά.',
  contactKnee: 'Multiball με χαμηλές μπάλες με κάτω φάλτσο, για να σπρώχνει από τα πόδια.',
  followKnee: 'Σκιά με το χέρι σου λίγο πάνω από το κεφάλι του. Δεν πρέπει να το ακουμπήσει.',
  followTrunk: 'Μένει ακίνητος 1″ στο τελείωμα και νιώθει το βάρος στο μπροστινό πόδι.',
  followHand: 'Σκιά με στάση στο τελείωμα. Το χέρι στο μέτωπο κάθε φορά.',
  readyKnee: 'Μικρά πηδηματάκια ανάμεσα στις μπάλες, πριν από κάθε χτύπημα.',
  recoverKnee: 'Γρήγορο multiball. Η δεύτερη μπάλα φεύγει αμέσως μετά την πρώτη.',
};
const still0 = matchMedia('(prefers-reduced-motion: reduce)').matches;

let criteria = { ...DEFAULTS }, prefs = { fps: 30, model: 'full', table: '', stroke: 'power' };
let liveVideo = null;          // { sessionId, url } — only while the app is open
let stack = [];
let currentPlayer = null;

// ---------- small UI helpers
const pc100 = v => Number.isFinite(v) ? Math.round(v * 100) : null;
// club scoreboard digits
function board(v) {
  const t = pc100(v);
  return [...(t === null ? '––' : String(t).padStart(2, '0'))].map(d => `<i>${d}</i>`).join('');
}
function setBoard(el, v) { el.classList.remove('flip'); el.innerHTML = board(v); el.setAttribute('role', 'img'); el.setAttribute('aria-label', `Σκορ ${pc100(v) ?? 'χωρίς'}`); void el.offsetWidth; el.classList.add('flip'); }
const trendText = d => d === null ? '' : d === 0 ? 'ίδιο σκορ' : `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</span>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function seg(id, value, onPick) {
  const el = $(id);
  const sync = v => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
  sync(value);
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; sync(b.dataset.v); onPick(b.dataset.v); };
}

// ---------- navigation
const TABS = { home: 'tabHome', new: 'tabNew', settings: 'tabSettings', report: 'tabHome', playerView: 'tabHome', tech: 'tabTech' };
function show(id, title, push = true) {
  for (const s of ['home', 'new', 'report', 'playerView', 'tech', 'settings']) $(s).hidden = s !== id;
  $('title').textContent = title;
  if (push) stack.push([id, title]);
  $('back').hidden = stack.length < 2;
  for (const t of ['tabHome', 'tabNew', 'tabTech', 'tabSettings']) $(t).classList.toggle('on', TABS[id] === t);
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
$('tabTech').onclick = $('heroCv').onclick = () => openTech();

function ask(text, value) {
  const inp = $('dlgInput'), isText = value !== undefined;
  $('dlgText').textContent = text; inp.hidden = !isText; inp.value = value ?? '';
  $('dlgYes').textContent = isText ? 'Αποθήκευση' : 'Διαγραφή';
  $('dlg').showModal();
  return new Promise(res => {
    const end = v => { $('dlg').onclose = null; if ($('dlg').open) $('dlg').close(); res(v); };
    $('dlgYes').onclick = () => end(isText ? inp.value.trim() : true);
    $('dlgNo').onclick = $('dlg').onclose = () => end(false);
  });
}

// ---------- the correct forehand
const GUIDE = [
  ['Αναμονή', 'Κορμός μπροστά και χαμηλά, πόδια ανοιχτά. Η ρακέτα είναι χαμηλά στο πλάι και το ελεύθερο χέρι μπροστά από το σώμα.', c => [['Γόνατα', `${c.readyKnee[0]}–${c.readyKnee[1]}°`]]],
  ['Προετοιμασία', 'Ο κορμός στρίβει προς το χέρι της ρακέτας και αυτός ο ώμος χαμηλώνει. Το χέρι κατεβαίνει πίσω, κάτω από το ύψος του τραπεζιού. Το σώμα μένει μπροστά, δεν γέρνει πίσω.', c => [['Πίσω γόνατο', `${c.backKnee[0]}–${c.backKnee[1]}°`], ['Κορμός μπροστά', `${c.trunkBack[0]}–${c.trunkBack[1]}°`]]],
  ['Επαφή', 'Ο κορμός γυρίζει προς το τραπέζι και τραβά το χέρι. Η ρακέτα ανεβαίνει από κάτω και βρίσκει τη μπάλα στο πλάι και μπροστά από το σώμα.', c => [['Γόνατα, το πολύ', `${c.contactKneeMax}°`], ['Πόδια', 'και τα δύο κάτω']]],
  ['Τελείωμα', 'Ο αγκώνας διπλώνει και το χέρι φτάνει μπροστά στο μέτωπο, με τη ρακέτα όρθια. Το ελεύθερο χέρι ανοίγει για ισορροπία.', c => [['Γόνατα, το πολύ', `${c.followKneeMax}°`], ['Χέρι', 'στο μέτωπο']]],
  ['Επαναφορά', 'Το χέρι κατεβαίνει μπροστά από το σώμα, με τον αγκώνα ακόμα διπλωμένο, και το σώμα μένει χαμηλά για την επόμενη μπάλα.', c => [['Γόνατα', `${c.readyKnee[0]}–${c.readyKnee[1]}°`]]],
];
let techView = 0, techT = 0, techOn = false, techShown = -1, techRaf = 0;
$('techSeg').innerHTML = ['Αναμονή', 'Πίσω', 'Επαφή', 'Τελείωμα', 'Ξανά'].map((n, i) => `<button data-i="${i}">${n}</button>`).join('');
function techPhase(i) {
  if (i === techShown) return;
  techShown = i;
  const [name, text, nums] = GUIDE[i];
  $('techName').textContent = name; $('techText').textContent = text;
  const elbow = refElbow(PHASES[i][0], criteria, prefs.stroke);
  $('techNums').innerHTML = [...nums(criteria), ...(elbow ? [['Αγκώνας', Math.round(elbow) + '°']] : [])].map(([a, b]) => `<li><span>${a}</span><b>${b}</b></li>`).join('');
  $('techSeg').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
}
function techPlay(on) {
  techOn = on; $('techPlay').textContent = on ? 'Παύση' : 'Παίξε';
  cancelAnimationFrame(techRaf);
  let last = performance.now();
  const f = now => {
    if ($('tech').hidden) { techOn = false; return; }
    if (techOn) techT += (now - last) / 1000 * 0.45;      // slow enough to follow
    last = now;
    drawReference($('techCv'), techT, criteria, true, techView, prefs.stroke);
    const { i, u } = phaseAt(techT); techPhase(u > 0.6 ? (i + 1) % 5 : i);
    if (techOn) techRaf = requestAnimationFrame(f);
  };
  techRaf = requestAnimationFrame(f);
}
const STROKE_INFO = { power: 'Το χέρι μένει πιο ανοιχτό ως την επαφή, για μεγαλύτερη ταχύτητα.', control: 'Ο αγκώνας είναι πιο διπλωμένος και η κίνηση πιο μικρή, για σιγουριά.' };
function openTech() {
  stack = []; techShown = -1; techT = 0; techView = -90; show('tech', 'Το σωστό forehand'); techPlay(!still0);
  seg('viewAngle', '-90', v => { techView = +v; if (!techOn) techPlay(false); });
  seg('strokeSeg', prefs.stroke, v => { prefs.stroke = v; db.put('kv', prefs, 'prefs'); techShown = -1; $('strokeInfo').textContent = STROKE_INFO[v]; if (!techOn) techPlay(false); });
  $('strokeInfo').textContent = STROKE_INFO[prefs.stroke];
  loadHuman().then(ok => { $('techHint').hidden = $('viewAngle').hidden = !ok; techShown = -1; if (!techOn && !$('tech').hidden) techPlay(false); });
}
// drag sideways to walk around the player
let grab = null;
$('techCv').onpointerdown = e => { grab = [e.clientX, techView]; $('techCv').setPointerCapture(e.pointerId); };
$('techCv').onpointermove = e => { if (!grab) return; techView = ((grab[1] + (e.clientX - grab[0]) * 0.6 + 540) % 360) - 180; if (Math.abs(e.clientX - grab[0]) > 8) $('viewAngle').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false')); if (!techOn) techPlay(false); };
$('techCv').onpointerup = $('techCv').onpointercancel = () => { grab = null; };
$('techPlay').onclick = () => techPlay(!techOn);
$('techSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; techT = phaseTime(+b.dataset.i); techPlay(false); };

// home: one stroke when the screen opens, then the figure waits in the ready position
let heroRaf = 0;
function playHero() {
  cancelAnimationFrame(heroRaf);
  const cv = $('heroCv').firstElementChild, t0 = performance.now();
  const f = now => {
    if ($('home').hidden) return;
    const t = still0 ? 0 : Math.max(0, now - t0 - 400) / 1000 * 0.7;
    drawReference(cv, t < strokeLength ? t : 0, criteria, false, 0, prefs.stroke);
    if (!still0 && t < strokeLength) heroRaf = requestAnimationFrame(f);
  };
  heroRaf = requestAnimationFrame(f);
}
addEventListener('resize', () => { if (!$('home').hidden) playHero(); if (!$('tech').hidden && !techOn) techPlay(false); });

// ---------- home
async function renderHome() {
  stack = [];
  show('home', 'Ανάλυση τεχνικής');
  playHero(); loadHuman().then(() => playHero());
  const players = await db.all('players');
  const sessions = await db.all('sessions');
  $('homeEmpty').hidden = players.length > 0;
  $('players').innerHTML = players.sort((a, b) => a.name.localeCompare(b.name, 'el')).map(p => {
    const ss = sessions.filter(s => s.playerId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    const sc = ss.map(s => sessionStats(runAnalysis(s)).score);
    const tr = sc.length > 1 ? pc100(sc[0]) - pc100(sc[1]) : null;
    return `<button class="pl" data-id="${esc(p.id)}"><span class="grow"><b>${esc(p.name)}</b><span class="mute">${ss[0] ? `${plural(ss.length, 'ανάλυση', 'αναλύσεις')}, τελευταία ${new Date(ss[0].date).toLocaleDateString('el-GR', { day: 'numeric', month: 'short' })}` : 'Καμία ανάλυση ακόμα'}</span></span>${trendText(tr)}<span class="board s">${board(sc[0])}</span></button>`;
  }).join('');
}
$('players').onclick = e => { const b = e.target.closest('.pl'); if (b) openPlayer(b.dataset.id); };

// ---------- new analysis
let ctrl = null, selPlayer = '', selHand = 'right';
function setupNote(t) { $('setupNote').hidden = !t; $('setupNote').textContent = t || ''; }

async function startNew(playerId) {
  stack = [];
  const players = (await db.all('players')).sort((a, b) => a.name.localeCompare(b.name, 'el'));
  selPlayer = playerId ?? (players.some(p => p.id === currentPlayer) ? currentPlayer : players[0]?.id ?? '');
  const renderChips = () => {
    $('playerChips').innerHTML = players.map(p => `<button data-id="${esc(p.id)}" aria-pressed="${p.id === selPlayer}">${esc(p.name)}</button>`).join('') + `<button data-id="" aria-pressed="${!selPlayer}">Νέος παίκτης</button>`;
    $('newPlayerBox').hidden = !!selPlayer;
    selHand = players.find(x => x.id === selPlayer)?.hand || selHand;
    seg('handSeg', selHand, v => selHand = v);
  };
  $('playerChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; selPlayer = b.dataset.id; renderChips(); if (!selPlayer) $('playerName').focus(); };
  renderChips();
  $('file').value = ''; $('pickText').textContent = 'Τράβηξε ή διάλεξε βίντεο'; setupNote('');
  $('setupCard').hidden = false; $('pickCard').hidden = true; $('runCard').hidden = true;
  ctrl = null;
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
  $('setupCard').hidden = true; $('pickCard').hidden = false;
  // long videos: choose which part to analyse
  let from = 0, len = v.duration > 40 ? 30 : 0;
  const to = () => len ? Math.min(v.duration, from + len) : v.duration;
  const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const label = () => { $('partText').textContent = len ? `Από ${clock(from)} ως ${clock(to())}` : 'Όλο το βίντεο'; $('partFrom').disabled = !len; };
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
    pc.onclick = null; $('startRun').disabled = true;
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
    const hip = p => [(p[23][0] + p[24][0]) / 2, (p[23][1] + p[24][1]) / 2];
    let chosen = found.people.length === 1 ? found.people[0] : null;
    const paint = () => {
      cx.drawImage(found.canvas, 0, 0);
      for (const p of found.people) drawSkeleton(cx, p, q => q, p === chosen ? '#ff8a1f' : '#ffffff', p === chosen ? 7 : 4);
      $('startRun').disabled = !chosen;
    };
    paint();
    if (!found.people.length) { $('pickNote').textContent = 'Δεν βρήκα κανέναν εδώ. Διάλεξε άλλο σημείο ή λήψη με όλο το σώμα στο κάδρο.'; return; }
    $('pickNote').textContent = chosen ? 'Βρήκα τον παίκτη.' : `Βρήκα ${found.people.length} άτομα. Πάτησε πάνω σε αυτόν που θέλεις.`;
    pc.onclick = e => {
      const r = pc.getBoundingClientRect();
      const x = (e.clientX - r.left) * pc.width / r.width, y = (e.clientY - r.top) * pc.height / r.height;
      const dist = p => Math.hypot(hip(p)[0] - x, hip(p)[1] - y);
      chosen = found.people.reduce((a, p) => dist(p) < dist(a) ? p : a);
      paint();
    };
    $('startRun').onclick = () => { if (!chosen) return; pc.onclick = null; turn++; run(file, v, hip(chosen), pid, from, to()); };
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
  $('pickCard').hidden = true; $('runCard').hidden = false; $('runTitle').textContent = 'Ανάλυση…';
  $('runNote').textContent = 'Ξεκινάω…';
  const bar = f => { $('runProg').firstElementChild.style.width = Math.round(f * 100) + '%'; };
  const view = $('runView'), vx = view.getContext('2d');
  bar(0); $('runStage').hidden = $('runProg').hidden = $('runKeep').hidden = false; $('cancel').textContent = 'Ακύρωση';
  const fail = (title, note) => { ctrl = null; $('runTitle').textContent = title; $('runNote').textContent = note; $('runProg').hidden = $('runKeep').hidden = true; $('cancel').textContent = 'Δοκίμασε άλλο βίντεο'; };
  ctrl = new AbortController();
  const unlock = keepAwake();
  try {
    const fps = +prefs.fps;
    const tr = await track(v, {
      fps, variant: prefs.model, start, from, to, signal: ctrl.signal,
      onFrame: (c, p) => { if (view.width !== c.width || view.height !== c.height) { view.width = c.width; view.height = c.height; } vx.drawImage(c, 0, 0); if (p) drawSkeleton(vx, p, q => q, '#ff8a1f', 6); },
      onProgress: (f, eta) => { bar(f); $('runNote').textContent = `${Math.round(f * 100)}%` + (Number.isFinite(eta) ? `, περίπου ${fmtTime(eta)} ακόμα` : ''); },
    });
    $('runNote').textContent = 'Βρίσκω τα χτυπήματα…';
    const session = { id: db.uid(), playerId: pid, date: new Date().toISOString(), file: file.name, duration: to - from, width: tr.width, height: tr.height, fps, hand: selHand, table: prefs.table, frames: tr.frames, // the 3D cross-check was only validated with the full model
      world: prefs.model === 'full' ? tr.world : null, from, stills: {}, feedback: {} };
    const res = runAnalysis(session);
    if (res.error) return fail('Η ανάλυση δεν ολοκληρώθηκε', res.error === 'player-lost' ? 'Ο παίκτης χάθηκε από το κάδρο στο μεγαλύτερο μέρος του βίντεο. Δοκίμασε λήψη όπου φαίνεται συνέχεια.' : 'Δεν βρέθηκε παίκτης.');
    const fh = res.strokes.filter(s => s.type === 'FH');
    if (!fh.length) return fail('Δεν βρήκα forehand', 'Δοκίμασε λήψη από το πλάι, με όλο το σώμα στο κάδρο. Αν το τραπέζι είναι στην άλλη πλευρά, όρισέ το στις Ρυθμίσεις.');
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
    fail('Η ανάλυση σταμάτησε', `Δοκίμασε πιο σύντομο κομμάτι. (${e.message || e})`);
  } finally { unlock(); }
}
$('cancel').onclick = () => ctrl ? ctrl.abort() : startNew();
const fmtTime = s => s > 90 ? Math.round(s / 60) + ' λεπτά' : Math.max(1, Math.round(s)) + ' δευτ.';

function cropBox(frames, idx, W, H) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const i of idx) for (const p of frames[i] || []) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const h = Math.min(H, (y1 - y0) * 1.35), w = Math.min(W, Math.max(h * 0.62, (x1 - x0) * 1.25));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - (y1 - y0) * 0.05;
  const x = Math.max(0, Math.min(W - w, cx - w / 2)), y = Math.max(0, Math.min(H - h, cy - h / 2));
  return { x, y, w, h };
}

// results are kept until the criteria change, so lists open at once
const cacheR = new Map();
function runAnalysis(s) {
  const key = s.id + JSON.stringify(criteria);
  if (!cacheR.has(key)) cacheR.set(key, analyze(s.frames, s.fps, { criteria, hand: s.hand, tableSide: s.table || undefined, world: s.world }));
  return cacheR.get(key);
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
  setBoard($('repBoard'), st.score);
  $('repTitle').textContent = new Date(s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'long' });
  $('repSub').textContent = `${fh.length} forehand σε ${Math.round(s.duration)}″. Σκορ με άριστα το 100.`;
  $('viewWarn').hidden = !r.diagonal;
  const card = (i, k) => {
    const fb = s.feedback[i.id], cs = fh.map(x => x.checks.find(c => c.id === i.id));
    return `<details class="issue" ${k ? '' : 'open'}><summary><h3>${esc(i.title)}</h3><span class="n">${i.bad} στα ${i.of}</span></summary><div class="in">
      ${fh.length <= 60 ? `<div class="balls" aria-hidden="true">${cs.map(c => `<i class="${c.unsure ? 'q' : c.ok ? '' : 'x'}"></i>`).join('')}</div>` : ''}
      <p>${esc(i.tip)}</p><p style="margin:0"><b>Άσκηση:</b> ${esc(DRILLS[i.id])}</p>
      <div class="fb" data-id="${i.id}"><button data-v="1" aria-pressed="${fb === true}">Συμφωνώ</button><button data-v="0" aria-pressed="${fb === false}">Διαφωνώ</button></div></div></details>`;
  };
  $('issues').innerHTML = r.issues.length
    ? r.issues.slice(0, 3).map(card).join('') + (r.issues.length > 3 ? `<details class="more"><summary>${plural(r.issues.length - 3, 'ακόμα λάθος', 'ακόμα λάθη')}</summary>${r.issues.slice(3).map(i => card(i, 1)).join('')}</details>` : '')
    : '<p style="margin:0">Κανένα κριτήριο δεν αποτυγχάνει σε πάνω από 3 στα 10 forehand. Καλή τεχνική σε αυτό το βίντεο.</p>';
  const withStills = fh.filter(x => s.stills[x.peak]);
  const top = r.issues[0];
  sel = (top && withStills.find(x => failed(x.checks.find(c => c.id === top.id)))) || withStills[0];
  $('strokes').innerHTML = withStills.map(x => {
    const bad = x.checks.filter(failed).length;
    return `<button data-p="${x.peak}">${(x.t + (s.from || 0)).toFixed(1)}s · ${bad ? plural(bad, 'λάθος', 'λάθη') : 'σωστό'}</button>`;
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
  $('legend').textContent = ghost
    ? 'Η μωβ φιγούρα δείχνει τη σωστή κίνηση, στο μέγεθος του παίκτη. Οι κόκκινες γραμμές είναι αυτό που έκανε.'
    : 'Πράσινο σωστό, κόκκινο λάθος, γκρι δεν φαίνεται καθαρά και δεν μετράει. Η κίτρινη γραμμή είναι η μέση των ποδιών και η κουκκίδα οι ώμοι.';
  const stl = s.stills[sel.peak];
  $('phases').innerHTML = PHASES.map(([ph, name]) => {
    const cs = sel.checks.filter(c => c.phase === ph);
    return `<figure><canvas data-ph="${ph}"></canvas><figcaption><b>${name}</b>${cs.map(c => `<span class="chk ${c.unsure ? 'q' : c.ok ? '' : 'x'}">${c.unsure ? '?' : c.ok ? '✓' : '✗'} ${CHECK_TEXT[c.id][0]}: ${c.unsure ? 'δεν φαίνεται καθαρά' : CHECK_TEXT[c.id][1](c.v, c.ok)}</span>`).join('')}</figcaption></figure>`;
  }).join('');
  $('dots').innerHTML = PHASES.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('');
  const human = ghost ? loadHuman() : null, around = Object.values(sel.phases).map(p => s.frames[p.frame]).filter(Boolean), stroke = sel;
  for (const cv of $('phases').querySelectorAll('canvas')) {
    const ph = cv.dataset.ph, img = new Image();
    img.onload = async () => { await human; if (sel === stroke && cv.isConnected) drawPhase(cv, img, stl, s.frames[sel.phases[ph].frame], sel, ph, { ghost, C: r.criteria, torso: r.torso, fwd: r.fwd, hand: r.hand, around, kind: prefs.stroke }); };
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

// ---------- card to send: result only, no photo of the player
async function shareCard() {
  const { s, p, r } = current, W = 1080, H = 1160, c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = W; c.height = H;
  await Promise.all(['800 80px "Sofia Sans XC"', '700 40px "Sofia Sans"'].flatMap(f => [document.fonts.load(f, 'Αα'), document.fonts.load(f, 'Aa1')]));
  x.fillStyle = '#1b4f9f'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#fff'; x.lineWidth = 14; x.strokeRect(40, 40, W - 80, H - 80);
  const text = (t, X, Y, font, col = '#fff') => { x.font = font; x.fillStyle = col; x.fillText(t, X, Y); };
  const wrap = (t, X, Y, w, lh, font, col) => { x.font = font; let ln = ''; for (const wd of t.split(' ')) { if (x.measureText(ln + wd).width > w) { text(ln.trim(), X, Y, font, col); Y += lh; ln = ''; } ln += wd + ' '; } text(ln.trim(), X, Y, font, col); return Y + lh; };
  let nm = 104; do { x.font = `800 ${nm}px "Sofia Sans XC"`; nm -= 4; } while (x.measureText(p.name).width > 500 && nm > 40);
  text(p.name, 100, 190, x.font);
  text(`Forehand, ${new Date(s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' })}`, 100, 250, '500 38px "Sofia Sans"', '#cfdef5');
  const dg = String(pc100(sessionStats(r).score)).padStart(2, '0');
  [...dg].forEach((d, i) => {
    const X = W - 100 - (dg.length - i) * 130 + 10;
    x.fillStyle = '#0d1d36'; x.beginPath(); x.roundRect(X, 100, 120, 172, 12); x.fill();
    x.textAlign = 'center'; text(d, X + 60, 242, '800 168px "Sofia Sans XC"'); x.textAlign = 'left';
    x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(X, 185, 120, 3);
  });
  x.fillStyle = '#fff'; x.fillRect(100, 330, W - 200, 6);
  const top = r.issues.slice(0, 3);
  text(top.length ? 'Τι να δουλέψει' : 'Πολύ καλή τεχνική', 100, 430, '800 76px "Sofia Sans XC"');
  let y = 520;
  if (!top.length) wrap('Κανένα λάθος δεν επαναλαμβάνεται σε αυτό το βίντεο. Συνεχίζει έτσι.', 100, y, W - 200, 54, '500 42px "Sofia Sans"', '#fff');
  for (const i of top) {
    x.fillStyle = '#ff8a1f'; x.beginPath(); x.arc(118, y - 15, 18, 0, 7); x.fill();
    y = wrap(i.title, 160, y, W - 260, 56, '750 46px "Sofia Sans"', '#fff');
    y = wrap(DRILLS[i.id], 160, y, W - 260, 48, '500 36px "Sofia Sans"', '#cfdef5') + 34;
  }
  return new Promise(res => c.toBlob(res, 'image/png'));
}
$('shareBtn').onclick = async () => {
  const b = $('shareBtn'); b.disabled = true;
  try {
    const file = new File([await shareCard()], 'analysi-forehand.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); }
  } catch (e) { if (e.name !== 'AbortError') console.warn(e); }
  b.disabled = false;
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
  const stats = ss.map(s => { const r = runAnalysis(s); return { s, r, st: sessionStats(r) }; });
  const last = stats.at(-1), prev = stats.at(-2);
  setBoard($('pvBoard'), last?.st.score);
  const d = prev ? pc100(last.st.score) - pc100(prev.st.score) : null;
  $('pvTrend').textContent = d === null ? (last ? 'Πρώτη ανάλυση' : 'Χωρίς ανάλυση') : d === 0 ? 'Ίδιο σκορ με πριν' : `${Math.abs(d)} ${Math.abs(d) === 1 ? 'πόντος' : 'πόντοι'} ${d > 0 ? 'πάνω' : 'κάτω'} από πριν`;
  $('pvSub').textContent = `${p.hand === 'left' ? 'Αριστερόχειρας' : 'Δεξιόχειρας'}, ${plural(ss.length, 'ανάλυση', 'αναλύσεις')}`;
  $('chartBox').hidden = $('chgBox').hidden = !prev;
  if (prev) {
    const a = missShares(prev.r), b = missShares(last.r);
    const ch = Object.keys(ISSUES).map(id => ({ id, d: Math.round((b[id] - a[id]) * 100), a: a[id], b: b[id] })).filter(x => Math.abs(x.d) >= 15).sort((x, y) => x.d - y.d);
    $('changes').innerHTML = ch.map(x => `<div class="chg"><b>${esc(ISSUES[x.id].title)}</b><span class="${x.d < 0 ? 'up' : 'down'}">${x.d < 0 ? 'Λιγότερο' : 'Πιο συχνά'}: από ${pc100(x.a)}% σε ${pc100(x.b)}% των forehand</span></div>`).join('') || '<p class="mute" style="margin:0">Καμία μεγάλη αλλαγή στα λάθη.</p>';
  }
  $('sessions').innerHTML = stats.slice().reverse().map(({ s, st }) =>
    `<button class="sess" data-id="${esc(s.id)}"><span class="grow"><b>${new Date(s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' })}</b><span class="mute">${st.forehands} forehand</span></span><span class="board s">${board(st.score)}</span></button>`).join('') || '<p class="mute" style="margin:0">Καμία ανάλυση ακόμα.</p>';
  if (prev) drawChart(stats);
}
$('sessions').onclick = e => { const b = e.target.closest('.sess'); if (b) openReport(b.dataset.id); };
$('pvNew').onclick = () => startNew(currentPlayer);
$('renPlayer').onclick = async () => {
  const p = await db.get('players', currentPlayer), name = await ask('Νέο όνομα', p.name);
  if (!name) return;
  p.name = name; await db.put('players', p); $('title').textContent = name;
};
$('delPlayer').onclick = async () => {
  if (!(await ask('Να διαγραφεί ο παίκτης και όλες οι αναλύσεις του;'))) return;
  for (const s of await db.byPlayer(currentPlayer)) await db.del('sessions', s.id);
  await db.del('players', currentPlayer); currentPlayer = null; renderHome();
};

function drawChart(stats) {
  const svg = $('chart'), W = svg.clientWidth || 340, H = 190, x0 = 34, x1 = W - 20, y0 = 26, y1 = H - 30;
  stats = stats.slice(-8);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const x = i => x0 + 14 + i * (x1 - x0 - 28) / (stats.length - 1), y = v => y1 - (v || 0) * (y1 - y0);
  svg.innerHTML = [0, .5, 1].map(g => `<line x1="${x0}" x2="${x1}" y1="${y(g)}" y2="${y(g)}" stroke="#cfd8e4" stroke-width="2"/><text x="${x0 - 8}" y="${y(g) + 5}" text-anchor="end" font-size="14" fill="#51617b">${g * 100}</text>`).join('')
    + `<path d="${stats.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.st.score)}`).join('')}" fill="none" stroke="#1b4f9f" stroke-width="4" stroke-linejoin="round"/>`
    + stats.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.st.score)}" r="8" fill="#ff8a1f"/><text x="${x(i)}" y="${y(d.st.score) - 14}" text-anchor="middle" font-size="17" font-weight="750" fill="#0d1d36">${pc100(d.st.score) ?? ''}</text><text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="14" fill="#51617b">${new Date(d.s.date).toLocaleDateString('el-GR', { day: 'numeric', month: 'numeric' })}</text>`).join('');
}

// ---------- settings
const CRIT_FIELDS = [
  ['readyKnee', 'Γόνατο στην αναμονή, από ως (°)', 2],
  ['backKnee', 'Πίσω γόνατο στην προετοιμασία, από ως (°)', 2],
  ['contactKneeMax', 'Γόνατο στην επαφή, το πολύ (°)', 1],
  ['followKneeMax', 'Γόνατο στο τελείωμα, το πολύ (°)', 1],
  ['trunkBack', 'Κορμός μπροστά στην προετοιμασία, από ως (°)', 2],
  ['balanceMin', 'Ώμοι πίσω από τα πόδια, το πολύ (μήκη κορμού, αρνητικό)', 1],
  ['footLiftMax', 'Μπροστινό πόδι στον αέρα, το πολύ (μήκη κορμού)', 1],
  ['handHighMax', 'Χέρι πάνω από τη μύτη στο τελείωμα, το πολύ (μήκη κορμού)', 1],
  ['speedThreshold', 'Ταχύτητα χεριού που μετράει ως χτύπημα', 1],
  ['kneeTolerance', 'Ανοχή στις γωνίες γονάτου (°)', 1],
];
function renderSettings() {
  const field = ([k, label, n]) => {
    const v = criteria[k], one = (id, val) => `<input id="${id}" aria-label="${label}" type="number" inputmode="decimal" step="any" value="${val}">`;
    return `<div class="crit"><span>${label}</span>${n === 2 ? one(`c_${k}_0`, v[0]) + one(`c_${k}_1`, v[1]) : '<span></span>' + one(`c_${k}`, v)}</div>`;
  };
  // the angles a coach thinks in come first, the rest are fine-tuning
  $('critList').innerHTML = CRIT_FIELDS.slice(0, 5).map(field).join('') + `<details class="more"><summary>Λεπτές ρυθμίσεις</summary><p class="mute small">Το 1 είναι ένα μήκος κορμού του παίκτη.</p>${CRIT_FIELDS.slice(5).map(field).join('')}</details>`;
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
