import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { state, StateManager } from '../js/state.js';
import { addLine, initScriptTools } from '../js/features/script-builder.js';
import { undoLast } from '../js/features/history.js';
import { loadScript } from '../js/features/player.js';
import { initInteractive, interactive, enableInteractiveMode, handleInteractiveInput } from '../js/features/interactive-engine.js';

const el = id => document.getElementById(id);
const markup = readFileSync('index.html', 'utf8');

describe('conversation scripts', () => {
  it('migrates an old shared script to the selected chat, retaining other messages', () => {
    const model = new StateManager();
    model.import({
      conversations: {
        activeId: 'b',
        items: [{ id: 'a', messages: [{ text: 'Geçmiş' }] }, { id: 'b' }],
      },
      player: { script: 'Me: Eski senaryo' },
    });
    expect(model.get('player.script')).toBe('Me: Eski senaryo');
    model.selectConversation('a');
    expect(model.get('player.script')).toBe('');
    expect(model.get('messages')[0].text).toBe('Geçmiş');
    model.selectConversation('b');
    expect(model.get('player.script')).toBe('Me: Eski senaryo');
  });

  it('round trips every script without duplicating the active script in saved projects', () => {
    const model = new StateManager();
    model.set('player.script', 'Me: İlk\n\n');
    const b = model.addConversation({ title: 'B', firstMessage: 'İkinci' });
    expect(model.get('player.script')).toBe('Me: İkinci');
    model.set('player.script', 'Me: Son sürüm');
    const json = JSON.stringify(model.export());
    expect(JSON.parse(json).player.script).toBe('Me: Son sürüm');
    expect(json.match(/Son sürüm/g)).toHaveLength(1);
    const copy = new StateManager();
    copy.import(JSON.parse(json));
    copy.selectConversation('default');
    expect(copy.get('player.script')).toBe('Me: İlk\n\n');
    copy.selectConversation(b.id);
    expect(copy.get('player.script')).toBe('Me: Son sürüm');
    copy.removeConversation(b.id);
    expect(copy.get('player.script')).toBe('Me: İlk\n\n');
    copy.removeConversation('default');
    expect(copy.get('player.script')).toBe('');
  });
});

