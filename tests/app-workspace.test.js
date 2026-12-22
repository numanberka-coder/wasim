/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';

let state, storage, sceneManager, CONFIG, player, consoleErrors;
const byId = id => document.getElementById(id);

describe('full application workspace composition', () => {
  beforeAll(async () => {
    vi.resetModules();
    localStorage.clear();
    const parsed = new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'index.html'), 'utf8'), 'text/html');
    document.body.innerHTML = parsed.body.innerHTML;
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    vi.useFakeTimers();
    consoleErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
    ({ state } = await import('../js/state.js'));
    ({ storage, sceneManager } = await import('../js/storage.js'));
    ({ CONFIG } = await import('../js/config.js'));
    player = await import('../js/features/player.js');
    await import('../js/app.js');
    if (!document.querySelector('[data-workspace-shell]')) document.dispatchEvent(new Event('DOMContentLoaded'));
  });

  afterAll(() => {
    player?.pause();
    vi.clearAllTimers();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('boots the real index and app without swallowed initialization errors', () => {
    expect(consoleErrors.mock.calls).toEqual([]);
    expect(document.querySelectorAll('[data-workspace-shell]')).toHaveLength(1);
    expect(byId('onboardingOverlay').classList.contains('open')).toBe(false);
    expect(byId('appModeToggle')).toBeNull();
    expect(document.body.classList.contains('simple-mode')).toBe(false);
    expect(byId('mobileScriptFlow')).not.toBeNull();
    expect(byId('conversationTextAdvanced').open).toBe(false);
    expect(byId('conversationTextAdvanced').contains(byId('scriptBox'))).toBe(true);
  });

  it('composes task controls into the intended panels and keeps workbars outside capture', () => {
    for (const id of ['script', 'group', 'settings', 'project', 'help']) expect(byId(id)).not.toBeNull();
    expect(byId('script').contains(byId('playbackPreset'))).toBe(true);
    expect(byId('script').contains(byId('groupInfoAccordion'))).toBe(true);
    expect(byId('script').contains(byId('settingsTicksAccordion'))).toBe(true);
    expect(byId('settings').contains(byId('taskAppearanceSample'))).toBe(true);
    expect(byId('settings').contains(byId('settingsStatusBarAccordion'))).toBe(true);
    expect(byId('project').contains(byId('settingsScenesAccordion'))).toBe(true);
    expect(byId('project').contains(byId('saveAllBtn'))).toBe(true);
    expect(byId('taskAdvanced-project').contains(byId('clearAllBtn'))).toBe(true);
    expect(byId('conversationInteractiveAdvanced').contains(byId('tabInteractive'))).toBe(true);
    for (const element of document.querySelectorAll('.workspace-workbar, .workspace-topbar, #projectSaveStatus')) {
      expect(element.closest('.phone')).toBeNull();
    }
  });

  it('opens the optional first-use guide from Help and describes the current controls', () => {
    document.querySelector('[data-workspace-action="help"]').click();
    byId('settingsHelpAccordion').open = true;
    const trigger = byId('reopenOnboardingBtn');
    trigger.focus();
    trigger.click();
    const overlay = byId('onboardingOverlay');
    const next = byId('onboardingNextBtn');
    expect(overlay.classList.contains('open')).toBe(true);
    expect(byId('onboardingDesc').textContent).toContain('Kişiler');
    expect(document.activeElement).toBe(next);
    next.click();
    expect(byId('onboardingDesc').textContent).toContain('Senaryoya ekle');
    expect(byId('onboardingDesc').textContent).toContain('Canlı deneme');
    next.click();
    expect(byId('onboardingDesc').textContent).toContain('Çıktı Al');
    expect(byId('onboardingDesc').textContent).toContain('Proje Dosyasını İndir');
    next.click();
    expect(overlay.classList.contains('open')).toBe(false);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(document.activeElement).toBe(trigger);
  });

  it('reflects actual debounced persistence results in the project bar', () => {
    state.set('player.script', 'Me: Kalıcı düzenleme');
    expect(byId('projectSaveStatus').dataset.saveState).toBe('saving');
    vi.advanceTimersByTime(1000);
    expect(JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEY)).player.script).toBe('Me: Kalıcı düzenleme');
    expect(byId('projectSaveStatus').textContent).toBe('Bu cihazda kaydedildi');
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Kota dolu'); });
    expect(storage.saveNow()).toBe(false);
    expect(byId('projectSaveStatus').dataset.saveState).toBe('error');
    expect(byId('projectSaveError').hidden).toBe(false);
    write.mockRestore();
    expect(storage.saveNow()).toBe(true);
    expect(byId('projectSaveError').hidden).toBe(true);
  });

  it('plays freshly edited text directly into the selected conversation only', () => {
    const original = state.get('conversations.activeId');
    const target = state.addConversation({ title: 'İki kişilik test' });
    state.selectConversation(original);
    const select = byId('scriptTargetConversation');
    select.value = target.id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const box = byId('scriptBox');
    box.value = 'Me: Merhaba\nAli: Selam';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    byId('playBtn').click();
    vi.advanceTimersByTime(10000);
    expect(state.get('conversations.activeId')).toBe(target.id);
    expect(state.get('messages').map(message => message.text)).toEqual(['Merhaba', 'Selam']);
    expect(state.get('conversations.items').find(item => item.id === original).messages).toEqual([]);
    expect(byId('pauseBtn').disabled).toBe(true);
  });

  it('pauses from the preview control during typing and resumes without reopening the editor', () => {
    byId('scriptBox').value = 'Ali: Bekleyen yanıt';
    byId('scriptBox').dispatchEvent(new Event('input', { bubbles: true }));
    byId('playBtn').click();
    expect(state.get('player').typingTimer).toBeTruthy();
    const controls = document.querySelector('.workspace-preview-controls');
    expect(controls.hidden).toBe(false);
    expect(controls.closest('.phone')).toBeNull();
    byId('previewPauseBtn').click();
    expect(state.get('player').paused).toBe(true);
    expect(byId('pauseBtn').textContent).toBe('Devam Et');
    expect(byId('previewPauseBtn').textContent).toBe('Devam Et');
    vi.advanceTimersByTime(5000);
    expect(state.get('messages')).toEqual([]);
    byId('previewPauseBtn').click();
    vi.advanceTimersByTime(5000);
    expect(state.get('messages').map(message => message.text)).toEqual(['Bekleyen yanıt']);
    expect(controls.hidden).toBe(true);
  });

  it('seeks the same scene to 8 seconds with identical messages, clocks, ticks and membership', () => {
    const box = byId('scriptBox');
    box.value = ['@sent', 'Me: İlk mesaj', '@typing Ali 500', 'Ali: İkinci mesaj',
      '@reaction Ali 👍 İlk mesaj', '@leave Ali', '@read', 'Me: Üçüncü mesaj',
      '@add Ali', 'Ali: Dördüncü mesaj', 'Me: Beşinci mesaj', 'Ali: Son mesaj'].join('\n');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    byId('speed').value = '900';
    byId('jitter').value = '250';
    byId('playBtn').click();
    expect(player.getPlaybackTimeline().durationMs).toBeGreaterThan(8000);
    vi.advanceTimersByTime(8000);
    player.pause();
    const snapshot = () => ({
      messages: JSON.parse(JSON.stringify(state.get('messages'))),
      members: [...state.get('active')].sort(),
      notices: [...document.querySelectorAll('#chatBody .system-msg')].map(node => node.textContent),
    });
    const expected = snapshot();
    expect(expected.messages.length).toBeGreaterThan(0);
    expect(player.seekPlayback(0)).toBe(true);
    expect(state.get('messages')).toHaveLength(0);
    const section = byId('taskPlayback');
    section.open = true;
    const input = byId('playbackSeekSeconds');
    input.value = '8';
    byId('playbackSeekBtn').click();
    expect(player.getPlaybackPosition()).toBe(8000);
    expect(state.get('player').paused).toBe(true);
    expect(snapshot()).toEqual(expected);
    expect(input.closest('.phone')).toBeNull();
    input.value = '-1';
    byId('playbackSeekBtn').click();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(player.getPlaybackPosition()).toBe(8000);
  });

  it('opens the timeline in the real workspace and ripples a wait edit with one-step undo/redo', () => {
    const box = byId('scriptBox');
    box.value = 'Me: Soru\n@wait 1000\nNietzsche: Cevap\n@reaction Me 👍 Cevap';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const before = player.getPlaybackTimeline().entries;
    const wait = before[1];
    expect(wait.durationMs).toBe(1000);
    expect(byId('taskPlayback').contains(byId('timelineEditorBtn'))).toBe(true);
    byId('taskPlayback').open = true;
    byId('timelineEditorBtn').click();
    expect(document.querySelector('.timeline-editor-modal')).not.toBeNull();
    expect(document.querySelector('.timeline-editor-modal').closest('.phone')).toBeNull();
    document.querySelector(`[data-timeline-event-id="${wait.event.scriptLineId}"]`).click();
    byId('timelineEventDuration').value = '3';
    byId('timelineEventDuration').dispatchEvent(new Event('input', { bubbles: true }));
    byId('timelineApplyBtn').click();
    expect(player.getPlaybackTimeline().entries.map(e => e.startMs)).toEqual(before.map((e, i) => e.startMs + (i > 1 ? 2000 : 0)));
    byId('timelineUndoBtn').click();
    expect(player.getPlaybackTimeline().entries.map(e => e.startMs)).toEqual(before.map(e => e.startMs));
    byId('timelineRedoBtn').click();
    expect(player.getPlaybackTimeline().entries[1].durationMs).toBe(3000);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.timeline-editor-modal')).toBeNull();
  });

  it('keeps a failed named-project save inline without adding a fake saved project', () => {
    const before = sceneManager.getAll().length;
    const name = byId('sceneNameInput');
    name.value = 'Başarısız kayıt';
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Kota dolu', 'QuotaExceededError'); });
    byId('saveSceneBtn').click();
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(byId('sceneNameInput-error').textContent).toContain('Proje kaydedilemedi');
    expect(name.value).toBe('Başarısız kayıt');
    expect(sceneManager.getAll()).toHaveLength(before);
    expect(byId('projectSaveStatus').dataset.saveState).toBe('error');
    write.mockRestore();
    byId('saveSceneBtn').click();
    expect(name.hasAttribute('aria-invalid')).toBe(false);
    expect(sceneManager.getAll()).toHaveLength(before + 1);
    expect(name.value).toBe('');
  });

  it('opens a legacy file through the app and replaces stale editor and playback content', async () => {
    const legacy = { group: { title: 'Dosyadan sohbet' }, people: { Me: {}, Ali: {} }, player: { script: 'Me: Dosyadan yeni mesaj', speed: 400, jitter: 100 }, messages: [] };
    let picker;
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function () { picker = this; });
    byId('loadAllBtn').click();
    expect(picker.type).toBe('file');
    const file = new File([JSON.stringify(legacy)], 'legacy.json', { type: 'application/json' });
    const loading = picker.onchange({ target: { files: [file] } });
    await vi.advanceTimersByTimeAsync(20);
    await loading;
    click.mockRestore();
    expect(byId('scriptBox').value).toBe(legacy.player.script);
    expect(state.get('player').queue).toEqual([]);
    expect(byId('groupTitle').value).toBe('Dosyadan sohbet');
    byId('playBtn').click();
    vi.advanceTimersByTime(5000);
    expect(state.get('messages').map(message => message.text)).toEqual(['Dosyadan yeni mesaj']);
    expect(consoleErrors.mock.calls).toEqual([]);
  });

  it('opens output options from the workspace without changing the active conversation', () => {
    const before = state.getScenario();
    const chat = byId('chatBody');
    const html = chat.innerHTML;
    chat.scrollTop = 123;
    document.querySelector('[data-workspace-action="output"]').click();
    const scope = byId('exportScope');
    expect(scope).not.toBeNull();
    expect(scope.value).toBe('screen');
    expect(scope.closest('.phone')).toBeNull();
    expect(state.getScenario()).toEqual(before);
    expect(chat.innerHTML).toBe(html);
    expect(chat.scrollTop).toBe(123);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    vi.advanceTimersByTime(200);
    expect(byId('exportScope')).toBeNull();
    expect(chat.scrollTop).toBe(123);
  });

  it('enters recording view from the workspace and exits without changing conversation data', () => {
    const script = state.get('player.script');
    document.querySelector('[data-workspace-action="record"]').click();
    expect(document.body.classList.contains('recording-view')).toBe(true);
    expect(document.querySelector('.app-container').classList.contains('phone-only-mode')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.body.classList.contains('recording-view')).toBe(false);
    expect(state.get('player.script')).toBe(script);
  });
});
