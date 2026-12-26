// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createSceneTimeline } from '../js/features/timeline.js';
import { projectExportEvents } from '../js/features/export-snapshot.js';
import { messageReference } from '../js/features/script-identity.js';
import { VIDEO_EXPERIMENT, VIDEO_EXPORT_LIMITS, VIDEO_QUALITIES, getVideoCapabilities, planVideoFrames, recordVideoExperiment, getVideoExportPlan, recordSceneVideo } from '../js/features/video-experiment.js';
import { createVideoFrameRenderer } from '../js/features/export-renderer.js';

vi.mock('../js/features/export-renderer.js', () => ({ createVideoFrameRenderer: vi.fn() }));

function timeline(lines, overrides = {}) {
  return createSceneTimeline({
    scenario: { text: lines.join('\n'), ids: lines.map((_, i) => 'line-' + i), times: {} },
    speed: 500, jitter: 0, selfName: 'Me', messageTimes: { auto: true, baseTime: '08:50', increment: 2 },
    ...overrides,
  });
}
// Fixed timings with the last message delivered exactly on the endpoint.
// Delaying only the last event compensates for the first event's zero gap.
function exactScene(durationMs, count) {
  const interval = durationMs / count;
  const ids = Array.from({ length: count }, (_, i) => 'exact-' + i);
  const lines = ids.map((_, i) => (i % 2 ? 'Ali' : 'Me') + ': ' + (i + 1));
  return timeline(lines, {
    scenario: {
      ids, text: lines.join('\n'), times: {},
      timings: Object.fromEntries(ids.map((id, i) => [id, {
        durationMs: 500, gapBeforeMs: i === 0 ? 0 : interval - 500 + (i === count - 1 ? interval - 500 : 0),
      }])),
    },
  });
}

describe('video timeline projection', () => {
  it('plans at most one frame per scene boundary with typing and fitted 15s range', () => {
    const scene = timeline(['Me: İlk', '@sent', '@typing Ali 500', 'Ali: Merhaba', '@reaction Ali 👍 İlk', '@read', 'Me: Son']);
    const frames = planVideoFrames(scene);
    expect(frames[0].timeMs).toBe(0);
    expect(frames.map(frame => frame.timeMs)).toEqual([...new Set(frames.map(frame => frame.timeMs))]);
    expect(frames.some(frame => frame.typing === 'Ali')).toBe(true);
    expect(frames.at(-1).events.at(-1).text).toBe('Son');
    expect(frames.every(frame => frame.timeMs < VIDEO_EXPERIMENT.durationMs)).toBe(true);
    expect(() => planVideoFrames(scene, { maxFrames: 2 })).toThrow('çok fazla');
    expect(() => planVideoFrames(timeline([]))).toThrow('senaryo');
  });
  it('cuts long scenes at 15s rather than compressing their timing', () => {
    const scene = timeline(Array.from({ length: 30 }, (_, i) => 'Me: Mesaj ' + i), { speed: 1000 });
    const frames = planVideoFrames(scene);
    expect(scene.durationMs).toBeGreaterThan(15000);
    expect(frames.at(-1).events.at(-1).text).not.toBe('Mesaj 29');
    expect(frames.every(frame => frame.timeMs < 15000)).toBe(true);
  });
  it('uses all scene members and target ids while projecting completed prefix only', () => {
    const scene = timeline(['Ali: İlk', '@reaction Me 👍 ' + messageReference('line-3'), '@sent', 'Me: Son']);
    const prefix = projectExportEvents({
      events: scene.events.slice(0, 2), fullEvents: scene.events,
      selfName: scene.selfName, settings: scene.messageTimes, fallbackTime: scene.fallbackTime,
    });
    expect(prefix.messages.map(message => message.text)).toEqual(['İlk']);
    expect(prefix.rows.filter(row => row.kind === 'system')).toEqual([]);
    const full = projectExportEvents({ events: scene.events, fullEvents: scene.events, selfName: scene.selfName, settings: scene.messageTimes });
    expect(full.messages[1]).toMatchObject({ text: 'Son', tickStatus: 'sent', time: '08:52', reactions: [{ who: 'Me', emoji: '👍' }] });
    expect(prefix.messages[0].reactions).toEqual([]);
  });
});

