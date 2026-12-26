/* ========================================
   PLAYER - Script Player
   ======================================== */

import { $, readFileAsDataURL, Logger, parseSVG } from '../utils.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { showToast, showError } from '../ui/toast.js';
import { EventType, parseScriptDetailed } from './script-parser.js';
import { createSceneTimeline, nextEntryBoundary, typingAtEntry } from './timeline.js';
import { addMessage, addSystemMessage, addTypingBubble, removeTypingBubble, clearChat, findMessageByTarget, applyReactionToMessage } from '../phone/messages.js';
import { renderPeopleList, refreshManualSenderOptions } from './people.js';
import { syncHeader } from '../phone/header.js';
import { interactive, disableInteractiveMode, handleInteractiveInput } from './interactive-engine.js';
import { initSpeakerPalette } from '../phone/speaker-palette.js';
import { referenceId } from './script-identity.js';
import { getReplyDraft, clearReplyDraft, initReplyDraft, syncReplyDraft } from '../phone/reply-draft.js';
import { appendScenarioLine, textMessageLine, replyMessageLine, quoteToken, quoteForce, getScenarioEvents } from './scenario-edit.js';

// Aktif tik durumu — senaryo içinde @sent/@delivered/@read ile değişir
let activeTickStatus = null;
let playbackGeneration = 0;
let playbackOwner = null;
let running = false;
let authorPreviewTarget = null;
const pendingTimers = new Set();
const typingRows = new Set();
const deferredReactions = new Map();
let playbackTimeline = null;
let positionMs = 0;
let runAnchor = null;
let timelineTyping = null;
let needsRebuild = false;
let exportSuspension = null;

function ownsActiveScene() {
  return Boolean(playbackOwner && playbackOwner === state.get('player') && playbackOwner.queueTarget === currentTarget());
}

export function getPlaybackTimeline() {
  return ownsActiveScene() && playbackTimeline ? playbackTimeline : createSceneTimeline();
}

export function getPlaybackPosition() {
  if (!ownsActiveScene() || !playbackTimeline) return 0;
  return elapsedPosition();
}

function elapsedPosition() {
  if (!runAnchor) return positionMs;
  // Use a monotonic clock; delayed timers catch up instead of adding drift.
  return Math.min(runAnchor.limit, runAnchor.position + Math.max(0, performance.now() - runAnchor.started));
}

function clearTimelineTyping() {
  if (timelineTyping) {
    removeTypingBubble(timelineTyping.row);
    timelineTyping = null;
  }
}

function setTimelineTyping(speaker) {
  if ((timelineTyping?.speaker || null) === speaker) return;
  clearTimelineTyping();
  if (speaker) timelineTyping = { speaker, row: addTypingBubble(speaker) };
}

function currentTarget() {
  return state.get('conversations.activeId');
}

function scheduleTyping(callback, delay, row = null) {
  const owner = state.get('player');
  const target = currentTarget();
  const generation = playbackGeneration;
  if (row) typingRows.add(row);
  const timer = setTimeout(() => {
    pendingTimers.delete(timer);
    if (owner.typingTimer === timer) owner.typingTimer = null;
    if (row) {
      removeTypingBubble(row);
      typingRows.delete(row);
    }
    if (generation !== playbackGeneration) return;
    if (owner !== state.get('player') || target !== currentTarget()) {
      pause();
      return;
    }
    callback();
  }, delay);
  pendingTimers.add(timer);
  owner.typingTimer = timer;
}

// Conversation switches and project imports must cancel work before a timer can
// append its message to the newly selected conversation.
state.subscribe((path, detail) => {
  if (path === 'player.playback') return;
  activeExportSuspension();
  syncReplyDraft(path);
  if (path === 'player.script' && !detail?.timingOnly && detail?.preview && isAuthorMode()) authorPreviewTarget = currentTarget();
  if (!path || path === 'conversations' || path === 'conversations.activeId' || path === 'interactive.mode') {
    authorPreviewTarget = null;
    if (interactive.enabled || hasHistoryOnly()) setComposerMode('live');
  }
  const removed = path === 'conversations' && playbackOwner && !playbackOwner.queueTarget;
  const edited = path === 'player.script' && playbackOwner?.queueTarget === currentTarget();
  const retimed = playbackTimeline && (['player.speed', 'player.jitter', 'selfName', 'messageTimes'].includes(path) || path?.startsWith('messageTimes.'));
  if (!path || removed || edited || retimed) {
    // Düzenlenen, silinen veya yüklenen sohbette eski sıradan devam edilmez.
    clearPlaybackQueue();
  }
  if (path === 'player.script' && !detail?.timingOnly && authorPreviewTarget === currentTarget() && isAuthorMode()) {
    renderAuthoredScenario();
  }
  if (playbackOwner && !ownsActiveScene()) {
    needsRebuild = true;
    if (runAnchor || running || pendingTimers.size || timelineTyping) pause();
  }
});

