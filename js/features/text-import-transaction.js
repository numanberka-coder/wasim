// Only the confirmed preview reaches this transaction. Source lines that were
// skipped, source commands and temporary speaker mappings never touch state.
import { state } from '../state.js';
import { $, deepClone } from '../utils.js';
import { runUndoable } from './history.js';
import { physicalLines } from './script-identity.js';
import { EventType, parseScriptDetailed } from './script-parser.js';
import { TEXT_IMPORT_LIMITS, isImportPersonName, samePersonName } from './text-import.js';
import { clearPlaybackQueue, isPlayerPlaying } from './player.js';
import { createSceneTimeline } from './timeline.js';
import { interactive } from './interactive-engine.js';
import { renderPeopleList, refreshManualSenderOptions } from './people.js';
import { syncHeader } from '../phone/header.js';
import { rebuildChat } from '../phone/messages.js';

function fail(message) { throw new Error(message); }

function validateImport({ script, newPeople, messageCount, destination, title } = {}) {
  if (destination !== 'append' && destination !== 'new') fail('Geçerli bir aktarım hedefi seçin.');
  const titleText = typeof title === 'string' ? title.trim() : '';
  if (destination === 'new' && (!titleText || titleText.length > 80 || /[\x00-\x1f\x7f]/.test(titleText))) {
    fail('Yeni sohbet için 1–80 karakterlik bir ad yazın.');
  }
  const limits = TEXT_IMPORT_LIMITS;
  if (typeof script !== 'string' || !script || script.length > limits.maxChars || /[\r\x00\u2028\u2029]/.test(script)) {
    fail('Aktarılacak mesaj metni geçersiz veya çok uzun.');
  }
  const lines = script.split('\n');
  if (!Number.isInteger(messageCount) || messageCount < 1 || messageCount !== lines.length || lines.length > limits.maxLines) {
    fail('Mesaj sayısı geçersiz. Önizlemeyi yeniden hazırlayın.');
  }
  if (!newPeople || typeof newPeople !== 'object' || Array.isArray(newPeople) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(newPeople))) {
    fail('Yeni kişi bilgileri geçersiz.');
  }
  const currentNames = Object.keys(state.get('people') || {});
  const self = state.get('selfName');
  if (self && !currentNames.includes(self)) currentNames.push(self);
  const additions = Object.entries(newPeople);
  if (additions.length > limits.maxSpeakers) fail('Tek aktarımda çok fazla kişi var.');
  const claimed = [...currentNames];
  const safePeople = {};
  for (const [name, person] of additions) {
    if (!isImportPersonName(name) || !person || typeof person !== 'object' || Array.isArray(person) ||
        person.avatar !== '' || typeof person.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(person.color) ||
        Object.keys(person).some(key => key !== 'avatar' && key !== 'color')) {
      fail('Yeni kişi için geçerli bir ad ve renk gerekli.');
    }
    if (claimed.some(other => samePersonName(other, name))) {
      fail(name + ' kişi listesinde mevcut. Önizlemeye dönüp bir kişiyi eşleştirin.');
    }
    claimed.push(name);
    safePeople[name] = { avatar: '', color: person.color.toLowerCase() };
  }
  const result = parseScriptDetailed(script);
  if (result.issues.some(issue => issue.severity === 'error') || result.events.length !== messageCount) {
    fail('Düz metin aktarımı yalnız geçerli mesaj satırları içerebilir.');
  }
  const speakers = new Set();
  for (let i = 0; i < lines.length; i++) {
    const event = result.events[i];
    const colon = lines[i].indexOf(':');
    const name = lines[i].slice(0, colon).trim();
    const text = lines[i].slice(colon + 1).trim();
    if (colon < 1 || !isImportPersonName(name) || !text || text.length > limits.maxMessageLength ||
        event.type !== EventType.MESSAGE || event.kind || event.replyTo ||
        event.who !== name || event.text !== text || !claimed.includes(name)) {
      fail('Düz metin aktarımında eşleşmemiş kişi veya geçersiz mesaj var.');
    }
    speakers.add(name);
  }
  if (speakers.size > limits.maxSpeakers || additions.some(([name]) => !speakers.has(name))) {
    fail('Aktarımda kullanılmayan veya çok fazla kişi var.');
  }
  return { script, safePeople, titleText, speakers };
}

// On an append, all old physical lines (including blank lines) keep their
// identities and timing metadata. The empty placeholder of a truly blank
// scenario is not itself a message and can be replaced.
function appendScript(script) {
  const before = state.getScenario();
  if (!before.text) {
    state.setScenario(script, physicalLines(script).map(() => null), true);
    return;
  }
  // If there is a terminal newline, it still owns an old line ID. Keeping
  // another newline avoids turning that old blank into an imported message.
  state.setScenario(before.text + '\n' + script,
    [...before.ids, ...physicalLines(script).map(() => null)], true, before.times, null, before.timings);
}

// Newly imported chats have no old history. Project their confirmed plain
// messages in one batch using the same deterministic clocks as playback,
// without running a script, invoking timers or clearing any prior chat.
function projectNewConversation() {
  const timeline = createSceneTimeline();
  const messages = timeline.events.map((event, index) => ({
    id: index, scriptLineId: event.scriptLineId, speaker: event.who, text: event.text,
    time: event.time, replyTo: null, kind: null, src: null, durationSec: null,
    tickStatus: null, reactions: [],
  }));
  state.set('messageSeq', messages.length, true);
  state.set('messages', messages, true);
  state.set('active', new Set(timeline.initialMembers), true);
  state.recomputeColors();
}

