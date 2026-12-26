// Local-only video pipeline. Render distinct scene states before encoding so
// DOM rendering does not make the video clock drift. Bound raw-frame memory
// and encoded output explicitly; do not silently crop/downgrade a selection.
import { createSceneTimeline, entryTypingBoundaries, timelineFrameAt } from './timeline.js';
import { projectExportEvents } from './export-snapshot.js';
import { createVideoFrameRenderer } from './export-renderer.js';
import { EventType } from './script-parser.js';
import { state } from '../state.js';
import { customSpeakerColor } from '../config.js';

export const VIDEO_EXPERIMENT = Object.freeze({
  width: 360,
  height: 640,
  durationMs: 15000,
  fps: 24,
  maxFrames: 48,
  bitrate: 1_500_000,
  maxEncodedBytes: 24 * 1024 * 1024,
});

export const VIDEO_QUALITIES = Object.freeze([
  Object.freeze({ id: 'standard', label: 'Standart', width: 360, height: 640, bitrate: 1_500_000 }),
  Object.freeze({ id: 'high', label: 'Yüksek', width: 540, height: 960, bitrate: 2_700_000 }),
]);

export const VIDEO_EXPORT_LIMITS = Object.freeze({
  maxRangeMs: 180000,
  finalHoldMs: 250,
  fps: 24,
  maxFrames: 120,
  maxRawBytes: 96 * 1024 * 1024,
  maxEncodedBytes: 64 * 1024 * 1024,
});

const CANDIDATES = [
  { mimeType: 'video/mp4;codecs=avc1.42001f', label: 'MP4 (H.264)', extension: 'mp4' },
  { mimeType: 'video/mp4', label: 'MP4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9', label: 'WebM (VP9)', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', label: 'WebM (VP8)', extension: 'webm' },
  { mimeType: 'video/webm', label: 'WebM', extension: 'webm' },
];

function abortError() { return new DOMException('Video kaydı iptal edildi.', 'AbortError'); }
function checkAbort(signal) { if (signal?.aborted) throw abortError(); }
function checkVisible() {
  if (document.visibilityState === 'hidden') throw new Error('Video kaydı sırasında bu sayfayı açık tutun.');
}

/** Browser capability probe, not a promise of an encoder actually starting. */
export function getVideoCapabilities() {
  if (typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function' ||
      typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { supported: false, formats: [], reason: 'Bu tarayıcı tuvalden video kaydını desteklemiyor.' };
  }
  const formats = [];
  for (const candidate of CANDIDATES) {
    // Prefer a named codec to the ambiguous container-only alternative.
    if (!candidate.mimeType.includes(';') && formats.some(format => format.extension === candidate.extension)) continue;
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) formats.push({ ...candidate });
    } catch { /* Invalid/unsupported format. */ }
  }
  return formats.length ? { supported: true, formats } : {
    supported: false, formats: [], reason: 'Tarayıcı desteklenen bir MP4 veya WebM kayıt biçimi bildirmedi.',
  };
}

const VISIBLE_EVENTS = new Set([EventType.MESSAGE, EventType.ADD, EventType.LEAVE, EventType.SYSTEM, EventType.REACTION]);

/**
 * Boundaries that can change the visible scene. A range begins with the exact
 * projection at startMs (including earlier history); all reached effects are
 * kept at the original speed. timeMs is relative to the output, positionMs
 * is the source scene clock. When the endpoint has no visible changes it is
 * already represented by the last frame.
 */
function collectFrames(timeline, { startMs, endMs, maxFrames, inclusiveEnd, limitMessage }) {
  if (!timeline?.entries?.length) throw new Error('Video çıktısı için önce oynatılabilir bir senaryo yazın.');
  const includes = ms => ms >= startMs && (inclusiveEnd ? ms <= endMs : ms < endMs);
  const timestamps = new Set([startMs]);
  for (const entry of timeline.entries) {
    if (entry.startMs > endMs) break;
    // Waits and tick defaults don't redraw existing messages. Typing start
    // and end, message delivery, visible system effects and reactions do.
    for (const boundary of entryTypingBoundaries(entry)) {
      if (includes(boundary)) timestamps.add(boundary);
    }
    if (VISIBLE_EVENTS.has(entry.event.type) && includes(entry.endMs)) timestamps.add(entry.endMs);
  }
  if (inclusiveEnd) timestamps.add(endMs);

  let previous = null;
  const frames = [];
  for (const positionMs of [...timestamps].sort((a, b) => a - b)) {
    const frame = timelineFrameAt(timeline, positionMs);
    const key = JSON.stringify([
      frame.events.filter(event => VISIBLE_EVENTS.has(event.type)).length,
      frame.typing || null,
      frame.members,
    ]);
    if (key === previous) continue;
    previous = key;
    frames.push({ timeMs: positionMs - startMs, ...frame });
    if (frames.length > maxFrames) throw new Error(limitMessage);
  }
  return frames;
}

