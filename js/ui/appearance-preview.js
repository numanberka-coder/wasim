import { state } from '../state.js';
import { parseScriptDetailed, EventType } from '../features/script-parser.js';
import { referenceId } from '../features/script-identity.js';
import { buildMessageRow } from '../phone/messages.js';
import { nowTime, minutesToTime, timeToMinutes } from '../utils.js';
import { openModal } from './modal.js';
import { cloneDeviceRail } from '../phone/device-layout.js';

// Telefonun kendisini, mesaj geçmişini ve oynatma sırasını değiştirmeyen bir görünüm.
export function previewAppearance() {
  const source = document.querySelector('.stage .phone');
  const preview = source.cloneNode(false);
  preview.classList.add('studio-preview');
  preview.dataset.phoneView = 'chat';
  preview.dataset.html2canvasIgnore = 'true';
  const status = source.querySelector('.status-bar').cloneNode(true);
  const header = source.querySelector('.chat-header').cloneNode(true);
  header.querySelector('.header-dropdown')?.remove();
  const chat = source.querySelector('.chat-body').cloneNode(false);
  chat.append(source.querySelector('.day-divider').cloneNode(true));
  preview.append(status, header, chat);
  cloneDeviceRail(source, preview);
  preview.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  const scenario = state.getScenario();
  const events = parseScriptDetailed(scenario.text, scenario.ids, scenario.times).events;
  const script = events.filter(m => m.type === EventType.MESSAGE);
  const { baseTime, increment } = state.get('messageTimes');
  const start = timeToMinutes(baseTime) ?? timeToMinutes(nowTime());
  const messages = script.length ? script.map((m, i) => ({
    ...m, id: i, speaker: m.who, time: m.time || minutesToTime(start + i * increment), reactions: [],
  })) : state.get('messages').filter(m => m.speaker);
  const byId = new Map(messages.map(m => [m.scriptLineId, m]));
  for (const event of events) {
    if (event.type === EventType.REACTION) {
      const id = referenceId(event.target), target = byId.get(id);
      if (target) {
        const previous = target.reactions.find(r => r.who === event.who);
        if (previous) previous.emoji = event.emoji;
        else target.reactions.push({ who: event.who, emoji: event.emoji });
      }
    }
  }
  const picker = document.getElementById('studioLine');
  const selected = picker.value === '' ? 0 : Number(picker.value);
  const textIndexes = script.flatMap((m, i) => m.text ? [i] : []);
  const focus = textIndexes[selected] ?? 0;
  // Büyük konuşmaları bölüm bölüm çiz. Önceki ve sonraki mesajlara erişim korunur.
  const count = 60;
  let from = Math.floor(focus / count) * count;
  function draw() {
    chat.querySelectorAll('.msg-row, .preview-page').forEach(node => node.remove());
    function pager(text, direction) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary preview-page';
      button.textContent = text;
      button.onclick = () => {
        from += direction * count;
        draw();
        chat.scrollTop = direction > 0 ? 0 : chat.scrollHeight;
      };
      chat.append(button);
    }
    if (from) pager('Önceki mesajlar', -1);
    messages.slice(from, from + count).forEach((message, index) => {
      const row = buildMessageRow(message, referenceId(message.replyTo) ? messages : messages.slice(0, from + index), messages);
      row.removeAttribute('data-msg-id');
      row.dataset.previewIndex = String(from + index);
      row.querySelectorAll('button, [tabindex], a').forEach(disableAction);
      chat.append(row);
    });
    if (from + count < messages.length) pager('Sonraki mesajlar', 1);
  }
  draw();
  const dialog = openModal({
    title: messages.length ? 'Sohbet önizlemesi' : 'Henüz mesaj yok',
    bodyNode: preview,
    buttons: [
      { label: 'Düzenle', keepOpen: true, onClick() {
        const edit = preview.classList.toggle('selecting');
        toggle.textContent = edit ? 'Vazgeç' : 'Düzenle';
        toggle.setAttribute('aria-pressed', String(edit));
        title.textContent = edit ? 'Düzenlenecek alana dokun' : original;
      } },
      { label: 'Görünüme dön' },
    ],
  });
  dialog.card.classList.add('studio-preview-modal');
  dialog.overlay.classList.add('studio-preview-overlay');
  const title = dialog.card.querySelector('.app-modal-title');
  const original = title.textContent;
  const toggle = dialog.card.querySelector('.app-modal-actions button');
  toggle.setAttribute('aria-pressed', 'false');
  function disableAction(node) {
    node.tabIndex = -1;
    node.removeAttribute('aria-haspopup');
    node.removeAttribute('aria-description');
    node.removeAttribute('aria-keyshortcuts');
  }
  header.querySelectorAll('button, [tabindex], a').forEach(disableAction);
  preview.addEventListener('click', e => {
    if (e.target.closest('.preview-page')) return;
    e.preventDefault();
    e.stopPropagation();
    if (!preview.classList.contains('selecting')) return;
    const part = e.target.closest('.status-bar') ? 'phone' : e.target.closest('.chat-header') ? 'header' :
      e.target.closest('.msg-bubble') ? 'bubbles' : 'theme';
    if (part === 'bubbles') {
      const value = textIndexes.indexOf(Number(e.target.closest('.msg-row')?.dataset.previewIndex));
      if (value >= 0) {
        picker.value = String(value);
        picker.dispatchEvent(new Event('change'));
      }
    }
    dialog.close('selected');
    const tab = document.querySelector('.studio-nav [data-part="' + part + '"]');
    tab.click();
    tab.focus({ preventScroll: true });
  }, true);
  const row = chat.querySelectorAll('.msg-row')[focus - from];
  if (row && focus) chat.scrollTop = row.offsetTop - chat.offsetTop - 8;
}
