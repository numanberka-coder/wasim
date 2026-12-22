// A separate editing surface: only committed timing changes alter the scenario.
import { createElement as el } from '../utils.js';
import { state } from '../state.js';
import { getPlaybackTimeline, getPlaybackPosition, seekPlayback, playPlaybackRange } from '../features/player.js';
import { updateTimelineEvent } from '../features/timeline-edit.js';
import { getHistoryStatus, undoLast, redoLast } from '../features/history.js';
import { EventType } from '../features/script-parser.js';
import { openModal } from './modal.js';

const sec = ms => String(Math.round(ms) / 1000);
const timeLabel = ms => (ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 3 }) + ' sn';
const clamp = (ms, min, max) => Math.min(max, Math.max(min, ms));
const readMs = input => Math.round(input.valueAsNumber * 1000);
const btn = (id, label, secondary = true, attrs = {}) =>
  el('button', { id, type: 'button', className: secondary ? 'secondary' : '', ...attrs }, [label]);
const option = (value, label) => el('option', { value }, [label]);
const number = id => el('input', { type: 'number', id, min: '0', step: 'any', inputmode: 'decimal' });
const field = (label, input) => el('div', { className: 'timeline-field' }, [
  el('label', { for: input.id }, [label]), input,
]);

function describeEvent(event) {
  const who = event.who || '';
  switch (event.type) {
    case EventType.MESSAGE: return [who || 'Mesaj', event.text || event.kind || 'Mesaj'];
    case EventType.WAIT: return ['Bekleme', 'Sessizlik'];
    case EventType.TYPING: return ['Yazıyor', who];
    case EventType.REACTION: return ['Tepki', [who, event.emoji].filter(Boolean).join(' ')];
    case EventType.ADD: return ['Katılma', who];
    case EventType.LEAVE: return ['Ayrılma', who];
    case EventType.SYSTEM: return ['Sistem', event.text || 'Sistem mesajı'];
    case EventType.TICK_STATUS: return ['Tik durumu', event.status || ''];
    default: return ['Olay', who];
  }
}

function caption(entry) {
  return describeEvent(entry.event).filter(Boolean).join(' · ');
}

// Adaptive ruler: long scenes use minute/hour-sized marks, not thousands of DOM nodes.
function tickInterval(durationMs, pxPerMs) {
  const min = Math.max(500, 78 / pxPerMs, durationMs / 420);
  const power = 10 ** Math.floor(Math.log10(min));
  return ([1, 2, 5, 10].find(n => n * power >= min) || 10) * power;
}

let active = null;
const EDGE = 20, TICK_ROW = 36, LANE = 54, MIN_EVENT_WIDTH = 108;

/**
 * Open the original visual timeline editor. Preview actions close the modal
 * before returning to the phone; editing and scrubbing remain in the modal.
 */