// Keep Phase 69's 15-second experiment API available for existing consumers.
export function planVideoFrames(timeline, { durationMs = VIDEO_EXPERIMENT.durationMs, maxFrames = VIDEO_EXPERIMENT.maxFrames } = {}) {
  return collectFrames(timeline, {
    startMs: 0, endMs: durationMs, maxFrames, inclusiveEnd: false,
    limitMessage: 'İlk 15 saniyede çok fazla görüntü değişimi var. Daha yavaş bir sahneyle yeniden deneyin.',
  });
}

/** Calculate a safe, complete recording before allocating any canvases. */
export function getVideoExportPlan(timeline, { startMs = 0, endMs = timeline?.durationMs, quality = 'standard' } = {}) {
  if (!timeline?.entries?.length || !Number.isSafeInteger(timeline.durationMs) || timeline.durationMs < 0) {
    throw new Error('Video çıktısı için önce oynatılabilir bir senaryo yazın.');
  }
  const preset = VIDEO_QUALITIES.find(item => item.id === quality);
  if (!preset) throw new Error('Video çözünürlüğü geçersiz. Desteklenen bir seçenek seçin.');
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 ||
      endMs > timeline.durationMs || endMs < startMs || (endMs === startMs && timeline.durationMs !== 0)) {
    throw new Error('Başlangıç ve bitiş zamanlarını sahne süresi içinde geçerli bir aralık olarak seçin.');
  }
  const sceneDurationMs = endMs - startMs;
  if (sceneDurationMs > VIDEO_EXPORT_LIMITS.maxRangeMs) {
    throw new Error('Tek video en fazla 180 saniyelik bir sahne aralığını alabilir. Daha kısa bir zaman aralığı seçin.');
  }
  const { width, height, bitrate } = preset;
  // Four bytes per pixel + two frame-sized buffers (output/scratch).
  // This is a conservative estimate, not a measurement of browser memory.
  const frameBytes = width * height * 4;
  const maxFrames = Math.min(VIDEO_EXPORT_LIMITS.maxFrames, Math.floor(VIDEO_EXPORT_LIMITS.maxRawBytes / frameBytes) - 2);
  const frames = collectFrames(timeline, {
    startMs, endMs, maxFrames, inclusiveEnd: true,
    limitMessage: `Bu aralıkta ${width} × ${height} çözünürlük için çok fazla görüntü değişimi var (en fazla ${maxFrames}). Daha kısa bir zaman aralığı veya daha düşük çözünürlük seçin; seri PNG de alabilirsiniz.`,
  });
  return {
    startMs, endMs, quality, width, height, bitrate, sceneDurationMs,
    durationMs: sceneDurationMs + VIDEO_EXPORT_LIMITS.finalHoldMs,
    finalHoldMs: VIDEO_EXPORT_LIMITS.finalHoldMs,
    fps: VIDEO_EXPORT_LIMITS.fps,
    frameCount: frames.length,
    estimatedMemoryBytes: (frames.length + 2) * frameBytes,
    maxFrames, maxEncodedBytes: VIDEO_EXPORT_LIMITS.maxEncodedBytes,
    frames,
  };
}

function report(callback, detail) {
  // A view may be closed while recording; never let a stale progress renderer
  // prevent release of the recording stream.
  try { callback?.(detail); } catch { /* Recording owns its cleanup. */ }
}

