import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { state, StateManager } from '../js/state.js';
import { initScriptTools } from '../js/features/script-builder.js';
import { initPlayer, loadScript, play, pause } from '../js/features/player.js';
import { renderPeopleList } from '../js/features/people.js';
import { initMessageEditor } from '../js/phone/message-editor.js';
import { appendScenarioLine, editScenarioMessage, getScenarioEvents, moveScenarioMessage, setScenarioReaction } from '../js/features/scenario-edit.js';
import { undoLast, redoLast, clearHistory } from '../js/features/history.js';
import { messageReference } from '../js/features/script-identity.js';
import { parseScriptDetailed } from '../js/features/script-parser.js';
import { regenerateMessageTimes, buildMessageRow } from '../js/phone/messages.js';

const html = readFileSync('index.html', 'utf8');
const el = id => document.getElementById(id);
const row = id => document.querySelector('#chatBody [data-script-line-id="' + id + '"]');
const dialog = () => document.querySelector('.message-edit-modal');
const action = label => [...dialog().querySelectorAll('button')].find(b => b.textContent.trim() === label);
function pick(who) {
  el('composerSender').value = who;
  el('composerSender').dispatchEvent(new Event('change', { bubbles: true }));
}
function send(who, text) {
  pick(who); el('liveInput').value = text; el('mainActionBtn').click();
  return getScenarioEvents().filter(e => e.type === 'msg').at(-1).scriptLineId;
}
function open(id) {
  row(id).querySelector('.msg-bubble').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(dialog()).not.toBeNull();
}
async function click(label) {
  action(label).click();
  await vi.advanceTimersByTimeAsync(200);
}

