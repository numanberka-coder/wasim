// Experimental, local-only video pipeline. Prepare a small fixed set of
// rendered scene states, then feed them to a real-time MediaRecorder stream.
import { createSceneTimeline, timelineFrameAt } from './timeline.js';
import { projectExportEvents } from './export-snapshot.js';
import { createVideoFrameRenderer } from './export-renderer.js';
import { EventType } from './script-parser.js';

export const VIDEO_EXPERIMENT = Object.freeze({
  width: 360,
  height: 640,
  durationMs: 15000,
  fps: 24,
  maxFrames: 48,
  bitrate: 1_500_000,
  maxEncodedBytes: 24 * 1024 * 1024,
});

const CANDIDATES = [
  { mimeType: 'video/mp4;codecs=avc1.42001f', label: 'MP4 (H.264)', extension: 'mp4' },
  { mimeType: 'video/mp4', label: 'MP4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9', label: 'WebM (VP9)', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', label: 'WebM (VP8)', extension: 'webm' },
  { mimeType: 'video/webm', label: 'WebM', extension: 'webm' },
];

function abortError() { return new DOMException('Video deneyi iptal edildi.', 'AbortError'); }
function checkAbort(signal) { if (signal?.aborted) throw abortError(); }
function checkVisible() {
  if (document.visibilityState === 'hidden') throw new Error('Video deneyi sırasında bu sayfayı açık tutun.');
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
 * State changes occur at timeline boundaries. No expensive DOM capture is
 * required for frames between them. Ignore nonvisual effects (tick defaults,
 * waits, typing's completion if no indicator changed).
 */
export function planVideoFrames(timeline, { durationMs = VIDEO_EXPERIMENT.durationMs, maxFrames = VIDEO_EXPERIMENT.maxFrames } = {}) {
  if (!timeline?.entries?.length) throw new Error('Video deneyi için önce oynatılabilir bir senaryo yazın.');
  const timestamps = new Set([0]);
  for (const entry of timeline.entries) {
    if (entry.startMs >= durationMs) break;
    timestamps.add(entry.startMs);
    if (entry.endMs < durationMs) timestamps.add(entry.endMs);
  }
  let previous = null;
  const frames = [];
  for (const timeMs of [...timestamps].sort((a, b) => a - b)) {
    const frame = timelineFrameAt(timeline, timeMs);
    const key = JSON.stringify([
      frame.events.filter(event => VISIBLE_EVENTS.has(event.type)).length,
      frame.typing || null,
      frame.members,
    ]);
    if (key === previous) continue;
    previous = key;
    frames.push({ timeMs, ...frame });
    if (frames.length > maxFrames) {
      throw new Error('İlk 15 saniyede çok fazla görüntü değişimi var. Daha yavaş bir sahneyle yeniden deneyin.');
    }
  }
  return frames;
}

function report(callback, detail) {
  // A view may be closed while recording; never let a stale progress renderer
  // prevent release of the recording stream.
  try { callback?.(detail); } catch { /* Recording owns its cleanup. */ }
}

async function recordCanvasFrames(frames, mimeType, signal, onProgress) {
  checkAbort(signal); checkVisible();
  const { width, height, durationMs, fps, bitrate, maxEncodedBytes } = VIDEO_EXPERIMENT;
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
      let timer, deadline, start, elapsedMs = 0, settled = false, index = 0, bytes = 0, lastReport = -250;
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
        if (document.visibilityState === 'hidden') fail(new Error('Video deneyi sırasında sayfa arka plana geçti. Yeniden deneyin.'));
      }
      function tick() {
        if (settled) return;
        try {
          checkAbort(signal); checkVisible();
          if (recorder.state !== 'recording') throw new Error('Video kaydı beklenmedik biçimde durdu.');
          const elapsed = performance.now() - start;
          // Keep the last state visible until the requested duration. Use a
          // monotonic clock instead of counting timers (which can drift).
          const sceneTime = Math.min(elapsed, durationMs - 1);
          while (index + 1 < frames.length && frames[index + 1].timeMs <= sceneTime) index++;
          ctx.drawImage(frames[index].canvas, 0, 0);
          if (elapsed >= durationMs) {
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
          fail(new Error('Video deneyi güvenli dosya boyutunu aştı.')); return;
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

/**
 * Record the first 15 s of the authored scene, preserving image exports and
 * the live editor. This is a real browser experiment, not an MP4 guarantee.
 */
export async function recordVideoExperiment({ timeline, mimeType, signal, onProgress } = {}) {
  checkAbort(signal); checkVisible();
  if (recording) throw new Error('Önceki video deneyi henüz kapanıyor. Biraz sonra yeniden deneyin.');
  const capabilities = getVideoCapabilities();
  if (!capabilities.supported) throw new Error(capabilities.reason);
  const selected = mimeType || capabilities.formats[0].mimeType;
  if (!capabilities.formats.some(format => format.mimeType === selected)) throw new Error('Bu video biçimi tarayıcıda desteklenmiyor.');
  const scene = timeline || createSceneTimeline();
  const plan = planVideoFrames(scene);
  const { width, height, durationMs, fps } = VIDEO_EXPERIMENT;
  const warnings = [];
  if (scene.durationMs > durationMs) warnings.push('Deney, senaryonun yalnızca ilk 15 saniyesini kaydeder.');
  else if (scene.durationMs < durationMs) warnings.push('Senaryo erken biterse son görüntü 15 saniyeye kadar tutulur.');
  if (scene.summary?.errors || scene.summary?.warnings) warnings.push('Senaryodaki doğrulama bildirimleri nedeniyle bazı satırlar eksik olabilir.');
  recording = true;
  const frames = [];
  const preparationStart = performance.now();
  let renderer;
  try {
    renderer = await createVideoFrameRenderer({ width, height, signal });
    for (let i = 0; i < plan.length; i++) {
      checkAbort(signal); checkVisible();
      report(onProgress, { phase: 'preparing', current: i, total: plan.length });
      const entry = plan[i];
      const snapshot = projectExportEvents({
        events: entry.events,
        fullEvents: scene.events,
        summary: scene.summary,
        selfName: scene.selfName,
        settings: scene.messageTimes,
        fallbackTime: scene.fallbackTime,
      });
      const canvas = await renderer.renderFrame(snapshot, { typing: entry.typing, members: entry.members, signal });
      frames.push({ timeMs: entry.timeMs, canvas });
    }
    warnings.push(...new Set(renderer.warnings));
    renderer.dispose(); renderer = null;
    checkAbort(signal); checkVisible();
    const preparationMs = performance.now() - preparationStart;
    const captured = await recordCanvasFrames(frames, selected, signal, onProgress);
    // Estimate raw frame buffers and output canvas only. Codec/browser/image
    // caches may use additional memory; do not claim measured total RSS.
    const estimatedMemoryBytes = (frames.length + 2) * width * height * 4;
    return {
      ...captured, width, height, durationMs, fps, preparationMs,
      frameCount: frames.length, estimatedMemoryBytes, warnings,
    };
  } finally {
    renderer?.dispose();
    for (const frame of frames) { frame.canvas.width = 0; frame.canvas.height = 0; }
    recording = false;
  }
}
