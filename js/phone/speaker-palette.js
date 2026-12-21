import { $ } from '../utils.js';
import { state } from '../state.js';
import { undoLast, redoLast, getHistoryStatus } from '../features/history.js';

const recents = new Map();
let dispose = null;
export function initSpeakerPalette() {
  dispose?.();
  const list = $('recentSpeakers'), picker = $('composerSender'), input = $('liveInput');
  const panel = $('speakerSearchPanel'), search = $('speakerSearchInput'), results = $('speakerSearchResults');
  const toggle = $('searchSpeakers');
  const more = $('composerMore'), options = $('composerOptions'), mode = $('composerMode');
  const tools = list?.closest('.scenario-composer-tools');
  if (!list || !picker || !panel || !search || !results || !toggle) return;
  recents.clear();
  const listeners = [];
  const on = (element, event, fn) => {
    element?.addEventListener(event, fn);
    listeners.push(() => element?.removeEventListener(event, fn));
  };
  const target = () => state.get('conversations.activeId');
  const names = () => [...picker.options].map(o => o.value).filter(Boolean);
  const selected = () => picker.value;
  const remember = name => {
    if (!name) return;
    recents.set(target(), [name, ...(recents.get(target()) || []).filter(n => n !== name)].slice(0, 12));
  };
  const preserveKeyboard = e => {
    if (document.activeElement === input) e.preventDefault();
  };
  const closeSearch = () => {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  };
  const closeOptions = () => {
    tools?.classList.remove('options-open');
    more?.setAttribute('aria-expanded', 'false');
  };
  const syncMode = () => {
    if (!more || !mode) return;
    const isLive = mode.value === 'live';
    more.dataset.mode = mode.value;
    more.title = 'Yazma araçları · ' + (isLive ? 'Canlı deneme' : 'Senaryoya ekle');
    more.setAttribute('aria-description', isLive ? 'Canlı deneme' : 'Senaryoya ekle');
    const caption = more.querySelector('span');
    if (caption) caption.textContent = isLive ? 'Canlı' : '⋯';
  };
  function choose(name, e) {
    picker.value = name;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    if (!panel.hidden) {
      closeSearch();
      if (e.detail || document.activeElement === search) input?.focus();
      else toggle.focus();
    }
  }
  function chip(name, full = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = full ? 'speaker-result' : 'speaker-chip';
    button.dataset.speaker = name;
    button.setAttribute('aria-pressed', String(selected() === name));
    button.setAttribute('aria-label', name + (state.isSelf(name) ? ' (Sen)' : ''));
    button.title = name;
    const avatar = document.createElement('span');
    avatar.className = 'speaker-avatar';
    avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toLocaleUpperCase('tr');
    const src = state.get('people')?.[name]?.avatar || '';
    if (src) {
      const img = document.createElement('img');
      img.alt = '';
      img.addEventListener('error', () => img.remove(), { once: true });
      img.src = src;
      avatar.append(img);
    }
    const label = document.createElement('span');
    label.className = 'speaker-name';
    label.textContent = name;
    const selectedMark = document.createElement('span');
    selectedMark.className = 'speaker-check';
    selectedMark.textContent = '✓';
    selectedMark.setAttribute('aria-hidden', 'true');
    button.append(avatar, label, selectedMark);
    button.addEventListener('pointerdown', preserveKeyboard);
    button.addEventListener('click', e => choose(name, e));
    return button;
  }
  function renderSearch() {
    const query = search.value.trim().toLocaleLowerCase('tr');
    const found = names().filter(n => n.toLocaleLowerCase('tr').includes(query));
    results.replaceChildren(...found.map(n => chip(n, true)));
    if (!found.length) results.textContent = 'Kişi bulunamadı.';
  }
  function render() {
    const available = names();
    const history = (state.get('messages') || []).slice().reverse().map(m => m.speaker);
    const active = document.activeElement?.closest?.('.speaker-chip')?.dataset.speaker;
    const shown = [...new Set([selected(), ...(recents.get(target()) || []), ...history, ...available])]
      .filter(n => available.includes(n)).slice(0, 5);
    list.replaceChildren(...shown.map(n => chip(n)));
    if (list.firstElementChild?.dataset.speaker === selected()) list.scrollLeft = 0;
    // Keyboard selection does not lose focus when chips are re-ordered.
    if (active) [...list.children].find(b => b.dataset.speaker === active)?.focus({ preventScroll: true });
    if (!panel.hidden) renderSearch();
    syncMode();
  }
  // A pointer user composing a message retains input focus across speaker changes.
  on(toggle, 'pointerdown', preserveKeyboard);
  on(toggle, 'click', () => {
    if (!panel.hidden) { closeSearch(); return; }
    closeOptions();
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    search.value = '';
    renderSearch();
    search.focus();
  });
  on($('closeSpeakerSearch'), 'click', () => { closeSearch(); input?.focus(); });
  on(search, 'input', renderSearch);
  on(more, 'pointerdown', preserveKeyboard);
  on(more, 'click', () => {
    if (tools?.classList.contains('options-open')) { closeOptions(); return; }
    closeSearch();
    tools?.classList.add('options-open');
    more.setAttribute('aria-expanded', 'true');
  });
  on(options, 'keydown', e => {
    if (e.key === 'Escape' && tools?.classList.contains('options-open')) {
      e.preventDefault();
      closeOptions();
      more?.focus();
    }
  });
  on(mode, 'change', syncMode);
  const undo = $('composerUndo'), redo = $('composerRedo');
  function syncHistory() {
    const status = getHistoryStatus();
    if (undo) undo.disabled = !status.canUndo;
    if (redo) redo.disabled = !status.canRedo;
  }
  on(undo, 'pointerdown', preserveKeyboard);
  on(redo, 'pointerdown', preserveKeyboard);
  on(undo, 'click', () => undoLast({ silent: true }));
  on(redo, 'click', () => redoLast({ silent: true }));
  on(document, 'history:change', syncHistory);
  on(document, 'recording:change', event => {
    if (event.detail.active) { closeSearch(); closeOptions(); }
  });
  syncHistory();
  on(panel, 'keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeSearch(); toggle.focus(); } });
  on(picker, 'change', () => { remember(selected()); render(); });
  on($('manualSender'), 'change', () => { remember(selected()); render(); });
  on(document, 'composer:senders', render);
  const unsub = state.subscribe((path, detail) => {
    if (!path) recents.clear();
    if (detail?.removedId) recents.delete(detail.removedId);
    if (!path || path === 'conversations.activeId' || path === 'conversations' || path === 'interactive.mode') {
      closeSearch(); closeOptions(); render();
    }
    if (path === 'player.playback' && tools?.closest('.phone')?.classList.contains('scenario-preview-playing')) {
      closeSearch(); closeOptions();
      if (tools.contains(document.activeElement)) document.activeElement.blur();
    }
  });
  render();
  dispose = () => { listeners.forEach(fn => fn()); unsub(); };
}