async function recordCanvasFrames(frames, mimeType, signal, onProgress, options) {
  checkAbort(signal); checkVisible();
  const { width, height, durationMs, fps, bitrate, maxEncodedBytes } = options;
  const output = document.createElement('canvas');
  output.width = width; output.height = height;
  let stream;
  try {
    const ctx = output.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Video tuvali oluşturulamadı.');
    ctx.drawImage(frames[0].canvas, 0, 0);
    stream = output.captureStream(fps);
    let recorder;
    try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate }); }
    catch { throw new Error('Seçilen video biçimi başlatılamadı. Desteklenen başka bir biçimi deneyin.'); }
    return await new Promise((resolve, reject) => {
      let timer, deadline, start, elapsedMs = 0, settled = false, index = 0, bytes = 0, lastReport = -250, lastChange = 0;
      const chunks = [];
      function cleanup() {
        clearTimeout(timer); clearTimeout(deadline);
        signal?.removeEventListener('abort', cancel);
        document.removeEventListener('visibilitychange', visibility);
        recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
      }
      function fail(error) {
        if (settled) return;
        settled = true; cleanup();
        if (recorder.state !== 'inactive') {
          try { recorder.stop(); } catch { /* Stream can already be closed. */ }
        }
        reject(error);
      }
      function cancel() { fail(abortError()); }
      function visibility() {
        if (document.visibilityState === 'hidden') fail(new Error('Video kaydı sırasında sayfa arka plana geçti. Yeniden deneyin.'));
      }
      function tick() {
        if (settled) return;
        try {
          checkAbort(signal); checkVisible();
          if (recorder.state !== 'recording') throw new Error('Video kaydı beklenmedik biçimde durdu.');
          const elapsed = performance.now() - start;
          // Keep the last state visible until the requested duration. Use a
          // monotonic clock instead of counting timers (which can drift).
          if (elapsed > durationMs + 200) throw new Error('Cihaz kayıt hızını koruyamadı. Daha kısa bir aralık veya daha düşük çözünürlük deneyin.');
          const sceneTime = Math.min(elapsed, durationMs);
          const previousIndex = index;
          while (index + 1 < frames.length && frames[index + 1].timeMs <= sceneTime) index++;
          if (previousIndex !== index) lastChange = elapsed;
          ctx.drawImage(frames[index].canvas, 0, 0);
          if (elapsed >= durationMs) {
            // A suspended/busy tab can advance time without allowing a
            // frame to be captured. The explicit end hold must not vanish.
            if (options.finalHoldMs && elapsed - lastChange < options.finalHoldMs / 2) {
              throw new Error('Cihaz son görüntüyü yeterince gösteremedi. Daha kısa bir aralık veya daha düşük çözünürlük deneyin.');
            }
            elapsedMs = elapsed;
            recorder.stop();
            report(onProgress, { phase: 'recording', current: durationMs, total: durationMs, elapsedMs, durationMs });
            return;
          }
          if (elapsed - lastReport >= 250) {
            lastReport = elapsed;
            report(onProgress, { phase: 'recording', current: elapsed, total: durationMs, elapsedMs: elapsed, durationMs });
          }
          timer = setTimeout(tick, Math.min(durationMs - elapsed, 1000 / fps));
        } catch (error) { fail(error); }
      }
      recorder.ondataavailable = event => {
        if (!event.data?.size || settled) return;
        bytes += event.data.size;
        if (bytes > maxEncodedBytes) {
          fail(new Error('Video güvenli dosya boyutunu aştı. Daha kısa bir aralık veya düşük çözünürlük deneyin.')); return;
        }
        chunks.push(event.data);
      };
      recorder.onerror = () => fail(new Error('Video kodlayıcı hata verdi. Başka bir biçimi deneyin.'));
      recorder.onstop = () => {
        if (settled) return;
        if (!elapsedMs) { fail(new Error('Video kaydı erken durdu. Yeniden deneyin.')); return; }
        const actualMimeType = recorder.mimeType || mimeType;
        const blob = new Blob(chunks, { type: actualMimeType });
        if (!blob.size) { fail(new Error('Tarayıcı boş bir video kaydı oluşturdu.')); return; }
        settled = true; cleanup(); resolve({ blob, mimeType: actualMimeType, elapsedMs });
      };
      signal?.addEventListener('abort', cancel, { once: true });
      document.addEventListener('visibilitychange', visibility);
      try {
        checkAbort(signal); checkVisible();
        recorder.start(1000);
        start = performance.now();
        // Even an unresponsive encoder must not leave this session busy.
        deadline = setTimeout(() => fail(new Error('Video kaydı zaman aşımına uğradı.')), durationMs + 5000);
        tick();
      } catch (error) { fail(error); }
    });
  } finally {
    stream?.getTracks().forEach(track => track.stop());
    output.width = 0; output.height = 0;
  }
}

let recording = false;

function sceneWarnings(scene) {
  return scene.summary?.errors || scene.summary?.warnings
    ? ['Senaryodaki doğrulama bildirimleri nedeniyle bazı satırlar eksik olabilir.']
    : [];
}