function isPlayerPlaying() {
  const player = state.get('player');
  return Boolean(!player.paused && (player.playTimer || player.typingTimer));
}

function notifyPlaybackState() {
  $('chatBody')?.closest('.phone')?.classList.toggle('scenario-preview-playing', running);
  state.notify('player.playback');
}

function notifyScriptIssues(result) {
  const summary = result?.summary;
  if (!summary) return;

  if (summary.errors > 0 && summary.eventCount > 0) {
    showError(`${summary.errors} hatalı satır atlandı; geçerli satırlar yüklendi.`);
    return;
  }

  if (summary.errors > 0) {
    showError(`${summary.errors} hata bulundu. Senaryoda oynatılacak geçerli satır yok.`);
    return;
  }

  if (summary.warnings > 0) {
    showToast(`${summary.warnings} uyarı düzeltildi; senaryo yüklendi.`);
  }
}






/**
 * Calculate base delay with jitter
 */
function getBaseDelay() {
  const player = state.get('player');
  const base = Math.max(120, Number(player.speed) || CONFIG.DEFAULT_SPEED);
  const jitter = Number(player.jitter) || 0;
  const delta = jitter ? (Math.random() * 2 * jitter - jitter) : 0;
  return Math.max(CONFIG.MIN_DELAY, base + delta);
}

/**
 * Calculate typing duration based on text length
 */
function getTypingDuration(text) {
  const len = String(text || '').length;
  const ms = CONFIG.TYPING_BASE_MS + 
    Math.min(2000, len * CONFIG.TYPING_CHAR_MS) + 
    Math.random() * CONFIG.TYPING_RANDOM_MS;
  return Math.max(CONFIG.TYPING_BASE_MS, ms);
}

/**
 * Pause playback
 */
function pause({ preserveTimelineTyping = false } = {}) {
  positionMs = elapsedPosition();
  runAnchor = null;
  if (!preserveTimelineTyping) clearTimelineTyping();
  playbackGeneration++;
  running = false;
  pendingTimers.forEach(timer => clearTimeout(timer));
  pendingTimers.clear();
  typingRows.forEach(row => removeTypingBubble(row));
  typingRows.clear();
  if (playbackOwner && playbackOwner !== state.get('player')) {
    clearTimeout(playbackOwner.playTimer);
    clearTimeout(playbackOwner.typingTimer);
    playbackOwner.playTimer = null;
    playbackOwner.typingTimer = null;
    playbackOwner.paused = true;
  }
  const player = state.get('player');
  player.paused = true;

  if (player.playTimer) {
    clearTimeout(player.playTimer);
    player.playTimer = null;
  }

  if (player.typingTimer) {
    clearTimeout(player.typingTimer);
    player.typingTimer = null;
  }

  notifyPlaybackState();
}

function activeExportSuspension() {
  // A different conversation, replaced player or explicit playback action
  // supersedes the suspended preview. A late recorder completion must not
  // seek, rebuild or otherwise alter that new scene.
  if (exportSuspension && (exportSuspension.owner !== state.get('player') ||
      exportSuspension.target !== currentTarget() || exportSuspension.generation !== playbackGeneration)) {
    exportSuspension = null;
  }
  return exportSuspension;
}

/**
 * Hold the live authored preview at its exact scene time during isolated video
 * rendering. Keep the existing DOM (including typing/scroll) and authored data
 * intact, then let the user explicitly continue from this position.
 * Multiple outstanding jobs have independent, idempotent release callbacks.
 */
export function suspendPlaybackForExport() {
  let suspension = activeExportSuspension();
  if (!suspension) {
    if (ownsActiveScene() && runAnchor) pause({ preserveTimelineTyping: true });
    suspension = {
      owner: state.get('player'),
      target: currentTarget(),
      generation: playbackGeneration,
      releases: 0,
    };
    exportSuspension = suspension;
  }
  suspension.releases++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    suspension.releases--;
    if (exportSuspension === suspension && suspension.releases === 0) exportSuspension = null;
  };
}