describe('conversation editor isolation', () => {
  beforeEach(() => {
    state.reset();
    document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML;
    el('scriptBox').value = '';
    initScriptTools();
  });

  it('switches cards and text immediately, even before autosave, and prevents cross-chat undo', () => {
    el('scriptBox').value = 'Me: Henüz kaydedilmedi\n';
    el('scriptBox').dispatchEvent(new Event('input', { bubbles: true }));
    const other = state.addConversation({ title: 'Diğer' });
    expect(el('scriptBox').value).toBe('');
    expect(el('mobileScriptList').querySelectorAll('article')).toHaveLength(0);
    addLine('Me: Buradayım');
    state.selectConversation('default');
    expect(undoLast({ silent: true })).toBe(false);
    expect(el('scriptBox').value).toBe('Me: Henüz kaydedilmedi\n');
    expect(el('mobileScriptList').textContent).toContain('Henüz kaydedilmedi');
    state.selectConversation(other.id);
    expect(el('scriptBox').value).toBe('Me: Buradayım');
    expect(loadScript().events.map(event => event.text)).toEqual(['Buradayım']);
    expect(state.get('player.queueTarget')).toBe(other.id);
    state.removeConversation(other.id);
    expect(state.get('player.queue')).toEqual([]);
  });

  it('restores independent unfinished card edits and new messages without committing them', () => {
    addLine('Me: Önce');
    document.querySelector('.conversation-card-edit').click();
    el('mobileScriptMessage').value = 'Birinci taslak';
    const other = state.addConversation({ title: 'Diğer' });
    expect(el('mobileScriptComposer').hidden).toBe(true);
    el('mobileScriptAddBtn').click();
    el('mobileScriptSender').value = 'Diogenes';
    el('mobileScriptMessage').value = 'İkinci taslak';
    state.selectConversation('default');
    expect(el('mobileScriptMessage').value).toBe('Birinci taslak');
    expect(el('scriptBox').value).toBe('Me: Önce');
    el('mobileScriptSaveBtn').click();
    expect(el('scriptBox').value).toBe('Me: Birinci taslak');
    state.selectConversation(other.id);
    expect(el('mobileScriptMessage').value).toBe('İkinci taslak');
    expect(el('mobileScriptSender').value).toBe('Diogenes');
    expect(el('scriptBox').value).toBe('');
    state.removeConversation('default');
    expect(el('mobileScriptComposer').hidden).toBe(false);
    el('mobileScriptSaveBtn').click();
    expect(el('scriptBox').value).toBe('Diogenes: İkinci taslak');
  });

  it('does not wipe a chat without a script on preview or leak a deleted draft', () => {
    state.addMessage({ speaker: 'Me', text: 'Korunacak' });
    loadScript();
    expect(state.get('messages')[0].text).toBe('Korunacak');
    el('mobileScriptAddBtn').click();
    el('mobileScriptMessage').value = 'Silinecek';
    state.removeConversation('default');
    expect(el('mobileScriptComposer').hidden).toBe(true);
    el('mobileScriptAddBtn').click();
    expect(el('mobileScriptMessage').value).toBe('');
  });

  it('invalidates the paused queue when its script is edited', () => {
    addLine('Me: Önce');
    loadScript();
    expect(state.get('player.queue')).toHaveLength(1);
    addLine('Me: Sonra');
    expect(state.get('player.queue')).toEqual([]);
    expect(state.get('player.queueTarget')).toBeNull();
    expect(loadScript().events.map(event => event.text)).toEqual(['Önce', 'Sonra']);
  });

  it.each([100, 450])('isolates advanced scripts and cancels a reply after %i ms on chat switch', elapsed => {
    vi.useFakeTimers();
    try {
      initInteractive();
      const box = el('interactiveScriptBox');
      const source = '#destek\ntrigger: selam\n---\nDestek | Bekleyen cevap';
      box.value = source;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      expect(enableInteractiveMode()).toBe(true);
      handleInteractiveInput('selam');
      vi.advanceTimersByTime(elapsed);
      const other = state.addConversation({ title: 'İkinci' });
      expect(interactive.enabled).toBe(false);
      expect(box.value).toBe('');
      box.value = source.replace('Bekleyen cevap', 'Başka cevap');
      box.dispatchEvent(new Event('input', { bubbles: true }));
      expect(enableInteractiveMode()).toBe(true);
      vi.advanceTimersByTime(8000);
      expect(state.get('messages')).toEqual([]);
      state.import(JSON.parse(JSON.stringify(state.export())));
      expect(interactive.enabled).toBe(false);
      state.selectConversation('default');
      expect(box.value).toBe(source);
      state.selectConversation(other.id);
      expect(box.value).toContain('Başka cevap');
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

describe('authored silent interval', () => {
  beforeEach(() => {
    state.reset();
    document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML;
    el('scriptBox').value = '';
    initScriptTools();
  });

  it('can add and edit a compact wait card without a speaker', () => {
    el('mobileScriptAddBtn').click();
    el('conversationMessageType').value = 'wait';
    el('conversationMessageType').dispatchEvent(new Event('change', { bubbles: true }));
    expect(el('mobileScriptSender').closest('.form-group').hidden).toBe(true);
    el('conversationField_waitMs').value = '1000';
    el('mobileScriptSaveBtn').click();
    expect(el('scriptBox').value).toBe('@wait 1000');
    expect(el('mobileScriptList').querySelector('.is-compact-event').textContent).toContain('Bekleme · 1000 ms');
    el('mobileScriptList').querySelector('.conversation-card-edit').click();
    expect(el('conversationField_waitMs').value).toBe('1000');
    el('conversationField_waitMs').value = '3000';
    el('mobileScriptSaveBtn').click();
    expect(el('scriptBox').value).toBe('@wait 3000');
    expect(el('mobileScriptList').textContent).toContain('Bekleme · 3000 ms');
  });
});
