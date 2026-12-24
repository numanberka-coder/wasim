import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { state, StateManager } from '../js/state.js';
import { applyTextImport } from '../js/features/text-import-transaction.js';
import { parseTextImport, buildTextImport } from '../js/features/text-import.js';
import { clearHistory, getHistoryStatus, undoLast, redoLast } from '../js/features/history.js';
import { commitScript } from '../js/features/scenario-edit.js';
import { initScriptTools } from '../js/features/script-builder.js';
import { initPlayer, loadScript, play, pause, clearPlaybackQueue } from '../js/features/player.js';
import { enableInteractiveMode, disableInteractiveMode } from '../js/features/interactive-engine.js';

const markup = readFileSync('index.html', 'utf8');
const el = id => document.getElementById(id);
const clone = data => JSON.parse(JSON.stringify(data));
const fullProject = () => clone(state.export());
const people = () => clone(state.get('people'));
const conversation = id => clone(state.get('conversations.items').find(item => item.id === id));

function builtInput(text, destination = 'append', { title = 'Yeni konuşma' } = {}) {
  const model = { people: state.get('people'), selfName: state.get('selfName') };
  const preview = parseTextImport(text, model);
  const rowActions = Object.fromEntries(preview.rows.filter(row => row.kind !== 'message').map(row => [row.id, 'skip']));
  const result = buildTextImport(preview, { ...model, rowActions });
  expect(result.errors).toEqual([]);
  return { ...result, destination, title };
}