export function clearPlaybackQueue() {
  pause();
  const player = state.get('player');
  player.queue = [];
  player.cursor = 0;
  player.queueTarget = null;
  playbackOwner = null;
  playbackTimeline = null;
  positionMs = 0;
  needsRebuild = false;
  deferredReactions.clear();
  activeTickStatus = null;
  notifyPlaybackState();
}

/**
 * Reset player and chat
 */
function reset() {
  authorPreviewTarget = null;
  if (interactive.enabled) disableInteractiveMode();
  clearPlaybackQueue();

  state.clearActive();
  state.clearMessages();
  clearChat();
  syncHeader();
}

/**
 * Load script into player
 */
function loadScript({ readEditor = true } = {}) {
  authorPreviewTarget = null;
  pause();

  // If interactive mode is active, disable it
  if (interactive.enabled) {
    disableInteractiveMode();
  }

  const scriptBox = $('scriptBox');
  const speedInput = $('speed');
  const jitterInput = $('jitter');
  const player = state.get('player');

  if (readEditor) {
    if (scriptBox) state.set('player.script', scriptBox.value, true);
    if (speedInput) player.speed = Number(speedInput.value) || CONFIG.DEFAULT_SPEED;
    if (jitterInput) player.jitter = Number(jitterInput.value) || 0;
  }

  playbackTimeline = createSceneTimeline();
  player.queue = playbackTimeline.sourceEvents;
  player.lastParseIssues = playbackTimeline.issues;
  notifyScriptIssues(playbackTimeline);
  player.cursor = 0;
  player.paused = true;
  player.queueTarget = currentTarget();
  playbackOwner = player;
  positionMs = 0;
  needsRebuild = false;
  deferredReactions.clear();
  activeTickStatus = null;

  // Senaryosu olmayan eski bir sohbette önizleme mevcut geçmişi silmesin.
  if (player.queue.length) resetSceneProjection();

  notifyPlaybackState();
  return {
    events: player.queue || [],
    issues: player.lastParseIssues || [],
    summary: {
      eventCount: (player.queue || []).length,
      errors: (player.lastParseIssues || []).filter(issue => issue.severity === 'error').length,
      warnings: (player.lastParseIssues || []).filter(issue => issue.severity === 'warning').length,
    },
  };
}

function canResumeTarget() {
  if (ownsActiveScene()) return true;
  showError('Devam etmek için önce oynatılan sohbete dönün veya Önizlemeyi Oynat ile bu sohbeti başlatın.');
  return false;
}

function resetSceneProjection() {
  clearTimelineTyping();
  deferredReactions.clear();
  activeTickStatus = null;
  state.get('player').cursor = 0;
  state.clearActive();
  state.clearMessages();
  clearChat();
  for (const person of playbackTimeline.initialMembers) state.addActive(person);
  syncHeader();
  refreshManualSenderOptions();
  renderPeopleList();
}

function advanceScene(time, showTyping = true) {
  positionMs = time;
  const player = state.get('player');
  const entries = playbackTimeline.entries;
  // Completed effects are applied once, in script order. During a seek the
  // same function runs from a clean state, making replay and seek equivalent.
  while (player.cursor < entries.length && entries[player.cursor].endMs <= time) {
    clearTimelineTyping();
    handleEvent(entries[player.cursor].event, () => {}, true);
    player.cursor++;
  }
  const next = entries[player.cursor];
  const speaker = showTyping ? typingAtEntry(next, time) : null;
  setTimelineTyping(speaker);
}

function rebuildScene(time) {
  resetSceneProjection();
  advanceScene(time);
  needsRebuild = false;
}

/** Seek in milliseconds. The scene remains paused after reconstruction. */
export function seekPlayback(ms) {
  if (activeExportSuspension()) return false;
  if (!Number.isFinite(Number(ms))) return false;
  if (!ownsActiveScene() || !playbackTimeline || !state.get('player.queue.length')) loadScript();
  if (!canResumeTarget() || !playbackTimeline?.entries.length) return false;
  pause();
  const target = Math.max(0, Math.min(playbackTimeline.durationMs, Number(ms)));
  rebuildScene(target);
  notifyPlaybackState();
  return true;
}