describe('complete video export plan', () => {
  it.each([[15000, 5], [60000, 30]])('plans the full %i ms scene and preserves the final event at its actual time', (durationMs, count) => {
    const scene = exactScene(durationMs, count);
    expect(scene.durationMs).toBe(durationMs);
    const plan = getVideoExportPlan(scene);
    expect(plan).toMatchObject({
      width: 360, height: 640, startMs: 0, endMs: durationMs,
      sceneDurationMs: durationMs, durationMs: durationMs + 250, fps: 24,
      quality: 'standard',
    });
    expect(plan.frames[0].timeMs).toBe(0);
    const final = plan.frames.at(-1);
    expect(final.timeMs).toBe(durationMs);
    expect(final.events.at(-1).text).toBe(String(count));
    expect(plan.frames.find(frame => frame.events[0]?.text === '1').timeMs).toBe(500);
    expect(plan.frameCount).toBe(plan.frames.length);
    expect(plan.estimatedMemoryBytes).toBe((plan.frameCount + 2) * 360 * 640 * 4);
    expect(plan.estimatedMemoryBytes).toBeLessThanOrEqual(VIDEO_EXPORT_LIMITS.maxRawBytes);
  });
  it('uses the exact mid-scene projection as the first frame and does not include effects beyond the selected endpoint', () => {
    const scene = exactScene(60000, 30);
    const startMs = scene.entries[5].startMs + 100;
    const endMs = scene.entries[10].endMs;
    const plan = getVideoExportPlan(scene, { startMs, endMs, quality: 'high' });
    expect(plan).toMatchObject({ startMs, endMs, width: 540, height: 960, durationMs: endMs - startMs + 250 });
    expect(plan.frames[0]).toMatchObject({ timeMs: 0, positionMs: startMs, typing: 'Ali', completedCount: 5 });
    expect(plan.frames[0].events.map(e => e.text)).toEqual(['1','2','3','4','5']);
    expect(plan.frames.at(-1)).toMatchObject({ timeMs: endMs - startMs, positionMs: endMs, completedCount: 11 });
    expect(plan.frames.at(-1).events.at(-1).text).toBe('11');
    expect(plan.frames.every(frame => frame.positionMs <= endMs)).toBe(true);
  });
  it('projects an unchanged endpoint without extra frame allocation and includes zero-duration visible scenes', () => {
    const scene = timeline(['Me: İlk', '@wait 4500']);
    const endMs = scene.durationMs;
    const plan = getVideoExportPlan(scene);
    expect(plan.frames.at(-1).timeMs).toBe(scene.entries[0].endMs);
    expect(plan.durationMs).toBe(endMs + 250);
    const instant = timeline(['@sent']);
    expect(instant.durationMs).toBe(0);
    expect(getVideoExportPlan(instant)).toMatchObject({ startMs: 0, endMs: 0, durationMs: 250, frameCount: 1 });
  });
  it('rejects malformed ranges and unsupported resolution options', () => {
    const scene = exactScene(15000, 5);
    for (const options of [
      { startMs: -1 }, { endMs: 15001 }, { startMs: 15000, endMs: 1000 },
      { startMs: 3.2 }, { startMs: NaN }, { startMs: 0, endMs: 0 }, { quality: 'ultra' },
    ]) expect(() => getVideoExportPlan(scene, options)).toThrow();
    expect(() => getVideoExportPlan(timeline([]))).toThrow('senaryo');
    expect(VIDEO_QUALITIES.map(({ width, height }) => [width, height])).toEqual([[360,640],[540,960]]);
  });
  it('rejects excessive duration and frame memory, with range and resolution alternatives instead of truncation', () => {
    const long = timeline(['Me: İlk', '@wait 180000', 'Me: Son']);
    expect(() => getVideoExportPlan(long)).toThrow('180 saniyelik');
    const selected = getVideoExportPlan(long, { startMs: 100000, endMs: 150000 });
    expect(selected.frames[0].events[0].text).toBe('İlk');
    expect(selected.durationMs).toBe(50250);
    const dense = exactScene(60000, 40);
    expect(() => getVideoExportPlan(dense, { quality: 'high' })).toThrow('daha düşük çözünürlük');
    const standard = getVideoExportPlan(dense);
    expect(standard.frames.at(-1).events.length).toBe(40);
    expect(standard.estimatedMemoryBytes).toBeLessThanOrEqual(VIDEO_EXPORT_LIMITS.maxRawBytes);
    const veryDense = timeline(Array.from({ length: 150 }, (_, i) => 'Me: ' + i));
    expect(() => getVideoExportPlan(veryDense)).toThrow('çok fazla görüntü değişimi');
  });
});