function setCompositionMode(mode) {
  const select = $('composerMode');
  if (select && mode && select.value !== mode) {
    select.value = mode;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function refreshImport({ rebuild = false, mode } = {}) {
  // This transaction may switch chats. Its own switch must preserve undo and
  // redo entries; an ordinary user-initiated switch still clears the history.
  // The conversation notification also resets the player's author-preview
  // marker, so the subsequent script notification won't clear live messages.
  state.notify('conversations', { preserveHistory: true });
  state.notify('people');
  state.notify('player.script');
  setCompositionMode(mode);
  state.recomputeColors();
  renderPeopleList();
  refreshManualSenderOptions();
  syncHeader();
  if (rebuild) rebuildChat();
}

export function applyTextImport(input, { expectedConversationId } = {}) {
  if (expectedConversationId !== undefined && expectedConversationId !== state.get('conversations.activeId')) {
    fail('Hedef sohbet değişti. Aktarım önizlemesini yeniden açın.');
  }
  if (isPlayerPlaying() || interactive.enabled) {
    fail('Aktarım için önce senaryo oynatmayı ve interaktif modu durdurun.');
  }
  const { script, safePeople, titleText, speakers } = validateImport(input || {});
  const isNew = input.destination === 'new';
  const originalId = state.get('conversations.activeId');
  const names = Object.keys(safePeople);
  if (!isNew) {
    const scenario = state.getScenario();
    if (!scenario.text.trim() && state.get('messages').some(message => !message.scriptLineId)) {
      fail('Bu sohbet yalnızca canlı mesaj geçmişi içeriyor. Mesajları korumak için yeni sohbet oluşturun.');
    }
    const departures = new Set();
    for (const event of parseScriptDetailed(scenario.text).events) {
      if (event.type === EventType.LEAVE) departures.add(event.who);
      if (event.type === EventType.ADD) departures.delete(event.who);
    }
    const missing = [...speakers].filter(name => !state.isSelf(name) && departures.has(name));
    if (missing.length) {
      fail(missing.join(', ') + ' gruptan ayrılmış. Önce katılma olayı ekleyin veya yeni sohbet oluşturun.');
    }
  }

  let createdId = null;
  let importedIds = new Set();
  function capture() {
    const patch = {};
    for (const name of names) if (Object.hasOwn(state.get('people'), name)) patch[name] = deepClone(state.get('people')[name]);
    if (!isNew) return { scenario: state.getScenario(), patch };
    const chat = createdId && state.get('conversations.items').find(item => item.id === createdId);
    return {
      chat: chat ? deepClone(chat) : null,
      patch,
      active: [...state.get('active')],
      mode: $('composerMode')?.value,
    };
  }

  function restore(snapshot) {
    // Normal user switches clear the history; this is an additional guard for
    // programmatic target changes.
    if (!isNew && state.get('conversations.activeId') !== originalId) return;
    if (isNew && state.get('conversations.activeId') !== (snapshot.chat ? originalId : createdId)) return;
    // Only the imported names, scenario, or newly created conversation are
    // restored. Unrelated settings and other conversations stay as they are.
    const people = { ...state.get('people') };
    for (const name of names) {
      if (Object.hasOwn(snapshot.patch, name)) people[name] = deepClone(snapshot.patch[name]);
      else delete people[name];
    }
    state.set('people', people, true);
    if (isNew) {
      if (snapshot.chat) {
        const items = state.ensureConversations().items;
        if (!items.some(item => item.id === createdId)) items.push(deepClone(snapshot.chat));
        state.selectConversation(createdId, true);
        state.set('group.avatarDataUrl', snapshot.chat.avatarDataUrl || null, true);
      } else {
        const original = state.get('conversations.items').find(item => item.id === originalId);
        const originalAvatar = original?.avatarDataUrl || null;
        state.removeConversation(createdId, true);
        state.selectConversation(originalId, true);
        // Selecting from a different fallback chat must not inherit its avatar.
        state.set('group.avatarDataUrl', originalAvatar, true);
      }
      state.set('active', new Set(snapshot.active), true);
      clearPlaybackQueue();
      refreshImport({ rebuild: true, mode: snapshot.mode });
    } else {
      const { text, ids, times, timings } = snapshot.scenario;
      state.setScenario(text, ids, true, times, null, timings);
      // If the user played the imported script before undo, remove only its
      // newly projected messages, not unrelated live messages.
      const allowed = new Set(ids);
      const old = state.get('messages');
      const filtered = old.filter(m => !importedIds.has(m.scriptLineId) || allowed.has(m.scriptLineId));
      if (filtered.length !== old.length) state.set('messages', filtered, true);
      for (const name of names) if (!Object.hasOwn(snapshot.patch, name)) state.get('active').delete(name);
      refreshImport({ rebuild: filtered.length !== old.length });
    }
  }

  const message = isNew ? input.messageCount + ' mesajla yeni sohbet oluşturuldu.'
    : input.messageCount + ' mesaj akışa eklendi. Önizlemeyi Oynat ile görüntüleyin.';
  runUndoable({
    message,
    capture,
    restore,
    action() {
      state.set('people', { ...state.get('people'), ...safePeople }, true);
      if (isNew) {
        const chat = state.addConversation({ title: titleText, script }, true);
        createdId = chat.id;
        // A blank avatar is intentional for a new conversation; the legacy
        // selection fallback must not copy the previous chat's custom avatar.
        state.set('group.avatarDataUrl', null, true);
        projectNewConversation();
        clearPlaybackQueue();
        refreshImport({ rebuild: true, mode: 'scenario' });
      } else {
        const before = new Set(state.getScenario().ids);
        appendScript(script);
        importedIds = new Set(state.getScenario().ids.filter(id => !before.has(id)));
        refreshImport();
      }
    },
  });
  const status = $('conversationEditStatus');
  if (status) status.textContent = message;
  return true;
}