/**
 * Play an inclusive start/end range of the same authored scene clock.
 * Pausing, seeking or editing cancels the range; normal play then resumes
 * to the scene end. The range is intentionally not stored in the project.
 */
export function playPlaybackRange(startMs, endMs, { loop = false } = {}) {
  if (activeExportSuspension()) return false;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || startMs >= endMs) return false;
  const timeline = getPlaybackTimeline();
  if (!timeline?.entries.length || endMs > timeline.durationMs) return false;
  // Range coordinates come from the state-backed timeline, not a second
  // read of form controls that may not be mounted or synchronized yet.
  if (!ownsActiveScene() || !playbackTimeline || !state.get('player.queue.length')) loadScript({ readEditor: false });
  if (!ownsActiveScene() || !playbackTimeline?.entries.length || endMs > playbackTimeline.durationMs) return false;

  pause();
  rebuildScene(startMs);
  return runScene(endMs, true, {
    loopStart: loop ? startMs : null,
    preserveTypingAtEnd: true,
  });
}

function runScene(limit, playing, { loopStart = null, preserveTypingAtEnd = false } = {}) {
  const player = state.get('player');
  if (needsRebuild) rebuildScene(positionMs);
  player.paused = !playing;
  running = playing;
  runAnchor = { position: positionMs, started: performance.now(), limit };
  const generation = playbackGeneration;

  function tick() {
    if (generation !== playbackGeneration || !runAnchor) return;
    player.playTimer = null;
    player.typingTimer = null;
    if (!ownsActiveScene()) {
      needsRebuild = true;
      pause();
      return;
    }

    let time = elapsedPosition();
    advanceScene(time);
    if (generation !== playbackGeneration || !runAnchor) return;
    if (time >= limit || player.cursor >= playbackTimeline.entries.length) {
      if (loopStart !== null) {
        // Reconstruct every cycle, including membership, clock, ticks,
        // and reactions to messages delivered before the selected range.
        rebuildScene(loopStart);
        if (generation !== playbackGeneration || !runAnchor) return;
        time = loopStart;
        runAnchor = { position: time, started: performance.now(), limit };
      } else {
        runAnchor = null;
        running = false;
        player.paused = true;
        if (!preserveTypingAtEnd) clearTimelineTyping();
        notifyPlaybackState();
        return;
      }
    }

    const next = playbackTimeline.entries[player.cursor];
    const inEvent = time >= next.startMs;
    const boundary = Math.min(limit, nextEntryBoundary(next, time));
    const delay = Math.max(1, Math.min(2147483647, Math.ceil(boundary - time)));
    const timer = setTimeout(tick, delay);
    if (inEvent && next.durationMs > 0 && next.event.type !== EventType.WAIT) player.typingTimer = timer;
    else player.playTimer = timer;
    notifyPlaybackState();
  }

  tick();
  return true;
}

/** Execute one event on the same fixed scene clock. */
function step() {
  if (activeExportSuspension()) return false;
  pause();
  const player = state.get('player');
  if (!player.queue.length) loadScript();
  if (!canResumeTarget() || !playbackTimeline || player.cursor >= player.queue.length) return false;
  return runScene(playbackTimeline.entries[player.cursor].endMs, false);
}

/** Start or continue from the exact elapsed playback position. */
function play() {
  if (activeExportSuspension()) return false;
  if (running) return true;
  const player = state.get('player');
  if (!player.queue.length) loadScript();
  if (!player.queue.length || !canResumeTarget() || !playbackTimeline || player.cursor >= player.queue.length) return false;
  pause();
  return runScene(playbackTimeline.durationMs, true);
}

/**
 * Handle a single event
 */