describe('browser experiment recording contract', () => {
  let renderFrame, dispose, track, drawImage, stopped, descriptor, created;
  beforeEach(() => {
    vi.useFakeTimers();
    created = [];
    stopped = false;
    track = { stop: vi.fn() };
    drawImage = vi.fn();
    descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'captureStream');
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { configurable: true, value: () => ({ getTracks: () => [track] }) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage });
    vi.stubGlobal('MediaRecorder', class {
      static isTypeSupported(mime) { return mime === 'video/webm;codecs=vp8'; }
      constructor(stream, options) { this.mimeType = options.mimeType; this.state = 'inactive'; }
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive'; stopped = true;
        this.ondataavailable?.({ data: new Blob(['video']) });
        this.onstop?.();
      }
    });
    renderFrame = vi.fn(async () => {
      const frame = { width: 360, height: 640 };
      created.push(frame); return frame;
    });
    dispose = vi.fn();
    vi.mocked(createVideoFrameRenderer).mockReset().mockResolvedValue({ warnings: [], renderFrame, dispose });
  });
  afterEach(() => {
    if (descriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', descriptor);
    else delete HTMLCanvasElement.prototype.captureStream;
    vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers();
  });
  it('probes advertised codec support only, then captures 15 s and releases canvases/tracks', async () => {
    const capabilities = getVideoCapabilities();
    expect(capabilities.formats).toEqual([{ mimeType: 'video/webm;codecs=vp8', label: 'WebM (VP8)', extension: 'webm' }]);
    expect(capabilities.supported).toBe(true);
    const progress = vi.fn();
    const result = recordVideoExperiment({ timeline: timeline(['Me: İlk', 'Ali: Son']), onProgress: progress });
    await vi.advanceTimersByTimeAsync(15100);
    const video = await result;
    expect(video).toMatchObject({ mimeType: 'video/webm;codecs=vp8', width: 360, height: 640, durationMs: 15000, elapsedMs: 15000 });
    expect(video.blob.size).toBe(5);
    expect(video.warnings).toHaveLength(1);
    expect(video.estimatedMemoryBytes).toBe((video.frameCount + 2) * 360 * 640 * 4);
    expect(renderFrame).toHaveBeenCalledTimes(video.frameCount);
    expect(renderFrame.mock.calls.at(-1)[0].messages.map(message => message.text)).toEqual(['İlk', 'Son']);
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'recording', current: 15000 }));
    expect(stopped).toBe(true);
    expect(drawImage.mock.calls.length).toBeGreaterThan(300);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(created.every(frame => frame.width === 0 && frame.height === 0)).toBe(true);
  });
  it('rejects unsupported formats and pre-aborted sessions without starting the engine', async () => {
    await expect(recordVideoExperiment({ timeline: timeline(['Me: İlk']), mimeType: 'video/mp4' })).rejects.toThrow('desteklenmiyor');
    const controller = new AbortController(); controller.abort();
    await expect(recordVideoExperiment({ timeline: timeline(['Me: İlk']), signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(createVideoFrameRenderer).not.toHaveBeenCalled();
    delete HTMLCanvasElement.prototype.captureStream;
    expect(getVideoCapabilities().supported).toBe(false);
  });
  it('cancels during recording, refuses overlap and cleans up', async () => {
    const controller = new AbortController();
    const scene = timeline(['Me: İlk', 'Ali: Son']);
    const result = recordVideoExperiment({ timeline: scene, signal: controller.signal });
    const checked = result.catch(error => error);
    await vi.advanceTimersByTimeAsync(100);
    await expect(recordVideoExperiment({ timeline: scene })).rejects.toThrow('Önceki video');
    controller.abort();
    expect(await checked).toMatchObject({ name: 'AbortError' });
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(created.every(frame => frame.width === 0 && frame.height === 0)).toBe(true);
  });
  it.each([[15000, 5], [60000, 30]])('records the full %i ms scene with a terminal hold and complete message projection', async (durationMs, count) => {
    const scene = exactScene(durationMs, count);
    const progress = vi.fn();
    const result = recordSceneVideo({ timeline: scene, onProgress: progress });
    await vi.advanceTimersByTimeAsync(durationMs + 300);
    const video = await result;
    expect(video).toMatchObject({ startMs: 0, endMs: durationMs, durationMs: durationMs + 250, elapsedMs: durationMs + 250, quality: 'standard' });
    expect(video.blob.size).toBe(5);
    expect(renderFrame.mock.calls[0][0].messages).toEqual([]);
    expect(renderFrame.mock.calls.at(-1)[0].messages.map(message => message.text)).toEqual(Array.from({ length: count }, (_, i) => String(i + 1)));
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'recording', current: durationMs + 250, total: durationMs + 250 }));
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(created.every(frame => frame.width === 0 && frame.height === 0)).toBe(true);
  });
  it('records the selected range at the selected resolution without advancing the source timeline', async () => {
    const scene = exactScene(60000, 30);
    const startMs = scene.entries[5].startMs + 100;
    const endMs = scene.entries[7].endMs;
    const result = recordSceneVideo({ timeline: scene, startMs, endMs, quality: 'high' });
    await vi.advanceTimersByTimeAsync(endMs - startMs + 300);
    const video = await result;
    expect(video).toMatchObject({ width: 540, height: 960, startMs, endMs, durationMs: endMs - startMs + 250 });
    expect(createVideoFrameRenderer).toHaveBeenCalledWith(expect.objectContaining({ width: 540, height: 960 }));
    expect(renderFrame.mock.calls[0][0].messages.map(message => message.text)).toEqual(['1','2','3','4','5']);
    expect(renderFrame.mock.calls[0][1].typing).toBe('Ali');
    expect(renderFrame.mock.calls.at(-1)[0].messages.at(-1).text).toBe('8');
    expect(scene.durationMs).toBe(60000);
  });
  it('cancels during preparation, including when the page becomes hidden, and allows retry', async () => {
    const scene = exactScene(15000, 5);
    let visibility = 'visible';
    const descriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    const waitForAbort = (_, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('İptal', 'AbortError')), { once: true });
    });
    try {
      renderFrame.mockImplementationOnce(waitForAbort);
      const controller = new AbortController();
      const aborted = recordSceneVideo({ timeline: scene, signal: controller.signal }).catch(error => error);
      await vi.advanceTimersByTimeAsync(1);
      controller.abort();
      expect(await aborted).toMatchObject({ name: 'AbortError' });

      renderFrame.mockImplementationOnce(waitForAbort);
      const interrupted = recordSceneVideo({ timeline: scene }).catch(error => error);
      await vi.advanceTimersByTimeAsync(1);
      visibility = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(await interrupted).toMatchObject({ message: expect.stringContaining('arka plana') });
      expect(track.stop).not.toHaveBeenCalled();
      expect(dispose).toHaveBeenCalledTimes(2);

      visibility = 'visible';
      const retry = recordSceneVideo({ timeline: scene, startMs: 0, endMs: 1000 });
      await vi.advanceTimersByTimeAsync(1300);
      expect(await retry).toMatchObject({ durationMs: 1250 });
      expect(track.stop).toHaveBeenCalledTimes(1);
    } finally {
      if (descriptor) Object.defineProperty(document, 'visibilityState', descriptor);
      else delete document.visibilityState;
    }
  });
  it('releases allocated frame buffers and stream if the declared encoder cannot start, and allows retry', async () => {
    const scene = exactScene(15000, 5);
    const Recorder = MediaRecorder;
    vi.stubGlobal('MediaRecorder', class extends Recorder { constructor() { throw new Error('encoder failed'); } });
    await expect(recordSceneVideo({ timeline: scene })).rejects.toThrow('başlatılamadı');
    expect(created.length).toBeGreaterThan(1);
    expect(created.every(frame => frame.width === 0 && frame.height === 0)).toBe(true);
    expect(track.stop).toHaveBeenCalledTimes(1);
    vi.stubGlobal('MediaRecorder', Recorder);
    const retry = recordSceneVideo({ timeline: scene, startMs: 0, endMs: 500 });
    await vi.advanceTimersByTimeAsync(800);
    expect((await retry).durationMs).toBe(750);
    expect(track.stop).toHaveBeenCalledTimes(2);
  });

  it('does not publish a recording if timer throttling skips the terminal hold', async () => {
    const scene = exactScene(15000, 5);
    const realNow = performance.now.bind(performance);
    const now = vi.spyOn(performance, 'now').mockImplementation(() => {
      const value = realNow();
      return value > 14950 ? 15250 : value;
    });
    try {
      const result = recordSceneVideo({ timeline: scene }).catch(error => error);
      await vi.advanceTimersByTimeAsync(15300);
      expect(await result).toMatchObject({ message: expect.stringContaining('son görüntüyü') });
      expect(track.stop).toHaveBeenCalledTimes(1);
      expect(created.every(frame => frame.width === 0 && frame.height === 0)).toBe(true);
    } finally { now.mockRestore(); }
  });

});

