import { $ } from '../utils.js';
import { state } from '../state.js';

let draft = null;
export function getReplyDraft() {
  if (!draft || state.get('conversations.activeId') !== draft.conversationId ||
      $('composerMode')?.value !== 'scenario' || !state.getScenario().ids.includes(draft.id)) return null;
  return draft;
}
export function clearReplyDraft() {
  draft = null;
  const row = $('composerReplyDraft');
  if (row) row.hidden = true;
}
export function chooseReply(msg) {
  if (!msg?.scriptLineId) return false;
  draft = { id: msg.scriptLineId, conversationId: state.get('conversations.activeId') };
  const row = $('composerReplyDraft');
  if (row) {
    $('composerReplyText').textContent = (msg.speaker || '') + ' · ' + (msg.text || 'Medya mesajı');
    row.hidden = false;
  }
  // Modal close restores the old bubble first; then return to the composer.
  setTimeout(() => { if (getReplyDraft()) $('liveInput')?.focus(); }, 0);
  return true;
}
export function initReplyDraft() {
  clearReplyDraft();
  $('cancelComposerReply')?.addEventListener('pointerdown', event => {
    if (document.activeElement === $('liveInput')) event.preventDefault();
  });
  $('cancelComposerReply')?.addEventListener('click', clearReplyDraft);
}
export function syncReplyDraft(path) {
  if (!draft) return;
  if (!path || path === 'conversations.activeId' || path === 'conversations' || path === 'interactive.mode') {
    clearReplyDraft();
    return;
  }
  if (path === 'player.script' && !getReplyDraft()) clearReplyDraft();
}