function handleEvent(event, onComplete = () => {}, immediate = false) {
  const player = state.get('player');

  switch (event.type) {
    case EventType.ADD:
      if (event.who) {
        state.addActive(event.who);
        addSystemMessage(`${event.who} gruba katıldı`);
        refreshManualSenderOptions();
        renderPeopleList();
      }
      onComplete();
      break;

    case EventType.LEAVE:
      if (event.who) {
        state.removeActive(event.who);
        addSystemMessage(`${event.who} gruptan çıktı`);
        refreshManualSenderOptions();
        renderPeopleList();
      }
      onComplete();
      break;

    case EventType.SYSTEM:
      if (event.text) {
        addSystemMessage(event.text);
      }
      onComplete();
      break;

    case EventType.REACTION: {
      const who = event.who || 'Biri';
      const emoji = event.emoji || '🙂';
      const targetKey = event.target || '';

      const targetMsg = findMessageByTarget(targetKey);
      if (!targetMsg) {
        const id = referenceId(targetKey);
        if (id && event.scriptLineId && getScenarioEvents().some(e => e.type === EventType.MESSAGE && e.scriptLineId === id)) {
          const pending = deferredReactions.get(id) || [];
          pending.push({ who, emoji });
          deferredReactions.set(id, pending);
          onComplete();
          break;
        }
        addSystemMessage(referenceId(targetKey) ? 'Tepki hedefi silinmiş veya henüz gösterilmemiş.' : `Tepki hedefi bulunamadı: ${targetKey || '(boş)'}`);
        onComplete();
        break;
      }

      applyReactionToMessage(targetMsg.id, who, emoji);
      onComplete();
      break;
    }

    case EventType.TICK_STATUS:
      activeTickStatus = event.status; // 'sent', 'delivered', 'read'
      onComplete();
      break;

    case EventType.WAIT:
      if (immediate) onComplete();
      else scheduleTyping(onComplete, event.ms);
      break;

    case EventType.TYPING:
      if (immediate) onComplete();
      else handleTypingEvent(event, onComplete);
      break;

    case EventType.MESSAGE:
      handleMessageEvent(event, onComplete, immediate);
      break;

    default:
      onComplete();
  }
}

/**
 * Handle typing event
 */
function handleTypingEvent(event, onComplete) {
  const player = state.get('player');
  const who = event.who || '?';
  const isSelf = state.isSelf(who);

  if (!isSelf && !state.isActive(who)) {
    onComplete();
    return;
  }

  // Gerçek WhatsApp'ta kendi typing göstergenizi görmezsiniz
  if (isSelf) {
    onComplete();
    return;
  }

  const row = addTypingBubble(who);

  scheduleTyping(onComplete, Math.max(120, event.ms || 800), row);
}

/**
 * Handle message event
 */
function handleMessageEvent(event, onComplete, immediate = false) {
  const player = state.get('player');
  const who = event.who || '?';
  const isSelf = state.isSelf(who);

  if (!isSelf && !state.isActive(who)) {
    onComplete();
    return;
  }

  const addMsg = () => {
    const added = addMessage({
      speaker: who,
      text: event.text || '',
      replyTo: event.replyTo,
      kind: event.kind,
      src: event.src,
      durationSec: event.durationSec,
      tickStatus: activeTickStatus,
      time: event.time,
      scriptLineId: event.scriptLineId
    });
    if (added && deferredReactions.has(event.scriptLineId)) {
      for (const reaction of deferredReactions.get(event.scriptLineId)) applyReactionToMessage(added.id, reaction.who, reaction.emoji);
      deferredReactions.delete(event.scriptLineId);
    }
    onComplete();
  };

  if (immediate) { addMsg(); return; }

  // Gerçek WhatsApp'ta kendi typing göstergenizi görmezsiniz
  if (isSelf) {
    const shortDelay = 80 + Math.random() * 120;
    scheduleTyping(addMsg, shortDelay);
    return;
  }

  const typingSeedText = event.text || (event.kind ? `[${event.kind}]` : '');
  const typingMs = event.kind === 'voice' ? 650 : getTypingDuration(typingSeedText);
  const row = addTypingBubble(who);

  scheduleTyping(addMsg, typingMs, row);
}

function hasHistoryOnly() {
  return !state.get('player.script')?.trim() && state.get('messages')?.some(msg => !msg.scriptLineId);
}

function isAuthorMode() {
  return $('composerMode')?.value === 'scenario' && !interactive.enabled &&
    !document.body.classList.contains('recording-view');
}

function setComposerMode(mode) {
  if ($('composerMode')) $('composerMode').value = mode;
  if (mode === 'live') { authorPreviewTarget = null; clearReplyDraft(); }
}

// Aynı olay işleyicisi kullanılır; burada zamanlayıcılar kurulmaz ve
// hiçbir olay senaryoya geri yazılmaz.
function renderAuthoredScenario() {
  clearPlaybackQueue();
  const { text, ids, times } = state.getScenario();
  const { events } = parseScriptDetailed(text, ids, times);
  state.clearActive();
  state.clearMessages();
  clearChat();
  for (const event of events) if (event.who && !state.isSelf(event.who)) state.addActive(event.who);
  for (const event of events) handleEvent(event, () => {}, true);
  activeTickStatus = null;
  syncHeader();
  refreshManualSenderOptions();
  renderPeopleList();
}

