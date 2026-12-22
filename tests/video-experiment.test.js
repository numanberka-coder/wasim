// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createSceneTimeline } from '../js/features/timeline.js';
import { projectExportEvents } from '../js/features/export-snapshot.js';
import { messageReference } from '../js/features/script-identity.js';
import { VIDEO_EXPERIMENT, getVideoCapabilities, planVideoFrames, recordVideoExperiment } from '../js/features/video-experiment.js';
import { createVideoFrameRenderer } from '../js/features/export-renderer.js';

vi.mock('../js/features/export-renderer.js', () => ({ createVideoFrameRenderer: vi.fn() }));

function timeline(lines, overrides = {}) {
  return createSceneTimeline({
    scenario: { text: lines.join('\n'), ids: lines.map((_, i) => 'line-' + i), times: {} },
    speed: 500, jitter: 0, selfName: 'Me', messageTimes: { auto: true, baseTime: '08:50', increment: 2 },
    ...overrides,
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
});