describe('Faz 74 — toplu aktarım işlemi', () => {
  beforeEach(() => {
    pause();
    state.reset();
    clearHistory();
    document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML;
    el('scriptBox').value = '';
    initScriptTools();
    initPlayer();
    vi.useFakeTimers();
  });
  afterEach(() => {
    disableInteractiveMode({ silent: true });
    clearPlaybackQueue();
    clearHistory();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('appends 20 physical rows (19 messages), preserves old flow/history/people and undoes as one operation', () => {
    state.setScenario('Me: Önce\n@wait 1000\nNietzsche: Aynı\nNietzsche: Aynı\n');
    const initial = state.getScenario();
    state.setScenario(initial.text, initial.ids, false, { [initial.ids[0]]: '08:14' }, null,
      { [initial.ids[1]]: { durationMs: 1400 }, [initial.ids[2]]: { gapBeforeMs: 300 } });
    state.set('player.interactiveScript', '#hello\ntrigger: selam\n---\nMe: Selam');
    state.addMessage({ speaker: 'Me', text: 'Önce', time: '08:14', scriptLineId: initial.ids[0] });
    state.addMessage({ speaker: 'Me', text: 'Canlı kayıt', time: '08:15' });
    const other = state.addConversation({ title: 'Korunan sohbet', script: 'Me: Yan sohbet' });
    const oldOther = conversation(other.id);
    state.selectConversation('default');
    const before = state.getScenario(), beforePeople = people(), beforeMessages = clone(state.get('messages'));
    const lines = Array.from({ length: 19 }, (_, i) => ['Nietzsche', 'Yeni Ayşe', 'Yeni Deniz', 'Me'][i % 4] + ': Satır ' + (i + 1));
    lines.splice(9, 0, 'Bu satır belirsiz');
    const input = builtInput(lines.join('\n'));
    expect(input.messageCount).toBe(19);
    expect(input.skippedCount).toBe(1);
    expect(Object.keys(input.newPeople)).toEqual(['Yeni Ayşe', 'Yeni Deniz']);
    expect(applyTextImport(input, { expectedConversationId: 'default' })).toBe(true);
    const after = state.getScenario();
    expect(after.text).toBe(before.text + '\n' + input.script);
    expect(after.ids.slice(0, before.ids.length)).toEqual(before.ids);
    expect(new Set(after.ids).size).toBe(after.ids.length);
    expect(after.times).toEqual(before.times);
    expect(after.timings).toEqual(before.timings);
    expect(people()).toEqual({ ...beforePeople, ...input.newPeople });
    expect(state.get('messages')).toEqual(beforeMessages);
    expect(state.get('player.interactiveScript')).toContain('#hello');
    expect(conversation(other.id)).toEqual(oldOther);
    expect(el('scriptBox').value).toBe(after.text);
    expect(el('conversationEditStatus').textContent).toContain('19 mesaj');
    expect(getHistoryStatus()).toEqual({ canUndo: true, canRedo: false });
    // Unrelated appearance edits after import are not rewound by this undo.
    state.set('settings.chatFontSize', 18);
    expect(undoLast({ silent: true })).toBe(true);
    expect(state.getScenario()).toEqual(before);
    expect(state.get('messages')).toEqual(beforeMessages);
    expect(people()).toEqual(beforePeople);
    expect(state.get('settings.chatFontSize')).toBe(18);
    expect(getHistoryStatus()).toEqual({ canUndo: false, canRedo: true });
    expect(redoLast({ silent: true })).toBe(true);
    expect(state.getScenario()).toEqual(after);
    expect(state.get('messages')).toEqual(beforeMessages);
    expect(people()).toEqual({ ...beforePeople, ...input.newPeople });
    const copy = new StateManager();
    copy.import(fullProject());
    expect(copy.getScenario()).toEqual(after);
    expect(copy.get('people')).toEqual(people());
    expect(copy.get('messages')).toEqual(beforeMessages);
  });

  it('creates a separate visible conversation; keeps the old chat and supports stable undo/redo', () => {
    state.setScenario('Me: Eski sohbet');
    state.set('player.interactiveScript', '#eski\ntrigger: a\n---\nMe: b');
    state.set('group.avatarDataUrl', 'data:image/png;base64,AAAA');
    state.addMessage({ speaker: 'Me', text: 'Eski canlı mesaj', time: '10:00' });
    const original = conversation('default');
    const originalPeople = people();
    el('composerMode').value = 'live';
    // A previous edit and a subsequent edit are both still undoable/redoable.
    commitScript('Me: Düzenlenmiş eski sohbet');
    const oldAfterEdit = conversation('default');
    const input = builtInput('Ada: Merhaba\nMe: Selam\nAda: Nasılsın?', 'new');
    state.set('messageTimes.baseTime', '12:00');
    expect(applyTextImport(input)).toBe(true);
    const newId = state.get('conversations.activeId');
    expect(newId).not.toBe('default');
    const after = state.getScenario(), created = conversation(newId);
    expect(created.title).toBe(input.title);
    expect(created.avatarDataUrl).toBeNull();
    expect(state.get('player.interactiveScript')).toBe('');
    expect(state.get('messages').map(m => m.scriptLineId)).toEqual(after.ids);
    expect(state.get('messages').map(m => m.text)).toEqual(['Merhaba', 'Selam', 'Nasılsın?']);
    expect(state.get('messages').map(m => m.time)).toEqual(['12:00', '12:01', '12:02']);
    expect(el('composerMode').value).toBe('scenario');
    expect(el('headerTitle').textContent).toBe(input.title);
    expect(conversation('default')).toEqual(oldAfterEdit);
    const expectedPeople = { ...originalPeople, ...input.newPeople };
    expect(people()).toEqual(expectedPeople);
    commitScript(after.text + '\nMe: Sonradan düzenleme');
    const withEdit = state.getScenario();
    expect(undoLast({ silent: true })).toBe(true); // subsequent edit
    expect(state.getScenario()).toEqual(after);
    expect(undoLast({ silent: true })).toBe(true); // import
    expect(state.get('conversations.activeId')).toBe('default');
    expect(state.get('conversations.items')).toHaveLength(1);
    expect(conversation('default')).toEqual(oldAfterEdit);
    expect(people()).toEqual(originalPeople);
    expect(el('composerMode').value).toBe('live');
    expect(undoLast({ silent: true })).toBe(true); // old edit
    expect(state.getScenario().text).toBe(original.script);
    expect(redoLast({ silent: true })).toBe(true);
    expect(redoLast({ silent: true })).toBe(true); // import with same identity
    expect(state.get('conversations.activeId')).toBe(newId);
    expect(state.getScenario()).toEqual(after);
    expect(conversation(newId)).toEqual(created);
    expect(people()).toEqual(expectedPeople);
    expect(redoLast({ silent: true })).toBe(true); // newer edit
    expect(state.getScenario()).toEqual(withEdit);
  });

  it('restores a non-last active chat without inheriting the adjacent chat avatar', () => {
    // The legacy selector's fallback may reuse a previous custom avatar.
    // Undoing a new chat import must retain the original intentionally blank
    // avatar even when its adjacent chat has its own photo.
    const other = state.addConversation({ title: 'Diğer', script: 'Me: Diğer', avatarDataUrl: 'data:image/png;base64,AAAA' });
    state.selectConversation('default');
    state.set('group.avatarDataUrl', null, true);
    const before = conversation('default'), otherBefore = conversation(other.id);
    applyTextImport(builtInput('Me: Yeni', 'new'));
    expect(undoLast({ silent: true })).toBe(true);
    expect(state.get('conversations.activeId')).toBe('default');
    expect(conversation('default')).toEqual(before);
    expect(conversation(other.id)).toEqual(otherBefore);
    expect(state.get('group.avatarDataUrl')).toBeNull();
  });

  it('removes only projected imported messages on undo after playback', async () => {
    state.setScenario('Me: Eski');
    const before = state.getScenario();
    const input = builtInput('Ada: Yeni\nMe: Cevap');
    applyTextImport(input);
    const after = state.getScenario();
    loadScript(); play();
    await vi.advanceTimersByTimeAsync(30000);
    expect(state.get('messages').map(message => message.scriptLineId)).toEqual(after.ids);
    state.addMessage({ speaker: 'Me', text: 'Bağımsız canlı mesaj', time: '09:15' });
    undoLast({ silent: true });
    expect(state.getScenario()).toEqual(before);
    expect(state.get('messages').map(message => message.text)).toEqual(['Eski', 'Bağımsız canlı mesaj']);
    expect(people()).not.toHaveProperty('Ada');
    redoLast({ silent: true });
    expect(state.getScenario()).toEqual(after);
    expect(state.get('messages').map(message => message.text)).toEqual(['Eski', 'Bağımsız canlı mesaj']);
  });

  it('rejects malformed input, target changes, duplicates, command injection, and a departed sender without mutation', () => {
    state.setScenario('Me: Eski\n@leave Nietzsche');
    const before = fullProject();
    const valid = builtInput('Ada: Merhaba');
    const cases = [
      () => applyTextImport(valid, { expectedConversationId: 'missing' }),
      () => applyTextImport({ ...valid, messageCount: 2 }),
      () => applyTextImport({ ...valid, script: '@wait 1000' }),
      () => applyTextImport({ ...valid, script: 'Ada > Me: Merhaba' }),
      () => applyTextImport({ ...valid, newPeople: { Ada: { avatar: 'https://example.invalid/image', color: '#112233' } } }),
      () => applyTextImport({ ...valid, newPeople: { ...valid.newPeople, NIETZSCHE: { avatar: '', color: '#112233' } } }),
      () => applyTextImport({ ...valid, newPeople: JSON.parse('{"__proto__":{"avatar":"","color":"#112233"}}') }),
      () => applyTextImport({ ...valid, script: 'Tanımsız: Merhaba', newPeople: {} }),
      () => applyTextImport({ ...valid, title: '', destination: 'new' }),
      () => applyTextImport(builtInput('Nietzsche: Geri döndüm')),
    ];
    for (const apply of cases) {
      expect(apply).toThrow();
      expect(fullProject()).toEqual(before);
      expect(getHistoryStatus()).toEqual({ canUndo: false, canRedo: false });
    }
    expect(applyTextImport(builtInput('Nietzsche: Ayrı sohbet', 'new'))).toBe(true);
    expect(state.get('messages')).toHaveLength(1);
  });

  it('protects history-only chats and active normal or interactive playback', () => {
    state.addMessage({ speaker: 'Me', text: 'Eski canlı kayıt' });
    const before = fullProject();
    const valid = builtInput('Ada: Merhaba');
    expect(() => applyTextImport(valid)).toThrow(/canlı mesaj geçmişi/);
    expect(fullProject()).toEqual(before);
    state.setScenario('Me: Oynat\n@wait 3000\nNietzsche: Tamam');
    loadScript(); play();
    expect(() => applyTextImport(valid)).toThrow(/durdurun/);
    pause();
    expect(enableInteractiveMode('#demo\ntrigger: merhaba\n---\nMe: Cevap')).toBe(true);
    expect(() => applyTextImport(valid)).toThrow(/interaktif/);
  });
});
