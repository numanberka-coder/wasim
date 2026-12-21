import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, initScriptTools } from '../js/features/script-builder.js';
import { undoLast } from '../js/features/history.js';
import { state } from '../js/state.js';

function mountScriptEditor(script = '') {
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.body.innerHTML = parsed.body.innerHTML;
  const box = document.querySelector('#scriptBox');
  box.value = script;
  state.set('player.script', script);
  initScriptTools();
  return box;
}

describe('Faz 58 mobile script flow', () => {
  beforeEach(() => {
    state.reset();
  });

  it('projects physical script lines into message cards without changing the script format', () => {
    const source = 'Aristoteles: Merhaba\n\n@typing Diogenes 800\nDiogenes: Selam';
    const box = mountScriptEditor(source);
    const cards = [...document.querySelectorAll('.mobile-script-card')];

    expect(cards).toHaveLength(3);
    expect(cards.map((card) => Number(card.querySelector('.mobile-script-line-number').textContent))).toEqual([1, 3, 4]);
    expect(document.querySelector('[aria-label="Satır 3 düzenle"]')).not.toBeNull();
    expect(box.value).toBe(source);
    expect(state.get('player.script')).toBe(source);
  });

  it('renders membership, writing and status events as compact, accessible rows', () => {
    const source = '@add Aristoteles\n@typing Aristoteles 1200\nAristoteles: Merhaba\n@leave Aristoteles\n@system Grup değişti\n@read';
    const box = mountScriptEditor(source);
    const cards = [...document.querySelectorAll('.mobile-script-card')];
    const compact = cards.filter(card => card.classList.contains('is-compact-event'));
    expect(compact.map(card => card.querySelector('.mobile-script-message').textContent)).toEqual([
      'Aristoteles katılır', 'Aristoteles yazıyor · 1200 ms', 'Aristoteles ayrılır',
      'Sistem · Grup değişti', 'Teslim durumu · Okundu',
    ]);
    expect(cards[2].querySelector('.mobile-script-sender').textContent).toBe('Aristoteles');
    expect(compact.every(card => !card.querySelector('.mobile-script-sender'))).toBe(true);
    const writing = compact[1].querySelector('button[aria-label="Satır 2 düzenle"]');
    expect(document.getElementById(writing.getAttribute('aria-describedby')).textContent).toBe('Aristoteles yazıyor · 1200 ms');
    writing.click();
    expect(document.querySelector('#conversationMessageType').value).toBe('typing');
    expect(document.querySelector('#conversationField_typingMs').value).toBe('1200');
    document.querySelector('#mobileScriptCancelBtn').click();

    const id = cards[1].dataset.scriptLineId;
    document.querySelector('#mobileScriptReorderBtn').click();
    document.querySelector('button[aria-label="Satır 2 yukarı taşı"]').click();
    expect(box.value.startsWith('@typing Aristoteles 1200\n@add Aristoteles')).toBe(true);
    expect(document.querySelector('.mobile-script-card').dataset.scriptLineId).toBe(id);
    expect(document.querySelector('.mobile-script-card').classList.contains('is-compact-event')).toBe(true);
  });

  it('keeps actual validated writing defaults and issue explanations visible', () => {
    mountScriptEditor('@typing Nietzsche invalid\n@add');
    const warning = document.querySelector('.mobile-script-card.has-warning');
    expect(warning.classList.contains('is-compact-event')).toBe(true);
    expect(warning.querySelector('.mobile-script-message').textContent).toBe('Nietzsche yazıyor · 800 ms');
    expect(warning.querySelector('.mobile-script-card-issue').textContent).toContain('800ms');
    expect(document.querySelector('.mobile-script-card.has-error').classList.contains('is-compact-event')).toBe(false);
    expect(document.getElementById('mobileScriptFlowSummary').textContent).toContain('2 geri bildirim');
    expect(document.getElementById('mobileScriptPlaybackStatus').textContent).toBe('');
  });

  it('adds and edits normal messages through the person picker', () => {
    const box = mountScriptEditor('Aristoteles: İlk mesaj');
    document.querySelector('#mobileScriptAddBtn').click();
    const sender = document.querySelector('#mobileScriptSender');
    const message = document.querySelector('#mobileScriptMessage');
    expect([...sender.options].map((option) => option.value)).toContain('Diogenes');

    sender.value = 'Diogenes';
    message.value = 'Yeni mesaj';
    document.querySelector('#mobileScriptSaveBtn').click();
    expect(box.value).toBe('Aristoteles: İlk mesaj\nDiogenes: Yeni mesaj');

    document.querySelectorAll('.mobile-script-card')[1].querySelector('button[aria-label="Satır 2 düzenle"]').click();
    message.value = 'Düzeltilmiş mesaj';
    document.querySelector('#mobileScriptSaveBtn').click();
    expect(box.value).toContain('Diogenes: Düzeltilmiş mesaj');
    expect(state.get('player.script')).toBe(box.value);
  });

  it('makes deletion undoable and restores both state and cards', () => {
    const box = mountScriptEditor('Aristoteles: Bir\nDiogenes: İki');
    document.querySelector('button[aria-label="Satır 1 sil"]').click();
    expect(box.value).toBe('Diogenes: İki');
    expect(document.querySelectorAll('.mobile-script-card')).toHaveLength(1);

    expect(undoLast()).toBe(true);
    expect(box.value).toBe('Aristoteles: Bir\nDiogenes: İki');
    expect(document.querySelectorAll('.mobile-script-card')).toHaveLength(2);
  });

  it('shows move controls only in reorder mode and preserves physical blank lines', () => {
    const box = mountScriptEditor('Aristoteles: Bir\n\nDiogenes: İki');
    expect(document.querySelector('button[aria-label$="yukarı taşı"]')).toBeNull();

    document.querySelector('#mobileScriptReorderBtn').click();
    expect(document.querySelector('#mobileScriptReorderBtn').getAttribute('aria-pressed')).toBe('true');
    document.querySelector('button[aria-label="Satır 3 yukarı taşı"]').click();
    expect(box.value).toBe('Diogenes: İki\n\nAristoteles: Bir');
  });

  it('labels invalid lines with text and focuses the exact raw line from validation', () => {
    const box = mountScriptEditor('Aristoteles: Tamam\n@invalid command');
    const invalidCard = document.querySelector('.mobile-script-card.has-error');
    expect(invalidCard.querySelector('.mobile-script-issue-label').textContent).toBe('Hata');

    document.querySelector('.script-issue-focus').click();
    expect(box.selectionStart).toBe('Aristoteles: Tamam\n'.length);
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe('@invalid command');
    expect(document.activeElement).toBe(box);
  });

  it('announces playback changes inside the mobile editor', () => {
    mountScriptEditor('Aristoteles: Merhaba');
    const status = document.querySelector('#mobileScriptPlaybackStatus');
    expect(status.textContent).toBe('Oynatmaya hazır');
    expect(status.closest('.mobile-script-flow-head')).not.toBeNull();
    expect(document.querySelector('#mobileScriptFlowSummary').textContent).toBe('1 satır');
    expect(document.querySelector('#mobileScriptFlow').textContent.match(/oynatmaya hazır/gi)).toHaveLength(1);
    expect(status.getAttribute('role')).toBe('status');

    const timer = setTimeout(() => {}, 1000);
    const player = state.get('player');
    player.paused = false;
    player.playTimer = timer;
    state.notify('player.playback');
    expect(status.textContent).toBe('Senaryo oynatılıyor');

    clearTimeout(timer);
    player.playTimer = null;
    player.paused = true;
    player.queue = [{}];
    state.notify('player.playback');
    expect(status.textContent).toBe('Senaryo duraklatıldı');
    player.queue = [];
    player.cursor = 0;
    state.notify('player.playback');
    expect(status.textContent).toBe('Oynatmaya hazır');
  });

  it('shows messages prepared in the group builder as soon as they are transferred', () => {
    const box = mountScriptEditor('');
    addLine('Aristoteles: Hazırlanan mesaj');
    document.querySelector('#groupBuilderPushBtn').click();

    expect(box.value).toBe('Aristoteles: Hazırlanan mesaj');
    expect(document.querySelector('.mobile-script-card .mobile-script-message').textContent).toBe('Hazırlanan mesaj');
  });

  it('keeps the mobile flow desktop-hidden and sticky in the overlay contract', () => {
    mountScriptEditor();
    const panelsCss = readFileSync(join(process.cwd(), 'css', 'panels.css'), 'utf8');
    const responsiveCss = readFileSync(join(process.cwd(), 'css', 'responsive.css'), 'utf8');
    expect(panelsCss).toMatch(/\.mobile-script-flow\s*{[^}]*display:\s*none/s);
    expect(responsiveCss).toMatch(/\.mobile-overlay-body \.mobile-script-flow\s*{[^}]*display:\s*block/s);
    expect(responsiveCss).toMatch(/\.mobile-script-add-btn\s*{[^}]*position:\s*sticky/s);
  });
});