describe('phase 75 video typing interruption', () => {
  it('renders the same generated typing pause and exact resume boundaries, including a range starting inside the pause', () => {
    const scene = timeline(['Ali: Mesaj'], {
      scenario: {
        ids: ['a'], text: 'Ali: Mesaj',
        timings: { a: { generated: { gapBeforeMs: 300, durationMs: 1200, pauseStartMs: 400, pauseDurationMs: 300 } } },
      },
    });
    const frames = planVideoFrames(scene);
    const describeFrames = data => data.map(frame => [frame.positionMs, frame.timeMs, frame.typing, frame.completedCount]);
    expect(describeFrames(frames)).toEqual([
      [0, 0, null, 0], [300, 300, 'Ali', 0], [700, 700, null, 0],
      [1000, 1000, 'Ali', 0], [1500, 1500, null, 1],
    ]);
    const ranged = getVideoExportPlan(scene, { startMs: 800, endMs: 1500 });
    expect(describeFrames(ranged.frames)).toEqual([
      [800, 0, null, 0], [1000, 200, 'Ali', 0], [1500, 700, null, 1],
    ]);
    expect(describeFrames(getVideoExportPlan(scene, { startMs: 300, endMs: 700 }).frames))
      .toEqual([[300, 0, 'Ali', 0], [700, 400, null, 0]]);
  });
});