export function openTimelineEditor({ onPreview = () => {}, onExportRange = null } = {}) {
  if (active) return active;
  const target = state.get('conversations.activeId');
  let timeline = getPlaybackTimeline(), selectedId = timeline.entries[0]?.event.scriptLineId || '';
  let scale = .1, closed = false, animation = 0, drag = null, committing = false;
  let modal, unsubscribe = () => {}, seekDraft = false;
  const status = el('p', { id: 'timelineStatus', className: 'timeline-status', role: 'status', 'aria-live': 'polite' });
  const sceneTotal = el('strong', { id: 'timelineTotal', className: 'timeline-total' });
  const zoom = el('select', { id: 'timelineZoom', 'aria-label': 'Yakınlaştırma' }, [
    option('0.5', '0,5×'), option('1', '1×'), option('2', '2×'), option('4', '4×'),
  ]);
  zoom.value = '1';
  const undo = btn('timelineUndoBtn', 'Geri al');
  const redo = btn('timelineRedoBtn', 'Yinele');
  const toolbar = el('div', { className: 'timeline-toolbar' }, [
    sceneTotal,
    el('div', { className: 'timeline-toolbar-tools' }, [field('Yakınlaştırma', zoom), undo, redo]),
  ]);
  const rail = el('div', { className: 'timeline-rail' });
  const scroll = el('div', {
    className: 'timeline-scroll', tabindex: '0', 'aria-label': 'Zaman çizelgesi. Yatay kaydırılabilir alan.',
  }, [rail]);
  const playheadLine = el('div', { className: 'timeline-playhead-line', 'aria-hidden': 'true' });
  const rangeShade = el('div', { className: 'timeline-range-shade', 'aria-hidden': 'true' });
  const positionText = el('span', { id: 'timelinePosition', className: 'timeline-position' });
  const playhead = number('timelinePlayhead');
  playhead.value = sec(getPlaybackPosition());
  const seek = btn('timelineSeekBtn', 'Git');
  const from = btn('timelinePlayFromBtn', 'Buradan oynat', false);
  const seekForm = el('form', { className: 'timeline-seek-row', novalidate: '' }, [
    field('İmleç (sn)', playhead), seek, from,
  ]);
  seek.type = 'submit';

  const eventList = el('select', { id: 'timelineEventSelect' });
  const eventStart = number('timelineEventStart');
  const eventDuration = number('timelineEventDuration');
  const eventInfo = el('p', { id: 'timelineEventInfo', className: 'timeline-metadata' });
  const previous = btn('timelinePreviousBtn', 'Önceki');
  const next = btn('timelineNextBtn', 'Sonraki');
  const apply = btn('timelineApplyBtn', 'Uygula', false);
  apply.type = 'submit';
  const eventForm = el('form', { className: 'timeline-event-form timeline-panel', novalidate: '', 'aria-label': 'Olay zamanı' }, [
    el('div', { className: 'timeline-panel-heading' }, [
      el('h4', {}, ['Olay düzenle']),
      el('div', { className: 'timeline-event-nav' }, [previous, next]),
    ]),
    field('Olay', eventList),
    el('div', { className: 'timeline-values' }, [field('Başlangıç (sn)', eventStart), field('Süre (sn)', eventDuration)]),
    eventInfo,
    apply,
  ]);

  const rangeStart = number('timelineRangeStart'), rangeEnd = number('timelineRangeEnd');
  rangeStart.value = '0'; rangeEnd.value = sec(timeline.durationMs);
  const useSelection = btn('timelineUseSelectionBtn', 'Seçili olayı kullan');
  const loop = btn('timelineLoopBtn', 'Seçimi döngüye al', false);
  const exportRange = btn('timelineExportRangeBtn', 'Aralığı video olarak çıkar');
  exportRange.hidden = typeof onExportRange !== 'function';
  const rangeInfo = el('p', { className: 'timeline-metadata', id: 'timelineRangeInfo' });
  const rangePanel = el('section', { className: 'timeline-panel timeline-range-panel', 'aria-labelledby': 'timelineRangeTitle' }, [
    el('h4', { id: 'timelineRangeTitle' }, ['Oynatma aralığı']),
    el('div', { className: 'timeline-values' }, [field('Başlangıç (sn)', rangeStart), field('Bitiş (sn)', rangeEnd)]),
    rangeInfo, useSelection, loop, exportRange,
    el('p', { className: 'timeline-metadata' }, ['Döngüyü durdurmak için önizlemede Duraklat’a dokunun.']),
  ]);
  const body = el('div', { className: 'timeline-editor' }, [
    toolbar,
    el('div', { className: 'timeline-chart' }, [
      el('p', { className: 'timeline-chart-hint' }, ['Olayı sürükleyin; sağ uç süreyi değiştirir.']), scroll, positionText,
    ]),
    seekForm,
    el('div', { className: 'timeline-panels' }, [eventForm, rangePanel]),
  ]);

  function announce(message, error = false) {
    status.textContent = message;
    status.classList.toggle('is-error', error);
  }
  function restoreHistoryButtons() {
    const h = getHistoryStatus();
    undo.disabled = !h.canUndo; redo.disabled = !h.canRedo;
  }
  function currentEntry() {
    return timeline.entries.find(entry => entry.event.scriptLineId === selectedId);
  }
  function validRange() {
    const a = readMs(rangeStart), b = readMs(rangeEnd);
    return Number.isFinite(a) && Number.isFinite(b) && a >= 0 && a < b && b <= timeline.durationMs;
  }
  function refreshRange() {
    const valid = validRange();
    loop.disabled = exportRange.disabled = !valid;
    rangeShade.hidden = !valid;
    rangeInfo.textContent = valid ? 'Aralık: ' + timeLabel(readMs(rangeEnd) - readMs(rangeStart))
      : 'Başlangıç, bitişten önce ve ikisi de sahne içinde olmalıdır.';
    if (valid) {
      rangeShade.style.left = EDGE + readMs(rangeStart) * scale + 'px';
      rangeShade.style.width = (readMs(rangeEnd) - readMs(rangeStart)) * scale + 'px';
    }
  }
  function refreshPosition(forceInput = false) {
    const position = clamp(getPlaybackPosition(), 0, timeline.durationMs);
    playheadLine.style.left = EDGE + position * scale + 'px';
    positionText.textContent = 'İmleç ' + timeLabel(position);
    if (forceInput) seekDraft = false;
    if (!seekDraft) playhead.value = sec(position);
    seek.disabled = !timeline.entries.length;
    from.disabled = !timeline.entries.length || !Number.isFinite(readMs(playhead))
      || readMs(playhead) < 0 || readMs(playhead) >= timeline.durationMs;
  }
  function onFrame() {
    if (closed) return;
    // Keep the line live without overwriting a typed, uncommitted seek draft.
    if (!state.get('player.paused')) refreshPosition();
    animation = requestAnimationFrame(onFrame);
  }

  // All editing controls share the same selected event; no rail reconstruction
  // is necessary just to select a chip, so pointer capture and focus survive.
  function refreshSelection() {
    const entry = currentEntry();
    const index = entry?.index ?? -1;
    eventList.value = selectedId;
    previous.disabled = index <= 0;
    next.disabled = index < 0 || index === timeline.entries.length - 1;
    eventList.disabled = !timeline.entries.length;
    eventStart.disabled = apply.disabled = !entry;
    eventDuration.disabled = !entry?.canEditDuration;
    useSelection.disabled = !entry?.durationMs;
    eventStart.value = entry ? sec(entry.startMs) : '';
    eventDuration.value = entry ? sec(entry.durationMs) : '';
    eventStart.min = sec(entry?.minStartMs ?? 0);
    eventStart.max = sec(entry?.maxStartMs ?? timeline.durationMs);
    eventDuration.min = sec(entry?.minDurationMs ?? 0);
    eventDuration.max = sec(entry?.maxDurationMs ?? entry?.durationMs ?? 0);
    if (entry) {
      const startKind = entry.manualStart ? 'Önceki boşluk sabit' : 'Önceki boşluk otomatik';
      const durKind = !entry.canEditDuration ? 'Anlık olay' : entry.manualDuration ? 'Sabit süre' : 'Otomatik süre';
      eventInfo.textContent = startKind + ' · ' + durKind
        + '. Sonraki olaylar değişim kadar kayar; sıra korunur.';
    } else {
      eventInfo.textContent = 'Önce bir senaryo hazırlayın.';
    }
    for (const chip of rail.querySelectorAll('[data-timeline-event-id]')) {
      chip.setAttribute('aria-pressed', String(chip.dataset.timelineEventId === selectedId));
      chip.closest('.timeline-event').classList.toggle('is-selected', chip.dataset.timelineEventId === selectedId);
    }
  }
  function selectEvent(id, scrollIntoView = false) {
    selectedId = id;
    refreshSelection();
    if (scrollIntoView) {
      const entry = currentEntry();
      const box = [...rail.querySelectorAll('[data-timeline-event-id]')].find(chip => chip.dataset.timelineEventId === id)?.parentElement;
      if (entry && box) {
        const left = EDGE + entry.startMs * scale;
        if (left < scroll.scrollLeft || left + Math.min(MIN_EVENT_WIDTH, scroll.clientWidth) > scroll.scrollLeft + scroll.clientWidth)
          scroll.scrollLeft = Math.max(0, left - EDGE);
        const top = parseFloat(box.style.top);
        if (top < scroll.scrollTop + TICK_ROW || top + LANE > scroll.scrollTop + scroll.clientHeight)
          scroll.scrollTop = Math.max(0, top - TICK_ROW);
      }
    }
  }

  function commit(entry, changes) {
    if (!entry || !Object.keys(changes).length) {
      announce('Değişiklik yok.');
      return;
    }
    committing = true;
    let result;
    try {
      result = updateTimelineEvent({ id: entry.event.scriptLineId, ...changes });
    } finally {
      committing = false;
    }
    if (!result.ok) {
      announce(result.error || 'Zaman değiştirilemedi.', true);
      refreshSelection();
      return;
    }
    refresh();
    announce(result.changed === false ? 'Değişiklik yok.' : 'Zaman güncellendi.');
  }

  function bindDrag(handle, box, entry, mode) {
    handle.dataset.timelineDrag = mode;
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag || !event.isPrimary) return;
      const before = mode === 'start' ? entry.startMs : entry.durationMs;
      const min = mode === 'start' ? entry.minStartMs ?? 0 : entry.minDurationMs ?? 0;
      const max = mode === 'start' ? entry.maxStartMs ?? timeline.durationMs : entry.maxDurationMs ?? 3600000;
      selectEvent(entry.event.scriptLineId);
      drag = { pointerId: event.pointerId, x: event.clientX, startScroll: scroll.scrollLeft, before, min, max, value: before, moved: false };
      handle.setPointerCapture?.(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const deltaPx = event.clientX - drag.x + scroll.scrollLeft - drag.startScroll;
      if (Math.abs(deltaPx) < 3 && !drag.moved) return;
      drag.moved = true;
      // Millisecond precision, including at low zoom. Numeric input is the
      // alternative for exact changes that can't be targeted with a pointer.
      drag.value = clamp(Math.round(drag.before + deltaPx / scale), drag.min, drag.max);
      if (mode === 'start') {
        box.style.transform = 'translateX(' + ((drag.value - drag.before) * scale) + 'px)';
        eventStart.value = sec(drag.value);
      } else {
        box.style.setProperty('--timeline-length', drag.value * scale + 'px');
        box.style.width = Math.max(MIN_EVENT_WIDTH, drag.value * scale) + 'px';
        eventDuration.value = sec(drag.value);
      }
      box.classList.add('is-dragging');
      event.preventDefault();
    });
    function finish(event, cancel = false) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const { moved, value, before, pointerId } = drag;
      drag = null;
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
      box.style.transform = '';
      box.style.setProperty('--timeline-length', entry.durationMs * scale + 'px');
      box.style.width = Math.max(MIN_EVENT_WIDTH, entry.durationMs * scale) + 'px';
      box.classList.remove('is-dragging');
      if (cancel || !moved || value === before) {
        refreshSelection();
        return;
      }
      commit(entry, mode === 'start' ? { startMs: value } : { durationMs: value });
      // Re-select the new chip when the model has rebuilt the rail.
      [...rail.querySelectorAll('[data-timeline-event-id]')].find(chip => chip.dataset.timelineEventId === selectedId)?.focus({ preventScroll: true });
    }
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', event => finish(event, true));
    handle.addEventListener('lostpointercapture', event => finish(event, true));
    handle.addEventListener('click', () => {
      selectEvent(entry.event.scriptLineId);
      if (mode === 'duration') eventDuration.focus();
    });
  }

  function drawRail() {
    scale = Math.min(.1 * Number(zoom.value), 5000000 / Math.max(timeline.durationMs, 1));
    const length = timeline.durationMs * scale;
    // Use a little room after the last marker (especially zero-duration
    // effects); this is not additional playback time.
    rail.style.width = Math.max(scroll.clientWidth, length + EDGE * 2 + MIN_EVENT_WIDTH) + 'px';
    rail.replaceChildren(rangeShade);
    const ruler = el('div', { className: 'timeline-ruler', 'aria-hidden': 'true' });
    ruler.style.width = length + EDGE * 2 + 'px';
    const interval = tickInterval(timeline.durationMs, scale);
    for (let ms = 0; ms <= timeline.durationMs; ms += interval) {
      const tick = el('span', { className: 'timeline-ruler-tick' }, [timeLabel(ms)]);
      tick.style.left = EDGE + ms * scale + 'px';
      ruler.append(tick);
    }
    ruler.addEventListener('click', event => {
      const position = clamp(Math.round((event.clientX - ruler.getBoundingClientRect().left - EDGE) / scale), 0, timeline.durationMs);
      if (timeline.entries.length && seekPlayback(position)) refreshPosition(true);
    });
    rail.append(ruler);
    const laneEnds = [];
    for (const entry of timeline.entries) {
      const x = EDGE + entry.startMs * scale;
      const w = Math.max(MIN_EVENT_WIDTH, entry.durationMs * scale);
      const lane = laneEnds.findIndex(end => end <= x);
      const row = lane === -1 ? laneEnds.length : lane;
      laneEnds[row] = x + w + 7;
      const [type, detail] = describeEvent(entry.event);
      const label = [caption(entry), timeLabel(entry.startMs), 'Süre ' + timeLabel(entry.durationMs)].join(' · ');
      const chip = el('button', {
        type: 'button', className: 'timeline-event-chip', title: label, 'aria-label': label,
        dataset: { timelineEventId: entry.event.scriptLineId, startMs: String(entry.startMs), durationMs: String(entry.durationMs) },
      }, [
        el('strong', {}, [type]),
        el('span', {}, [detail || timeLabel(entry.durationMs)]),
      ]);
      const box = el('div', { className: 'timeline-event', dataset: { eventType: entry.event.type } }, [chip]);
      box.style.left = x + 'px'; box.style.top = TICK_ROW + row * LANE + 'px';
      box.style.width = w + 'px'; box.style.setProperty('--timeline-length', entry.durationMs * scale + 'px');
      bindDrag(chip, box, entry, 'start');
      if (entry.canEditDuration) {
        const handle = el('button', {
          type: 'button', className: 'timeline-duration-handle',
          title: 'Süreyi sürükleyerek değiştir', 'aria-label': caption(entry) + ' süresini değiştir (sayısal alanı da kullanabilirsiniz)',
        }, [el('span', { 'aria-hidden': 'true' }, ['↔'])]);
        // The numeric field is the keyboard equivalent of the pointer grip.
        handle.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectEvent(entry.event.scriptLineId);
            eventDuration.focus();
          }
        });
        bindDrag(handle, box, entry, 'duration');
        box.append(handle);
      }
      rail.append(box);
    }
    rail.style.height = TICK_ROW + Math.max(1, laneEnds.length) * LANE + 4 + 'px';
    rail.append(playheadLine);
    refreshRange();
    refreshPosition();
    refreshSelection();
  }

  function refresh(initial = false) {
    const oldTotal = timeline.durationMs;
    const rangeWasFull = readMs(rangeEnd) === oldTotal;
    timeline = getPlaybackTimeline();
    if (!currentEntry()) selectedId = timeline.entries[0]?.event.scriptLineId || '';
    sceneTotal.textContent = timeline.entries.length + ' olay · ' + timeLabel(timeline.durationMs);
    playhead.max = rangeStart.max = rangeEnd.max = sec(timeline.durationMs);
    seekDraft = false;
    playhead.value = sec(clamp(getPlaybackPosition(), 0, timeline.durationMs));
    if (!initial) {
      rangeEnd.value = sec(rangeWasFull ? timeline.durationMs : clamp(readMs(rangeEnd) || 0, 0, timeline.durationMs));
      rangeStart.value = sec(clamp(readMs(rangeStart) || 0, 0, timeline.durationMs));
    }
    eventList.replaceChildren(...timeline.entries.map((entry, i) => option(entry.event.scriptLineId, (i + 1) + '. ' + caption(entry))));
    drawRail();
    restoreHistoryButtons();
  }

  eventList.addEventListener('change', () => selectEvent(eventList.value, true));
  previous.addEventListener('click', () => selectEvent(timeline.entries[currentEntry().index - 1]?.event.scriptLineId, true));
  next.addEventListener('click', () => selectEvent(timeline.entries[currentEntry().index + 1]?.event.scriptLineId, true));
  eventForm.addEventListener('submit', event => {
    event.preventDefault();
    const entry = currentEntry();
    if (!entry) return;
    const changes = {};
    const startMs = readMs(eventStart), durationMs = readMs(eventDuration);
    if (!Number.isFinite(startMs) || startMs < entry.minStartMs || startMs > entry.maxStartMs) {
      announce('Başlangıç ' + timeLabel(entry.minStartMs) + ' ile ' + timeLabel(entry.maxStartMs) + ' arasında olmalıdır.', true);
      eventStart.focus();
      return;
    }
    if (startMs !== entry.startMs) changes.startMs = startMs;
    if (entry.canEditDuration) {
      if (!Number.isFinite(durationMs) || durationMs < entry.minDurationMs || durationMs > entry.maxDurationMs) {
        announce('Süre ' + timeLabel(entry.minDurationMs) + ' ile ' + timeLabel(entry.maxDurationMs) + ' arasında olmalıdır.', true);
        eventDuration.focus();
        return;
      }
      if (durationMs !== entry.durationMs) changes.durationMs = durationMs;
    }
    commit(entry, changes);
  });
  seekForm.addEventListener('submit', event => {
    event.preventDefault();
    const ms = readMs(playhead);
    if (!Number.isFinite(ms) || ms < 0 || ms > timeline.durationMs) {
      announce('İmleç 0 ile ' + timeLabel(timeline.durationMs) + ' arasında olmalıdır.', true);
      playhead.focus();
      return;
    }
    if (seekPlayback(ms)) {
      refreshPosition(true);
      announce(timeLabel(ms) + ' konumuna gidildi.');
    }
  });
  playhead.addEventListener('input', () => {
    seekDraft = true;
    const ms = readMs(playhead);
    from.disabled = !Number.isFinite(ms) || ms < 0 || ms >= timeline.durationMs;
  });
  function openPreview(start, end, repeat = false) {
    if (!playPlaybackRange(start, end, { loop: repeat })) {
      announce('Bu aralık oynatılamıyor.', true);
      return;
    }
    modal.close('preview');
    onPreview();
  }
  from.addEventListener('click', () => openPreview(readMs(playhead), timeline.durationMs));
  for (const input of [rangeStart, rangeEnd]) input.addEventListener('input', refreshRange);
  useSelection.addEventListener('click', () => {
    const entry = currentEntry();
    if (!entry?.durationMs) return;
    rangeStart.value = sec(entry.startMs); rangeEnd.value = sec(entry.endMs);
    refreshRange();
  });
  loop.addEventListener('click', () => {
    if (validRange()) openPreview(readMs(rangeStart), readMs(rangeEnd), true);
  });
  exportRange.addEventListener('click', () => {
    if (!validRange() || typeof onExportRange !== 'function') return;
    const range = { startMs: readMs(rangeStart), endMs: readMs(rangeEnd) };
    modal.close('export');
    onExportRange(range);
  });
  zoom.addEventListener('change', () => {
    const oldTime = Math.max(0, (scroll.scrollLeft - EDGE) / scale);
    drawRail();
    scroll.scrollLeft = EDGE + oldTime * scale;
  });
  undo.addEventListener('click', () => { if (undoLast({ silent: true })) { refresh(); announce('Geri alındı.'); } });
  redo.addEventListener('click', () => { if (redoLast({ silent: true })) { refresh(); announce('Yinelendi.'); } });

  modal = openModal({
    title: 'Zaman çizelgesi',
    bodyNode: body,
    buttons: [{ label: 'Kapat', className: 'secondary' }],
    onClose: () => {
      closed = true;
      unsubscribe();
      cancelAnimationFrame(animation);
      document.removeEventListener('history:change', restoreHistoryButtons);
      active = null;
    },
  });
  active = modal;
  modal.card.classList.add('timeline-editor-modal');
  modal.overlay.classList.add('timeline-editor-overlay');
  modal.card.querySelector('.app-modal-actions')?.prepend(status);
  refresh(true);
  unsubscribe = state.subscribe(path => {
    if (closed || committing) return;
    if (target !== state.get('conversations.activeId')) {
      modal.close('conversation-change');
    } else if (path === 'player.playback') {
      refreshPosition();
    } else if (!path || ['player.script', 'player.speed', 'player.jitter', 'selfName', 'messageTimes'].some(key => path === key || path.startsWith(key + '.'))) {
      refresh();
    }
  });
  document.addEventListener('history:change', restoreHistoryButtons);
  animation = requestAnimationFrame(onFrame);
  return modal;
}
