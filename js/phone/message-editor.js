/* ========================================
   MESSAGE EDITOR - Telefonda WYSIWYG düzenleme
   #chatBody üzerinde baloncuğa basılı tutunca metin/saat/gönderen
   düzenleme ve silme popover'ı açar. state.messages üzerinde
   çalışır; ekran görüntüsü değişikliği yakalar.
   ======================================== */

import { $, createElement } from '../utils.js';
import { state } from '../state.js';
import { openModal } from '../ui/modal.js';
import { editMessage, removeMessage } from './messages.js';
import { runUndoable } from '../features/history.js';
import { showSuccess } from '../ui/toast.js';
import { isScenarioMessage, editScenarioMessage, deleteScenarioMessage, moveScenarioMessage, setScenarioReaction, getScenarioEvents } from '../features/scenario-edit.js';
import { normalizeMessageTime, referenceId } from '../features/script-identity.js';
import { chooseReply } from './reply-draft.js';

const bindings = new WeakMap();
const interactive = '.msg-voice-play, .msg-media-img, .msg-video, a, button, input, textarea, select';

/** Düzenleme formu için gönderen seçenekleri (kişiler + Ben) */
function buildSpeakerOptions(current) {
  const people = state.get('people') || {};
  const names = Object.keys(people);
  const selfName = state.get('selfName');
  if (selfName && !names.some((n) => n.toLowerCase() === selfName.toLowerCase())) {
    names.unshift(selfName);
  }
  if (current && !names.some((n) => n.toLowerCase() === String(current).toLowerCase())) {
    names.unshift(current);
  }
  return names.map((name) => createElement('option', { value: name }, [name]));
}

/** Bir mesaj için düzenleme modalını aç */
function openEditor(msg) {
  const linked = isScenarioMessage(msg);
  const conversationId = state.get('conversations.activeId');
  const lineId = msg.scriptLineId;
  const textArea = createElement('textarea', {
    className: 'msg-edit-text',
    rows: '3',
    placeholder: 'Mesaj metni',
    'aria-label': 'Mesaj metni',
  });
  textArea.value = msg.text || '';
  if (linked && (msg.kind === 'viewonce' || (msg.kind === 'sticker' && msg.src))) textArea.disabled = true;

  const timeInput = createElement('input', {
    type: 'text',
    className: 'msg-edit-time',
    placeholder: 'örn. 14:32',
    'aria-label': 'Mesaj saati',
  });
  timeInput.value = msg.time || '';

  const speakerSelect = createElement('select', { className: 'msg-edit-speaker', 'aria-label': 'Mesaj göndereni' },
    buildSpeakerOptions(msg.speaker));
  speakerSelect.value = msg.speaker || '';

  const body = createElement('div', { className: 'msg-edit-form' }, [
    createElement('label', { className: 'msg-edit-label' }, ['Gönderen']),
    speakerSelect,
    createElement('label', { className: 'msg-edit-label' }, ['Metin']),
    textArea,
    createElement('label', { className: 'msg-edit-label' }, [linked ? 'Saat (boş bırakılırsa otomatik)' : 'Saat']),
    timeInput,
  ]);

  const error = createElement('p', { className: 'msg-edit-error', role: 'alert', hidden: true });
  const fail = text => { error.textContent = text; error.hidden = false; return true; };
  const checkTarget = () => state.get('conversations.activeId') === conversationId &&
    (linked ? isScenarioMessage(msg) : (state.get('messages') || []).some(m => m.id === msg.id));
  const closeOnSuccess = action => {
    if (!checkTarget()) return fail('Sohbet veya mesaj değişti. Mesajı yeniden açın.');
    if (!action()) return fail('İşlem yapılamadı. Seçilen mesajı kontrol edin.');
    modal.close('action');
  };
  if (linked) {
    const operations = createElement('div', { className: 'msg-edit-operations' });
    const messages = getScenarioEvents().filter(e => e.type === 'msg');
    const at = messages.findIndex(e => e.scriptLineId === lineId);
    operations.append(
      createElement('button', { type: 'button', className: 'secondary', onClick: () => closeOnSuccess(() => chooseReply(msg)) }, ['Yanıtla']),
      createElement('button', { type: 'button', className: 'secondary', onClick: () => closeOnSuccess(() => moveScenarioMessage(lineId, -1)) }, ['Yukarı taşı']),
      createElement('button', { type: 'button', className: 'secondary', onClick: () => closeOnSuccess(() => moveScenarioMessage(lineId, 1)) }, ['Aşağı taşı']),
    );
    operations.children[1].disabled = at <= 0;
    operations.children[2].disabled = at < 0 || at >= messages.length - 1;
    const reactor = createElement('select', { className: 'msg-reaction-person', 'aria-label': 'Tepki veren kişi' }, buildSpeakerOptions(msg.speaker));
    reactor.value = $('manualSender')?.value || state.get('selfName') || msg.speaker;
    if (!reactor.value) reactor.value = msg.speaker;
    const emoji = createElement('select', { className: 'msg-reaction-emoji', 'aria-label': 'Emoji tepkisi' },
      [['', 'Tepkiyi kaldır'], ['👍', '👍'], ['❤️', '❤️'], ['😂', '😂'], ['😮', '😮'], ['😢', '😢'], ['🙏', '🙏']].map(([value, label]) =>
        createElement('option', { value }, [label])));
    const current = () => getScenarioEvents().findLast(e => e.type === 'reaction' &&
      referenceId(e.target) === lineId && e.who === reactor.value)?.emoji || '👍';
    const sync = () => {
      const value = current();
      if (![...emoji.options].some(o => o.value === value)) emoji.append(createElement('option', { value }, [value]));
      emoji.value = value;
    };
    sync();
    reactor.addEventListener('change', sync);
    const react = createElement('button', { type: 'button', className: 'secondary', onClick: () => closeOnSuccess(() => setScenarioReaction(lineId, reactor.value, emoji.value)) }, ['Tepki uygula']);
    body.append(operations, createElement('div', { className: 'msg-edit-reaction' }, [
      createElement('label', {}, ['Tepki']), reactor, emoji, react,
    ]));
  }
  body.append(error);
  let focusTimer = null;
  const modal = openModal({
    title: 'Mesajı Düzenle',
    bodyNode: body,
    onClose: () => clearTimeout(focusTimer),
    buttons: [
      { label: 'Vazgeç', className: 'secondary', value: 'cancel' },
      {
        label: 'Sil',
        icon: 'trash',
        className: 'danger',
        onClick: () => {
          if (!checkTarget()) return fail('Sohbet veya mesaj değişti. Mesajı yeniden açın.');
          if (linked) {
            if (!deleteScenarioMessage(lineId)) return fail('Mesaj silinemedi.');
            const affected = getScenarioEvents().filter(e => referenceId(e.target || e.replyTo) === lineId).length;
            showSuccess(affected ? 'Mesaj silindi. ' + affected + ' yanıt veya tepkinin hedefi kayıp. Geri alabilirsiniz.' : 'Mesaj silindi.');
            return;
          }
          runUndoable({
            message: 'Mesaj silindi',
            action: () => removeMessage(msg.id),
          });
        },
      },
      {
        label: 'Kaydet',
        icon: 'check',
        onClick: () => {
          const patch = {
            text: textArea.value,
            time: timeInput.value.trim(),
            speaker: speakerSelect.value,
          };
          if (!checkTarget()) return fail('Sohbet veya mesaj değişti. Mesajı yeniden açın.');
          if (linked) {
            if (patch.time && !normalizeMessageTime(patch.time)) return fail('Saat 00:00 ile 23:59 arasında olmalı.');
            if (!editScenarioMessage(lineId, { ...patch, time: patch.time === msg.time ? undefined : patch.time })) return fail('Gönderen veya metin geçersiz. Tek satırlık bir mesaj yazın.');
          } else editMessage(msg.id, patch);
          showSuccess('Mesaj güncellendi!');
        },
      },
    ],
  });
  modal.overlay.classList.add('message-edit-overlay');
  modal.card.classList.add('message-edit-modal');
  // A quick cancellation must not refocus a detached editor.
  focusTimer = setTimeout(() => { if (textArea.isConnected) textArea.focus(); }, 50);
}