async function recordPlan({ scene, plan, options, mimeType, signal, onProgress, warnings }) {
  checkAbort(signal); checkVisible();
  if (recording) throw new Error('Önceki video kaydı henüz kapanıyor. Biraz sonra yeniden deneyin.');
  const capabilities = getVideoCapabilities();
  if (!capabilities.supported) throw new Error(capabilities.reason);
  const selected = mimeType || capabilities.formats[0].mimeType;
  if (!capabilities.formats.some(format => format.mimeType === selected)) throw new Error('Bu video biçimi tarayıcıda desteklenmiyor.');
  const { width, height, durationMs, fps } = options;
  recording = true;
  const sourcePeople = state.get('people') || {};
  const people = Object.fromEntries(Object.keys(sourcePeople).map(name => [name, { color: customSpeakerColor(sourcePeople, name) }]));
  const frames = [];
  const preparationStart = performance.now();
  const local = new AbortController();
  const propagateAbort = () => local.abort();
  let hidden = false;
  const visibility = () => {
    if (document.visibilityState === 'hidden') {
      hidden = true;
      local.abort();
    }
  };
  signal?.addEventListener('abort', propagateAbort, { once: true });
  document.addEventListener('visibilitychange', visibility);
  let renderer;
  try {
    checkAbort(signal); checkVisible();
    renderer = await createVideoFrameRenderer({ width, height, signal: local.signal });
    for (let i = 0; i < plan.length; i++) {
      checkAbort(local.signal); checkVisible();
      report(onProgress, { phase: 'preparing', current: i, total: plan.length });
      const entry = plan[i];
      const snapshot = projectExportEvents({
        events: entry.events,
        fullEvents: scene.events,
        summary: scene.summary,
        selfName: scene.selfName,
        people,
        settings: scene.messageTimes,
        fallbackTime: scene.fallbackTime,
      });
      const canvas = await renderer.renderFrame(snapshot, { typing: entry.typing, members: entry.members, signal: local.signal });
      frames.push({ timeMs: entry.timeMs, canvas });
    }
    report(onProgress, { phase: 'preparing', current: plan.length, total: plan.length });
    warnings.push(...new Set(renderer.warnings));
    renderer.dispose(); renderer = null;
    checkAbort(local.signal); checkVisible();
    const preparationMs = performance.now() - preparationStart;
    const captured = await recordCanvasFrames(frames, selected, local.signal, onProgress, options);
    return {
      ...captured, width, height, durationMs, fps, preparationMs,
      frameCount: frames.length, estimatedMemoryBytes: (frames.length + 2) * width * height * 4, warnings,
    };
  } catch (error) {
    if (hidden) throw new Error('Video kaydı sırasında sayfa arka plana geçti. Bu sayfayı açık tutarak yeniden deneyin.');
    throw error;
  } finally {
    signal?.removeEventListener('abort', propagateAbort);
    document.removeEventListener('visibilitychange', visibility);
    renderer?.dispose();
    for (const frame of frames) { frame.canvas.width = 0; frame.canvas.height = 0; }
    recording = false;
  }
}

/** Record the complete scene or an explicitly selected time range. */
export async function recordSceneVideo({ timeline, startMs, endMs, quality, mimeType, signal, onProgress } = {}) {
  checkAbort(signal); checkVisible();
  const scene = timeline || createSceneTimeline();
  const details = getVideoExportPlan(scene, { startMs, endMs, quality });
  const { frames, ...options } = details;
  const warnings = sceneWarnings(scene);
  return {
    ...options,
    ...await recordPlan({ scene, plan: frames, options, mimeType, signal, onProgress, warnings }),
  };
}

/** Legacy Phase 69 preview, retained for backwards compatibility. */
export async function recordVideoExperiment({ timeline, mimeType, signal, onProgress } = {}) {
  checkAbort(signal); checkVisible();
  const scene = timeline || createSceneTimeline();
  const plan = planVideoFrames(scene);
  const { durationMs } = VIDEO_EXPERIMENT;
  const warnings = sceneWarnings(scene);
  if (scene.durationMs > durationMs) warnings.push('Deney, senaryonun yalnızca ilk 15 saniyesini kaydeder.');
  else if (scene.durationMs < durationMs) warnings.push('Senaryo erken biterse son görüntü 15 saniyeye kadar tutulur.');
  return recordPlan({ scene, plan, options: VIDEO_EXPERIMENT, mimeType, signal, onProgress, warnings });
}