describe('Faz 66: message actions and speaker palette', () => {
  beforeEach(() => {
    pause(); state.reset(); clearHistory();
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    el('scriptBox').value = '';
    initScriptTools(); initPlayer(); initMessageEditor(); renderPeopleList();
    vi.useFakeTimers();
  });
  afterEach(() => { pause(); vi.clearAllTimers(); vi.useRealTimers(); });

  it('switches with avatar chips without blurring the composer, and finds additional people', () => {
    el('liveInput').focus();
    el('liveInput').value = 'Yarım taslak';
    const chip = [...el('recentSpeakers').children].find(b => b.dataset.speaker === 'Nietzsche');
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    chip.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    chip.click();
    expect(document.activeElement).toBe(el('liveInput'));
    expect(el('liveInput').value).toBe('Yarım taslak');
    expect(el('manualSender').value).toBe('Nietzsche');
    expect(el('recentSpeakers').querySelector('[aria-pressed=true]').dataset.speaker).toBe('Nietzsche');
    state.set('people', { ...state.get('people'), 'Yeni Kişi': { avatar: '' } });
    renderPeopleList();
    el('searchSpeakers').click();
    el('speakerSearchInput').value = 'yeni';
    el('speakerSearchInput').dispatchEvent(new Event('input'));
    expect(el('speakerSearchResults').children).toHaveLength(1);
    el('speakerSearchResults').firstElementChild.click();
    expect(el('composerSender').value).toBe('Yeni Kişi');
    expect(el('speakerSearchPanel').hidden).toBe(true);
    expect(el('liveInput').value).toBe('Yarım taslak');
  });

  it('opens secondary writing tools without losing the draft and keeps search mutually exclusive', () => {
    const more = el('composerMore'), tools = more.closest('.scenario-composer-tools');
    el('liveInput').focus();
    el('liveInput').value = 'Taslak';
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    more.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    more.click();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(tools.classList.contains('options-open')).toBe(true);
    expect(document.activeElement).toBe(el('liveInput'));
    el('composerMode').value = 'live';
    el('composerMode').dispatchEvent(new Event('change'));
    expect(more.dataset.mode).toBe('live');
    expect(more.textContent).toBe('Canlı');
    el('searchSpeakers').click();
    expect(el('speakerSearchPanel').hidden).toBe(false);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    expect(el('speakerSearchPanel').hidden).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    el('composerOptions').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tools.classList.contains('options-open')).toBe(false);
    expect(el('liveInput').value).toBe('Taslak');
  });

  it('hides authoring tools during timed playback without changing the draft or selected speaker', async () => {
    send('Nietzsche', 'Bir');
    el('liveInput').value = 'Taslak';
    const phone = el('chatBody').closest('.phone');
    el('composerMore').click();
    loadScript();
    expect(play()).toBe(true);
    expect(phone.classList.contains('scenario-preview-playing')).toBe(true);
    expect(el('composerMore').getAttribute('aria-expanded')).toBe('false');
    pause();
    expect(phone.classList.contains('scenario-preview-playing')).toBe(false);
    expect(el('liveInput').value).toBe('Taslak');
    expect(el('composerSender').value).toBe('Nietzsche');
    expect(play()).toBe(true);
    await vi.advanceTimersByTimeAsync(30000);
    expect(phone.classList.contains('scenario-preview-playing')).toBe(false);
    el('composerMore').click();
    document.dispatchEvent(new CustomEvent('recording:change', { detail: { active: true } }));
    expect(el('composerMore').getAttribute('aria-expanded')).toBe('false');
  });

  it('targets the intended duplicate reply and reaction through insert, edit, undo, save and replay', async () => {
    send('Aristoteles', 'İlk');
    const target = send('Nietzsche', 'Aynı');
    const duplicate = send('Nietzsche', 'Aynı');
    open(target); await click('Yanıtla');
    expect(el('composerReplyDraft').hidden).toBe(false);
    const reply = send('Kant', 'Cevap');
    expect(el('composerReplyDraft').hidden).toBe(true);
    expect(getScenarioEvents().find(e => e.scriptLineId === reply).replyTo).toBe(messageReference(target));
    open(target);
    dialog().querySelector('.msg-reaction-person').value = 'Kant';
    dialog().querySelector('.msg-reaction-emoji').value = '😂';
    await click('Tepki uygula');
    expect(state.get('messages').find(m => m.scriptLineId === target).reactions).toEqual([{ who: 'Kant', emoji: '😂' }]);
    expect(state.get('messages').find(m => m.scriptLineId === duplicate).reactions).toEqual([]);
    const before = state.getScenario();
    appendScenarioLine('Aristoteles: Araya', 0);
    expect(row(reply).querySelector('.msg-reply-snippet').textContent).toBe('Aynı');
    el('composerUndo').click();
    expect(state.getScenario()).toEqual(before);
    open(target);
    dialog().querySelector('.msg-edit-text').value = 'Değişti';
    dialog().querySelector('.msg-edit-speaker').value = 'Diogenes';
    dialog().querySelector('.msg-edit-time').value = '17:42';
    await click('Kaydet');
    expect(row(reply).querySelector('.msg-reply-snippet').textContent).toBe('Değişti');
    expect(row(reply).querySelector('.msg-reply-name').textContent).toBe('Diogenes');
    expect(row(target).dataset.time).toBe('17:42');
    regenerateMessageTimes();
    expect(row(target).dataset.time).toBe('17:42');
    expect(state.get('messages').find(m => m.scriptLineId === target).reactions[0].emoji).toBe('😂');
    const edited = state.getScenario();
    const data = JSON.parse(JSON.stringify(state.export()));
    const copy = new StateManager(); copy.import(data);
    expect(copy.getScenario()).toEqual(edited);
    state.import(data);
    for (let i = 0; i < 2; i++) {
      loadScript(); play(); await vi.advanceTimersByTimeAsync(60000);
      expect(row(target).dataset.time).toBe('17:42');
      expect(row(reply).querySelector('.msg-reply-snippet').textContent).toBe('Değişti');
      expect(state.get('messages').find(m => m.scriptLineId === target).reactions).toEqual([{ who: 'Kant', emoji: '😂' }]);
      expect(state.getScenario()).toEqual(edited);
    }
  });

  it('handles deletion with an explicit broken-reference warning and undo', async () => {
    const target = send('Nietzsche', 'Hedef');
    open(target); await click('Yanıtla');
    const reply = send('Kant', 'Yanıt');
    setScenarioReaction(target, 'Kant', '👍');
    const before = state.getScenario();
    open(target); await click('Sil');
    expect(row(target)).toBeNull();
    expect(row(reply).querySelector('.msg-reply-name').textContent).toBe('Hedef mesaj bulunamadı');
    const s = state.getScenario();
    expect(parseScriptDetailed(s.text, s.ids, s.times).issues.filter(i => i.code === 'missing_message_target')).toHaveLength(2);
    undoLast({ silent: true });
    expect(state.getScenario()).toEqual(before);
    expect(row(reply).querySelector('.msg-reply-snippet').textContent).toBe('Hedef');
    redoLast({ silent: true }); expect(row(target)).toBeNull();
  });

  it('persists timestamps, validates edits and supports message movement and reaction removal', async () => {
    const first = send('Aristoteles', 'Bir');
    const second = send('Nietzsche', 'İki');
    const before = state.getScenario();
    open(second);
    dialog().querySelector('.msg-edit-time').value = '28:90';
    await click('Kaydet');
    expect(dialog().querySelector('.msg-edit-error').textContent).toContain('23:59');
    expect(state.getScenario()).toEqual(before);
    dialog().querySelector('.msg-edit-time').value = '8:01';
    await click('Kaydet');
    expect(state.getScenario().times[second]).toBe('08:01');
    expect(moveScenarioMessage(second, -1)).toBe(true);
    expect(state.get('messages').map(m => m.scriptLineId)).toEqual([second, first]);
    expect(row(second).dataset.time).toBe('08:01');
    setScenarioReaction(second, 'Kant', '❤️');
    setScenarioReaction(second, 'Kant', '😮');
    expect(state.get('messages')[0].reactions).toEqual([{ who: 'Kant', emoji: '😮' }]);
    setScenarioReaction(second, 'Kant', '');
    expect(state.get('messages')[0].reactions).toEqual([]);
    undoLast({ silent: true }); expect(state.get('messages')[0].reactions[0].emoji).toBe('😮');
    editScenarioMessage(second, { speaker: 'Nietzsche', text: 'İki', time: '' });
    expect(state.getScenario().times[second]).toBeUndefined();
  });

  it('maintains stable references when a target is moved past its reply and reaction', async () => {
    const target = send('Nietzsche', 'Hedef');
    open(target); await click('Yanıtla');
    const reply = send('Kant', 'Yanıt');
    setScenarioReaction(target, 'Kant', '👍');
    expect(moveScenarioMessage(target, 1)).toBe(true);
    expect(state.get('messages').map(m => m.scriptLineId)).toEqual([reply, target]);
    expect(row(reply).querySelector('.msg-reply-snippet').textContent).toBe('Hedef');
    expect(state.get('messages').find(m => m.scriptLineId === target).reactions[0].emoji).toBe('👍');
    loadScript(); play(); await vi.advanceTimersByTimeAsync(60000);
    expect(row(reply).querySelector('.msg-reply-snippet').textContent).toBe('Hedef');
    expect(state.get('messages').find(m => m.scriptLineId === target).reactions[0].emoji).toBe('👍');
  });

  it('binds existing text-based reply and reaction before editing their target', () => {
    state.set('player.script', 'Nietzsche: Hedef\nKant > Hedef: Yanıt\n@reaction Kant 😂 Hedef');
    const target = state.getScenario().ids[0];
    expect(editScenarioMessage(target, { speaker: 'Nietzsche', text: 'Değişti', time: '12:10' })).toBe(true);
    const events = getScenarioEvents();
    expect(events[1].replyTo).toBe(messageReference(target));
    expect(events[2].target).toBe(messageReference(target));
    expect(row(events[1].scriptLineId).querySelector('.msg-reply-snippet').textContent).toBe('Değişti');
    setScenarioReaction(target, 'Kant', '');
    expect(state.get('messages').find(m => m.scriptLineId === target).reactions).toEqual([]);
  });

  it('keeps legacy sender-based replies tied to their earlier message after re-render', () => {
    state.setScenario('Nietzsche: Önce\nKant > Nietzsche: Yanıt\nNietzsche: Sonra', null, false, null, { preview: true });
    const reply = state.get('messages').find(m => m.speaker === 'Kant');
    expect(buildMessageRow(reply).querySelector('.msg-reply-snippet').textContent).toBe('Önce');
  });

  it('cancels the reply draft when switching chats or modes', async () => {
    const target = send('Nietzsche', 'Hedef');
    open(target); await click('Yanıtla');
    state.addConversation({ title: 'B' });
    expect(el('composerReplyDraft').hidden).toBe(true);
    const b = send('Kant', 'Bağımsız');
    expect(getScenarioEvents().find(e => e.scriptLineId === b).replyTo).toBeUndefined();
    state.selectConversation('default'); 
    // Render the authored messages anew after switching without leaking B's draft.
    send('Kant', 'Bir daha');
    open(target); await click('Yanıtla');
    el('composerMode').value = 'live';
    el('composerMode').dispatchEvent(new Event('change'));
    expect(el('composerReplyDraft').hidden).toBe(true);
  });
});