function appendAuthoredLine(line, who) {
  if (!line || /[\r\n]/.test(line)) { showError('Tek satırda geçerli bir mesaj yazın.'); return false; }
  if (isPlayerPlaying()) { showToast('Senaryoya eklemek için önce oynatmayı duraklatın.'); return false; }
  // Önceki canlı denemeyi sessizce senaryoya dönüştürme. Özellikle eski
  // yalnız mesaj geçmişi olan projelerde kullanıcıya canlı modu bırak.
  if (hasHistoryOnly()) {
    showError('Bu sohbette yalnız canlı mesaj geçmişi var. Canlı denemeyi kullanın veya yeni sohbet açın.');
    return false;
  }
  const events = parseScriptDetailed(state.get('player.script')).events;
  const lastMembership = events.filter(e => e.who === who && [EventType.ADD, EventType.LEAVE].includes(e.type)).at(-1);
  if (!state.isSelf(who) && lastMembership?.type === EventType.LEAVE) {
    showError(who + ' gruptan ayrılmış. Önce katılma olayı ekleyin.');
    return false;
  }
  authorPreviewTarget = currentTarget();
  return appendScenarioLine(line);
}

/**
 * Send a message from current sender
 */
function sendLiveMessage() {
  const senderEl = $('manualSender');
  const inputEl = $('liveInput');

  if (!inputEl) return;

  const who = senderEl?.value || state.get('selfName') || 'Me';
  const text = inputEl.value.trim();

  if (!text) return;

  // Interactive mode: route input to engine
  if (interactive.enabled) {
    inputEl.value = '';
    updateMainActionButton();
    inputEl.focus();
    handleInteractiveInput(text);
    return;
  }

  if (isAuthorMode()) {
    const reply = getReplyDraft();
    const line = reply ? replyMessageLine(who, text, reply.id) : textMessageLine(who, text);
    if (!appendAuthoredLine(line, who)) return;
    clearReplyDraft();
    inputEl.value = '';
    updateMainActionButton();
    inputEl.focus();
    return;
  }
  const isSelf = state.isSelf(who);
  if (!isSelf && !state.isActive(who)) {
    addSystemMessage(`${who} şu an grupta değil`);
    inputEl.value = '';
    updateMainActionButton();
    return;
  }

  addMessage({ speaker: who, text });
  inputEl.value = '';
  updateMainActionButton();
  inputEl.focus();
}

/**
 * Main action button icons (mic / send)
 */
const MAIN_ACTION_ICON_MIC = `
  <svg viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/>
  </svg>
`;

const MAIN_ACTION_ICON_SEND = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
  </svg>
