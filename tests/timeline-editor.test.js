/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { state } from '../js/state.js';
import { openTimelineEditor } from '../js/ui/timeline-editor.js';
import { clearHistory, getHistoryStatus } from '../js/features/history.js';
import { getPlaybackTimeline, getPlaybackPosition, pause } from '../js/features/player.js';
import { surfaceManager } from '../js/ui/surface-manager.js';

const $ = id => document.getElementById(id);
const chip = id => document.querySelector('[data-timeline-event-id="' + id + '"]');
const change = (input, value) => {
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
let modal;
function open(onPreview) {
  return (modal = openTimelineEditor({ onPreview }));
}
function duration(value) {
  chip('b').click();
  change($('timelineEventDuration'), value);
  $('timelineApplyBtn').click();
}
describe('Faz 70 visual timeline editor', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main><button id="trigger">Aç</button><div id="chatBody"></div></main>';
    $('trigger').focus();
    state.reset();
    state.set('player.speed', 500, true);
    state.set('player.jitter', 0, true);
    state.setScenario('Me: Merhaba\n@wait 1000\nNietzsche: Cevap', ['a', 'b', 'c']);
    clearHistory();
    vi.useFakeTimers();
  });
  afterEach(() => {
    modal?.close('test');
    modal = null;
    pause();
    vi.advanceTimersByTime(200);
    vi.clearAllTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('edits the selected wait only, displays the full ripple, and restores it in one undo/redo', () => {
    open();
    const before = Number(chip('c').dataset.startMs);
    expect(modal.card.classList.contains('timeline-editor-modal')).toBe(true);
    duration(3);
    expect(chip('b').dataset.durationMs).toBe('3000');
    expect(Number(chip('c').dataset.startMs)).toBe(before + 2000);
    expect(state.getScenario().text).toContain('@wait 3000');
    expect(state.getScenario().timings.b?.gapBeforeMs).toBeUndefined();
    $('timelineUndoBtn').click();
    expect(chip('b').dataset.durationMs).toBe('1000');
    expect(Number(chip('c').dataset.startMs)).toBe(before);
    expect(getHistoryStatus().canUndo).toBe(false);
    $('timelineRedoBtn').click();
    expect(Number(chip('c').dataset.startMs)).toBe(before + 2000);
  });

  it('prevents overlap and leaves the scenario and undo stack intact', () => {
    open();
    chip('c').click();
    const before = state.getScenario();
    change($('timelineEventStart'), 0);
    $('timelineApplyBtn').click();
    expect($('timelineStatus').classList.contains('is-error')).toBe(true);
    expect(state.getScenario()).toEqual(before);
    expect(getHistoryStatus().canUndo).toBe(false);
  });

  it('commits only once at the end of a duration drag; cancellation commits nothing', () => {
    open();
    const handle = () => chip('b').parentElement.querySelector('[data-timeline-drag="duration"]');
    const pointer = (node, type, x) => {
      // jsdom lacks pointer capture/layout in some releases; the component
      // computes deltas from pointer coordinates and its actual time scale.
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 });
      Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
      node.dispatchEvent(event);
    };
    let grip = handle();
    pointer(grip, 'pointerdown', 100);
    pointer(grip, 'pointermove', 200);
    expect(state.getScenario().text).toContain('@wait 1000');
    pointer(grip, 'pointercancel', 200);
    expect(getHistoryStatus().canUndo).toBe(false);
    grip = handle();
    pointer(grip, 'pointerdown', 100);
    pointer(grip, 'pointermove', 180);
    pointer(grip, 'pointermove', 300);
    expect(state.getScenario().text).toContain('@wait 1000');
    pointer(grip, 'pointerup', 300);
    expect(state.getScenario().text).toContain('@wait 3000');
    $('timelineUndoBtn').click();
    expect(state.getScenario().text).toContain('@wait 1000');
    expect(getHistoryStatus().canUndo).toBe(false);
  });

  it('preserves a typed seek draft across player notifications even after blur', () => {
    open();
    change($('timelinePlayhead'), 0.5);
    $('timelinePlayFromBtn').focus();
    state.notify('player.playback');
    expect($('timelinePlayhead').value).toBe('0.5');
    $('timelineSeekBtn').click();
    expect(getPlaybackPosition()).toBe(500);
    expect($('timelinePosition').textContent).toContain('0,5 sn');
  });

  it('passes the exact selected timeline range to video output after closing the editor', () => {
    const output = vi.fn(() => expect(surfaceManager.size()).toBe(0));
    modal = openTimelineEditor({ onExportRange: output });
    chip('b').click();
    $('timelineUseSelectionBtn').click();
    const wait = getPlaybackTimeline().entries[1];
    expect($('timelineExportRangeBtn').hidden).toBe(false);
    change($('timelineRangeEnd'), 0);
    expect($('timelineExportRangeBtn').disabled).toBe(true);
    $('timelineUseSelectionBtn').click();
    $('timelineExportRangeBtn').click();
    expect(output).toHaveBeenCalledWith({ startMs: wait.startMs, endMs: wait.endMs });
  });

  it('highlights the selected range, disables invalid ranges and closes before loop preview', () => {
    const preview = vi.fn(() => expect(surfaceManager.size()).toBe(0));
    open(preview);
    chip('b').click();
    $('timelineUseSelectionBtn').click();
    expect(Number($('timelineRangeEnd').value) - Number($('timelineRangeStart').value)).toBeCloseTo(1);
    expect(document.querySelector('.timeline-range-shade').hidden).toBe(false);
    change($('timelineRangeEnd'), 0);
    expect($('timelineLoopBtn').disabled).toBe(true);
    $('timelineUseSelectionBtn').click();
    $('timelineLoopBtn').click();
    expect(preview).toHaveBeenCalledOnce();
    expect(state.get('player.paused')).toBe(false);
    const wait = getPlaybackTimeline().entries[1];
    vi.advanceTimersByTime(1150);
    expect(getPlaybackPosition()).toBeGreaterThanOrEqual(wait.startMs);
    expect(getPlaybackPosition()).toBeLessThan(wait.endMs);
  });
});
