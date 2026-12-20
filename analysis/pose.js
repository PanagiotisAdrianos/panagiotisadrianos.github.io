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
  await new Promise(res => { v.onseeked = res; v.currentTime = t; });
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

// Whole video. Follows the chosen player by staying with the pose closest to where they were.
// The video is played (paused on each frame we need) rather than seeked: seeking makes the
// decoder start again from the last keyframe every time, which is many times slower.
export async function track(v, { fps, variant, start, onProgress, signal }) {
  const pl = await landmarker(variant, 3);
  const c = frameCanvas(v), cx = c.getContext('2d');
  const n = Math.floor(v.duration * fps);
  const got = [];          // [mediaTime, pose | null, small jpeg]
  const tk = Math.min(1, 560 / c.height), tc = document.createElement('canvas');
  tc.width = Math.round(c.width * tk); tc.height = Math.round(c.height * tk);
  const tcx = tc.getContext('2d');
  let last = start;
  const base = clock + 1000;
  const t0 = performance.now();

  const process = t => {
    cx.drawImage(v, 0, 0, c.width, c.height);
    const people = pl.detectForVideo(c, tick(base + t * 1000)).landmarks.map(p => toPx(p, c));
    let best = null, bd = Infinity;
    for (const p of people) {
      const d = Math.hypot(center(p)[0] - last[0], center(p)[1] - last[1]);
      if (d < bd) { bd = d; best = p; }
    }
    tcx.drawImage(c, 0, 0, tc.width, tc.height);
    const jpg = tc.toDataURL('image/jpeg', 0.7);
    if (best && bd < c.width * 0.35) { got.push([t, best.map(q => [+q[0].toFixed(1), +q[1].toFixed(1), +q[2].toFixed(2)]), jpg]); last = center(best); }
    else got.push([t, null, jpg]);
    const f = Math.min(1, t / v.duration), el = (performance.now() - t0) / 1000;
    if (got.length % 5 === 0) onProgress?.(f, f > 0.02 ? el / f * (1 - f) : NaN);
  };

  if (v.requestVideoFrameCallback) {
    await seek(v, 0);
    await new Promise((resolve, reject) => {
      let next = 0, done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      v.onended = finish;
      const cb = async (_now, meta) => {
        if (done) return;
        if (signal?.aborted) { v.pause(); done = true; reject(new Error('cancelled')); return; }
        const t = meta.mediaTime;
        if (t + 0.5 / fps >= next) {
          v.pause();
          try { process(t); } catch (e) { done = true; reject(e); return; }
          while (next <= t + 0.5 / fps) next += 1 / fps;
          if (t >= v.duration - 1 / fps) { finish(); return; }
          v.requestVideoFrameCallback(cb);
          v.play().catch(reject);
        } else v.requestVideoFrameCallback(cb);
      };
      v.playbackRate = 1;
      v.requestVideoFrameCallback(cb);
      v.play().catch(reject);
    });
    v.pause();
  } else {
    for (let i = 0; i < n; i++) {
      if (signal?.aborted) throw new Error('cancelled');
      await seek(v, i / fps);
      process(i / fps);
    }
  }

  // put the poses on an even time grid (i / fps), taking the nearest processed frame
  const frames = [], thumbs = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    while (j < got.length - 1 && Math.abs(got[j + 1][0] - t) <= Math.abs(got[j][0] - t)) j++;
    const near = got.length && Math.abs(got[j][0] - t) < 1.5 / fps;
    frames.push(near ? got[j][1] : null);
    thumbs.push(got.length ? got[j][2] : null);
  }
  return { frames, thumbs, thumbScale: tk, width: c.width, height: c.height, fps };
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