`;

/**
 * Toggle main action button between mic and send
 */
function updateMainActionButton() {
  const btn = $('mainActionBtn');
  const input = $('liveInput');
  if (!btn || !input) return;

  const hasText = (input.value || '').trim().length > 0;
  const mode = hasText ? 'send' : 'mic';

  if (btn.dataset.mode === mode) return;

  btn.dataset.mode = mode;
  btn.setAttribute('aria-label', hasText ? 'Gönder' : 'Sesli mesaj');
  btn.replaceChildren(parseSVG(hasText ? MAIN_ACTION_ICON_SEND : MAIN_ACTION_ICON_MIC));
}

/**
 * Send a voice message (visual only) from current sender
 */
function sendLiveVoiceMessage() {
  const senderEl = $('manualSender');
  const inputEl = $('liveInput');

  const who = senderEl?.value || state.get('selfName') || 'Me';
  const isSelf = state.isSelf(who);

  if (isAuthorMode()) {
    if (getReplyDraft()) { showToast('Yanıt metnini yazın veya yanıtı iptal edin.'); return; }
    const duration = 5 + Math.floor(Math.random() * 19);
    if (appendAuthoredLine('@voice ' + quoteToken(who) + ' ' + duration + 's', who)) inputEl?.focus();
    return;
  }
  if (!isSelf && !state.isActive(who)) {
    addSystemMessage(`${who} şu an grupta değil`);
    if (inputEl) inputEl.focus();
    return;
  }

  const durationSec = 5 + Math.floor(Math.random() * 19); // 5-23s
  addMessage({ speaker: who, kind: 'voice', durationSec });

  if (inputEl) inputEl.focus();
}

/**
 * Send a media file (photo/gif) from current sender
 */
async function sendLiveMediaFile(file) {
  const target = currentTarget(), author = isAuthorMode(), wasInteractive = interactive.enabled;
  if (author && getReplyDraft()) { showToast('Yanıt metnini yazın veya yanıtı iptal edin.'); return; }
  const senderEl = $('manualSender');
  const inputEl = $('liveInput');

  const who = senderEl?.value || state.get('selfName') || 'Me';
  const isSelf = state.isSelf(who);

  if (!author && !isSelf && !state.isActive(who)) {
    addSystemMessage(`${who} şu an grupta değil`);
    if (inputEl) inputEl.focus();
    return;
  }

  if (!file) return;

  const isImage = (file.type || '').startsWith('image/');
  if (!isImage) {
    showToast('Sadece görsel dosyaları destekleniyor');
    return;
  }

  if (file.size > 12 * 1024 * 1024) {
    showToast('Dosya çok büyük (12MB+)');
    return;
  }

  const dataUrl = await readFileAsDataURL(file);
  if (target !== currentTarget() || author !== isAuthorMode() || wasInteractive !== interactive.enabled) { showToast('Sohbet veya yazma modu değişti. Dosyayı tekrar seçin.'); return; }
  const kind = file.type === 'image/gif' ? 'gif' : 'photo';
  const caption = (inputEl?.value || '').trim();

  if (author) {
    const line = '@' + kind + ' ' + quoteToken(who) + ' ' + quoteForce(dataUrl) + (caption ? ' ' + quoteForce(caption) : '');
    if (!appendAuthoredLine(line, who)) return;
  } else addMessage({ speaker: who, kind, src: dataUrl, text: caption });

  if (inputEl) {
    inputEl.value = '';
    updateMainActionButton();
    inputEl.focus();
  }
}

/**
 * Initialize player events
 */
function initPlayer() {
  const mainActionBtn = $('mainActionBtn');
  const liveInput = $('liveInput');
  const attachBtn = $('attachBtn');
  const cameraBtn = $('cameraBtn');
  const fileInput = $('composerFileInput');

  initReplyDraft();
  const mode = $('composerMode');
  if (hasHistoryOnly()) setComposerMode('live');
  mode?.addEventListener('change', () => {
    if (interactive.enabled) { setComposerMode('live'); showToast('İnteraktif modda mesajlar canlı yanıtlanır.'); return; }
    if (mode.value === 'live') { authorPreviewTarget = null; clearReplyDraft(); }
  });
  $('composerSender')?.addEventListener('change', e => { if ($('manualSender')) $('manualSender').value = e.target.value; });
  $('manualSender')?.addEventListener('change', e => { if ($('composerSender')) $('composerSender').value = e.target.value; });
  initSpeakerPalette();

  const openPicker = (accept) => {
    if (!fileInput) return;
    fileInput.accept = accept;
    fileInput.value = '';
    fileInput.click();
  };

  if (attachBtn) {
    attachBtn.addEventListener('click', () => openPicker('image/*,image/gif'));
  }

  if (cameraBtn) {
    cameraBtn.addEventListener('click', () => openPicker('image/*,image/gif'));
  }

  if (fileInput) {
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        await sendLiveMediaFile(file);
      } catch (err) {
        showError(err?.message || 'Dosya eklenemedi');
      } finally {
        fileInput.value = '';
      }
    });
  }

  if (mainActionBtn) {
    mainActionBtn.addEventListener('click', () => {
      const hasText = (liveInput?.value || '').trim().length > 0;
      if (hasText) sendLiveMessage();
      else sendLiveVoiceMessage();
    });
  }

  if (liveInput) {
    liveInput.addEventListener('input', updateMainActionButton);

    liveInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        sendLiveMessage();
      }
    });

    updateMainActionButton();
  }

  Logger.info('🎬 Player initialized');
}

export {
  getBaseDelay,
  handleEvent,
  loadScript,
  play,
  pause,
  step,
  reset,
  sendLiveMessage,
  sendLiveVoiceMessage,
  sendLiveMediaFile,
  updateMainActionButton,
  initPlayer,
  isPlayerPlaying,
};