/** Deliberate 500 ms hold, or keyboard activation; normal taps do not edit. */
export function initMessageEditor() {
  const chatBody = $('chatBody');
  if (!chatBody) return;
  bindings.get(chatBody)?.();
  let press = null;
  const listeners = [];
  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  };
  const cancel = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  const bubbleFor = (target) => {
    if (target?.closest?.(interactive)) return null;
    const bubble = target?.closest?.('.msg-row[data-msg-id] .msg-bubble');
    return bubble && chatBody.contains(bubble) ? bubble : null;
  };
  const editBubble = (bubble) => {
    if (!chatBody.contains(bubble)) return;
    const id = Number(bubble.closest('.msg-row').dataset.msgId);
    if (!Number.isFinite(id)) return;
    const msg = (state.get('messages') || []).find((m) => String(m.id) === String(id));
    if (msg) openEditor(msg);
  };

  listen(chatBody, 'pointerdown', (event) => {
    cancel();
    if (event.button !== 0 || event.isPrimary === false) return;
    const bubble = bubbleFor(event.target);
    if (!bubble) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY };
    press.timer = setTimeout(() => { cancel(); editBubble(bubble); }, 500);
  });
  // Do not block native scrolling or capture the pointer.
  listen(document, 'pointerdown', (event) => {
    if (press && (event.isPrimary === false || event.pointerId !== press.id)) cancel();
  }, true);
  listen(document, 'pointermove', (event) => {
    if (press && event.pointerId === press.id &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancel();
  }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) listen(document, type, cancel);
  listen(chatBody, 'pointerleave', cancel);
  listen(chatBody, 'scroll', cancel, { passive: true, capture: true });
  listen(window, 'blur', cancel);
  listen(document, 'visibilitychange', cancel);
  listen(chatBody, 'contextmenu', (event) => {
    if (bubbleFor(event.target)) event.preventDefault();
  });
  listen(chatBody, 'keydown', (event) => {
    const bubble = bubbleFor(event.target);
    if (!bubble || event.target !== bubble || event.repeat || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    cancel();
    editBubble(bubble);
  });
  const dispose = () => {
    cancel();
    listeners.forEach(remove => remove());
    if (bindings.get(chatBody) === dispose) bindings.delete(chatBody);
  };
  bindings.set(chatBody, dispose);
  return dispose;
}
