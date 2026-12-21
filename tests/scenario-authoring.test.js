import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { StateManager, state } from '../js/state.js';
import { initScriptTools } from '../js/features/script-builder.js';
import { initPlayer, loadScript, play, pause, sendLiveMediaFile } from '../js/features/player.js';
import { renderPeopleList } from '../js/features/people.js';
import { clearHistory, undoLast, redoLast } from '../js/features/history.js';
import { enableInteractiveMode, disableInteractiveMode } from '../js/features/interactive-engine.js';

const el = id => document.getElementById(id);
const markup = readFileSync('index.html', 'utf8');
function send(text, sender = state.get('selfName')) {
  el('composerSender').value = sender;
  el('composerSender').dispatchEvent(new Event('change'));
  el('liveInput').value = text;
  el('mainActionBtn').click();
}
function mode(value) {
  el('composerMode').value = value;
  el('composerMode').dispatchEvent(new Event('change'));
}

describe('Faz 65: phone composition and canonical scenarios', () => {
  beforeEach(() => {
    pause();
    state.reset();
    clearHistory();
    document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML;
    el('scriptBox').value = '';
    initScriptTools();
    initPlayer();
    renderPeopleList();
    vi.useFakeTimers();
  });
  afterEach(() => {
    disableInteractiveMode({ silent: true });
    pause();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('writes into one conversation, reloads JSON and replays twice without duplicates', async () => {
    send('Bir', 'Aristoteles');
    send('İki', 'Nietzsche');
    send('Üç', 'Diogenes');
    const scenario = state.getScenario();
    expect(scenario.text).toBe('Aristoteles: Bir\nNietzsche: İki\nDiogenes: Üç');
    expect(el('scriptBox').value).toBe(scenario.text);
    expect(state.get('messages').map(m => m.text)).toEqual(['Bir', 'İki', 'Üç']);
    expect(state.get('messages').map(m => m.scriptLineId)).toEqual(scenario.ids);
    expect(document.querySelectorAll('#chatBody [data-script-line-id]')).toHaveLength(3);
    const other = state.addConversation({ title: 'B' });
    expect(state.get('player.script')).toBe('');
    expect(state.get('messages')).toHaveLength(0);
    state.selectConversation('default');
    state.import(JSON.parse(JSON.stringify(state.export())));
    expect(state.getScenario()).toEqual(scenario);
    for (let i = 0; i < 2; i++) {
      loadScript(); play();
      await vi.advanceTimersByTimeAsync(30000);
      expect(state.get('messages').map(m => m.scriptLineId)).toEqual(scenario.ids);
      expect(state.getScenario()).toEqual(scenario);
    }
    mode('live');
    send('Dördüncü', state.get('selfName'));
    expect(state.get('messages').map(m => m.text)).toEqual(['Bir', 'İki', 'Üç', 'Dördüncü']);
    expect(state.getScenario()).toEqual(scenario);
    state.selectConversation(other.id);
    expect(state.get('player.script')).toBe('');
  });

  it('shares edit history and moves the identity of duplicate cards', () => {
    send('Aynı', 'Aristoteles');
    send('Aynı', 'Aristoteles');
    const before = state.getScenario();
    expect(new Set(before.ids).size).toBe(2);
    el('mobileScriptReorderBtn').click();
    document.querySelector('[aria-label="Satır 2 yukarı taşı"]').click();
    expect(state.getScenario().ids).toEqual([...before.ids].reverse());
    expect(state.get('messages').map(m => m.scriptLineId)).toEqual([...before.ids].reverse());
    undoLast({ silent: true }); expect(state.getScenario()).toEqual(before);
    redoLast({ silent: true }); expect(state.getScenario().ids).toEqual([...before.ids].reverse());
    el('mobileScriptReorderBtn').click();
    document.querySelector('[aria-label="Satır 1 düzenle"]').click();
    el('mobileScriptMessage').value = 'Değişti';
    el('mobileScriptSaveBtn').click();
    expect(state.getScenario().ids).toEqual([...before.ids].reverse());
    expect(state.get('messages')[0].text).toBe('Değişti');
  });

  it('authors voice and image commands instead of losing attachments on replay', async () => {
    send('Metin');
    el('liveInput').value = '';
    el('mainActionBtn').click();
    expect(state.get('messages').at(-1).kind).toBe('voice');
    const image = new File(['abc'], 'image.png', { type: 'image/png' });
    el('liveInput').value = 'Fotoğraf';
    // FileReader uses an asynchronous native event; use real timers for the read.
    vi.useRealTimers();
    await sendLiveMediaFile(image);
    vi.useFakeTimers();
    const scenario = state.getScenario();
    expect(scenario.text).toContain('@voice ');
    expect(scenario.text).toContain('@photo ');
    expect(state.get('messages').at(-1)).toMatchObject({ kind: 'photo', text: 'Fotoğraf', scriptLineId: scenario.ids[2] });
    loadScript(); play();
    await vi.advanceTimersByTimeAsync(30000);
    expect(state.get('messages').map(m => m.scriptLineId)).toEqual(scenario.ids);
  });

  it('does not write interactive user input or player responses to scenario', async () => {
    send('Senaryo');
    const before = state.getScenario();
    expect(enableInteractiveMode('#demo\ntrigger: merhaba\n---\nDiogenes: Cevap')).toBe(true);
    expect(el('composerMode').value).toBe('live');
    send('merhaba');
    await vi.advanceTimersByTimeAsync(30000);
    expect(state.getScenario()).toEqual(before);
  });

  it('does not overwrite old history-only chats or send while playing', () => {
    state.addMessage({ speaker: state.get('selfName'), text: 'Eski kayıt' });
    send('Yeni');
    expect(state.get('player.script')).toBe('');
    expect(state.get('messages')[0].text).toBe('Eski kayıt');
    expect(el('liveInput').value).toBe('Yeni');
    state.set('player.script', 'Aristoteles: Önce');
    loadScript(); play();
    send('Taslak');
    expect(state.get('player.script')).toBe('Aristoteles: Önce');
    expect(el('liveInput').value).toBe('Taslak');
  });

  it('retains identity in old and current JSON, including the single default conversation', () => {
    const model = new StateManager();
    model.import({ player: { script: 'Me: Eski\n@typing Ali 800\nAli: Merhaba' } });
    const first = model.getScenario();
    expect(first.ids).toHaveLength(3);
    const copy = new StateManager();
    copy.import(JSON.parse(JSON.stringify(model.export())));
    expect(copy.getScenario()).toEqual(first);
    copy.set('player.script', 'Me: Düzenlendi\n@typing Ali 800\nAli: Merhaba');
    expect(copy.getScenario().ids).toEqual(first.ids);
    copy.set('player.script', 'Me: Düzenlendi\nAli: Yeni\n@typing Ali 800\nAli: Merhaba');
    expect(copy.getScenario().ids.filter(id => first.ids.includes(id))).toEqual(first.ids);
  });
});
