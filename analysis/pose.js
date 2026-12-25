// Runs MediaPipe Pose Landmarker over a video file, frame by frame, on the phone itself.
// Nothing is uploaded: the video stays in the browser.

const LIB_VER = '1.2.3';
const CDN = {
  lib: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${LIB_VER}/vision_bundle.mjs`,
  wasm: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${LIB_VER}/wasm`,
  model: v => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/pose_landmarker_${v}.task`,
};
// ?local uses files next to the app (for testing without internet)
const LOCAL = new URLSearchParams(location.search).has('local');
const SRC = LOCAL
  ? { lib: './vendor/vision_bundle.mjs', wasm: './vendor/wasm', model: v => `./vendor/pose_landmarker_${v}.task` }
  : CDN;

let cache = {};
// MediaPipe needs strictly increasing timestamps for every call on the same model
let clock = 0;
const tick = (ms = 0) => (clock = Math.max(clock + 1, Math.round(ms)));
async function landmarker(variant, numPoses) {
  const key = variant + numPoses;
  if (cache[key]) return cache[key];
  const { FilesetResolver, PoseLandmarker } = await import(SRC.lib);
  const fs = await FilesetResolver.forVisionTasks(SRC.wasm);
  const make = delegate => PoseLandmarker.createFromOptions(fs, {
    baseOptions: { modelAssetPath: SRC.model(variant), delegate },
    runningMode: 'VIDEO', numPoses,
    minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  let pl;
  try { pl = await make('GPU'); } catch { pl = await make('CPU'); }
  return (cache[key] = pl);
}

export async function loadVideo(file) {
  document.getElementById('work-video')?.remove();
  const v = document.createElement('video');
  v.id = 'work-video';
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  // Safari on iPhone decodes frames reliably only for a video that is in the page
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(v);
  v.src = URL.createObjectURL(file);
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), 30000);
    v.onloadedmetadata = () => { clearTimeout(t); res(); };
    v.onerror = () => { clearTimeout(t); rej(new Error('video')); };
    v.load();
  });
  // iOS only decodes after a first play
  try { await v.play(); v.pause(); } catch {}
  return v;
}

export async function seek(v, t) {
  if (Math.abs(v.currentTime - t) < 1e-3) return;
  await Promise.race([new Promise(res => { v.onseeked = res; v.currentTime = t; }), new Promise(r => setTimeout(r, 3000))]);
  if (v.requestVideoFrameCallback) await Promise.race([new Promise(r => v.requestVideoFrameCallback(r)), new Promise(r => setTimeout(r, 60))]);
}

// Canvas that the model sees: longest side capped, so phones stay fast
export function frameCanvas(v, maxSide = 720) {
  const s = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
  return c;
}

const toPx = (pose, c) => pose.map(q => [q.x * c.width, q.y * c.height, q.visibility ?? 1]);
const toWorld = pose => pose.map(q => [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3)]);
const center = p => [(p[23][0] + p[24][0]) / 2, (p[23][1] + p[24][1]) / 2];

// All people in one frame, for the "tap the player" step
export async function detectPeople(v, t, variant) {
  const pl = await landmarker(variant, 3);
  const c = frameCanvas(v);
  await seek(v, t);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const r = pl.detectForVideo(c, tick());
  return { canvas: c, people: r.landmarks.map(p => toPx(p, c)) };
}

// From second `from` to `to`. Follows the chosen player by staying with the pose closest to where they were.
// The video is played (paused on each frame we need) rather than seeked: seeking makes the
// decoder start again from the last keyframe every time, which is many times slower.
export async function track(v, { fps, variant, start, from = 0, to = v.duration, onFrame, onProgress, signal }) {
  const pl = await landmarker(variant, 3);
  const c = frameCanvas(v), cx = c.getContext('2d');
  const n = Math.floor((to - from) * fps);
  const got = [];          // [mediaTime, pose | null, small jpeg, 3D pose | null]
  const tk = Math.min(1, 560 / c.height), tc = document.createElement('canvas');
  tc.width = Math.round(c.width * tk); tc.height = Math.round(c.height * tk);
  const tcx = tc.getContext('2d');
  let last = start;
  const base = clock + 1000;
  const t0 = performance.now();

  const process = t => {
    cx.drawImage(v, 0, 0, c.width, c.height);
    const r = pl.detectForVideo(c, tick(base + (t - from) * 1000));
    const people = r.landmarks.map(p => toPx(p, c));
    let best = null, bi = -1, bd = Infinity;
    for (const [i, p] of people.entries()) {
      const d = Math.hypot(center(p)[0] - last[0], center(p)[1] - last[1]);
      if (d < bd) { bd = d; best = p; bi = i; }
    }
    tcx.drawImage(c, 0, 0, tc.width, tc.height);
    const jpg = tc.toDataURL('image/jpeg', 0.7);
    if (best && bd < c.width * 0.35) { got.push([t, best.map(q => [+q[0].toFixed(1), +q[1].toFixed(1), +q[2].toFixed(2)]), jpg, toWorld(r.worldLandmarks[bi])]); last = center(best); }
    else got.push([t, null, jpg, null]);
    onFrame?.(c, best && bd < c.width * 0.35 ? best : null);
    const f = Math.min(1, (t - from) / (to - from)), el = (performance.now() - t0) / 1000;
    if (got.length % 5 === 0) onProgress?.(f, f > 0.02 ? el / f * (1 - f) : NaN);
  };

  let next = from;
  const passed = t => { while (next <= t + 0.5 / fps) next += 1 / fps; };
  if (v.requestVideoFrameCallback) {
    await seek(v, from);
    await new Promise((resolve, reject) => {
      let done = false, lastFrame = performance.now();
      const stop = (fn, arg) => { if (done) return; done = true; clearInterval(dog); document.removeEventListener('visibilitychange', wake); v.onended = null; v.pause(); fn(arg); };
      // pause() right after play() rejects with AbortError, which is harmless. Anything else
      // (Low Power Mode blocks playback on iPhone) moves on to the seeking loop below.
      const play = () => v.play().catch(e => { if (e.name !== 'AbortError') stop(resolve); });
      const wake = () => { lastFrame = performance.now(); if (!document.hidden && !done) play(); };
      const dog = setInterval(() => {
        if (signal?.aborted) stop(reject, new Error('cancelled'));
        else if (!document.hidden && performance.now() - lastFrame > 8000) stop(resolve);
      }, 500);
      document.addEventListener('visibilitychange', wake);
      v.onended = () => { next = Infinity; stop(resolve); };
      const cb = (_now, meta) => {
        if (done) return;
        if (signal?.aborted) return stop(reject, new Error('cancelled'));
        const t = meta.mediaTime;
        if (t >= to) { next = Infinity; return stop(resolve); }
        if (t + 0.5 / fps >= next) {
          v.pause();
          try { process(t); } catch (e) { return stop(reject, e); }
          passed(t);
          if (next >= to - 0.5 / fps) return stop(resolve);
          v.requestVideoFrameCallback(cb);
          play();
        } else v.requestVideoFrameCallback(cb);
        lastFrame = performance.now();
      };
      v.playbackRate = 1;
      v.requestVideoFrameCallback(cb);
      play();
    });
  }
  // whatever playback did not cover, one seek per frame
  while (next < to - 0.5 / fps) {
    if (signal?.aborted) throw new Error('cancelled');
    const t = next;
    await seek(v, t);
    process(t);
    passed(t);
    await new Promise(r => setTimeout(r));
  }

  // put the poses on an even time grid (i / fps), taking the nearest processed frame
  const frames = [], thumbs = [], world = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = from + i / fps;
    while (j < got.length - 1 && Math.abs(got[j + 1][0] - t) <= Math.abs(got[j][0] - t)) j++;
    const near = got.length && Math.abs(got[j][0] - t) < 1.5 / fps;
    frames.push(near ? got[j][1] : null);
    world.push(near ? got[j][3] : null);
    thumbs.push(got.length ? got[j][2] : null);
  }
  return { frames, world, thumbs, thumbScale: tk, width: c.width, height: c.height, fps };
}

// Small JPEG of one moment, cropped around the player, from the frame kept while tracking
export async function still(thumb, scale, box, outH = 560) {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = thumb; });
  const c = document.createElement('canvas');
  c.height = Math.min(outH, Math.round(box.h * scale * 1.5)); c.width = Math.round(c.height * box.w / box.h);
  c.getContext('2d').drawImage(img, box.x * scale, box.y * scale, box.w * scale, box.h * scale, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}
