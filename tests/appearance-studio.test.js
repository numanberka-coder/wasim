import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { state } from '../js/state.js';

const el = id => document.getElementById(id);
const find = selector => document.querySelector(selector);
function change(id, value) {
  const node = el(id);
  node.value = value;
  for (const type of ['input', 'change']) node.dispatchEvent(new Event(type, { bubbles: true }));
}

describe('Görünüm ve senaryo araçları', () => {
  beforeAll(async () => {
    localStorage.clear();
    const doc = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
    document.body.innerHTML = doc.body.innerHTML;
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    vi.useFakeTimers();
    await import('../js/app.js');
    if (!find('.workspace-workbar')) document.dispatchEvent(new Event('DOMContentLoaded'));
    find('button[data-target-panel=settings]').click();
  });
  afterAll(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it('commits browser input before change without restoring old values', () => {
    change('playbackPreset', 'slow');
    expect(state.get('player.speed')).toBe(1500);
    change('wallpaperPreset', 'velvet');
    expect(state.get('settings.wallpaperPreset')).toBe('velvet');
    find('[data-wallpaper=custom-image]').click();
    expect(el('wallpaperImageFile').closest('.form-group').hidden).toBe(false);
    find('[data-wallpaper=graph]').click();
    expect(el('wallpaperPreset').value).toBe('graph');
  });
  it('keeps the chat palette and the editor independent', () => {
    el('themeLightBtn').click();
    expect(find('.phone').classList.contains('light')).toBe(true);
    expect(document.body.classList.contains('theme-light')).toBe(false);
    el('themeDarkBtn').click();
    expect(el('wallpaperPreset').value).toBe('graph');
    find('[data-editor-theme=light]').click();
    expect(document.body.classList.contains('theme-light')).toBe(true);
    expect(state.get('settings.theme')).toBe('dark');
  });
  it('selects the current script text safely and opens corresponding controls', () => {
    state.set('player.script', 'Ada: <em>Birinci</em>\nAda: İkinci\nMe: Üçüncü');
    find('.task-sample-in').click();
    expect(el('studio-bubbles').hidden).toBe(false);
    expect(find('.task-sample-in em')).toBeNull();
    change('studioLine', '1');
    expect(find('.task-sample-in span').textContent).toBe('İkinci');
    find('.task-sample-header').click();
    el('studioMembers').click();
    expect(el('headerStatus').textContent).toContain('Ada');
    find('.studio-status').click();
    expect(el('studio-phone').hidden).toBe(false);
    change('statusTimeInput', '11:52');
    expect(find('.task-sample-clock').textContent).toBe('11:52');
    el('studioClock').click();
    expect(find('.task-sample-clock').textContent).toBe(el('statusTime').textContent);
  });
  it('compares and undoes only appearance without touching script or ticks', () => {
    const sample = el('taskAppearanceSample');
    const old = state.get('settings.chatFontSize');
    change('fontSizeControl', '18');
    const compare = el('studioCompare');
    compare.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(sample.style.getPropertyValue('--sample-font')).toBe(old + 'px');
    expect(state.get('settings.chatFontSize')).toBe(18);
    compare.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    expect(sample.style.getPropertyValue('--sample-font')).toBe('18px');
    state.set('settings.tickStatus', 'sent');
    el('studioUndo').click();
    expect(state.get('settings.chatFontSize')).toBe(old);
    expect(state.get('settings.tickStatus')).toBe('sent');
    expect(state.get('player.script')).toContain('İkinci');
  });
  it('uses the theme status palette and restores explicit overrides only in the matching theme', () => {
    const check = (bg, ink) => {
      const phone = find('.stage .phone').style;
      const sample = el('taskAppearanceSample').style;
      expect(phone.getPropertyValue('--wa-status-bar-color')).toBe(bg);
      expect(phone.getPropertyValue('--status-ink')).toBe(ink);
      expect(sample.getPropertyValue('--sample-status')).toBe(bg);
      expect(sample.getPropertyValue('--sample-ink')).toBe(ink);
      expect(el('statusBarColorInput').value).toBe(bg);
      expect(el('statusBarTextColorInput').value).toBe(ink);
    };
    el('themeLightBtn').click();
    check('#ffffff', '#3d3d3d');
    change('statusBarColorInput', '#123456');
    change('statusBarTextColorInput', '#abcdef');
    el('themeDarkBtn').click();
    check('#0c1013', '#e5e9eb');
    el('themeLightBtn').click();
    check('#123456', '#abcdef');
    el('resetStatusBarColorBtn').click();
    check('#ffffff', '#3d3d3d');
    el('themeDarkBtn').click();
    check('#0c1013', '#e5e9eb');
  });

  it('shares status icons and follows the background unless text color is pinned', () => {
    const phone = find('.stage .phone');
    const ink = () => phone.style.getPropertyValue('--status-ink');
    for (const icon of ['signal-icon', 'wifi-icon', 'battery-icon']) {
      expect(find('.studio-status .' + icon)).not.toBeNull();
    }
    change('statusBarColorInput', '#ffffff');
    expect(ink()).toBe('#000000');
    change('statusBarTextColorInput', '#004488');
    expect(ink()).toBe('#004488');
    expect(state.export().settings.statusBarTextColor).toBe('#004488');
    change('statusBarColorInput', '#000000');
    expect(ink()).toBe('#004488');
    el('autoStatusInk').click();
    expect(ink()).toBe('#ffffff');
    expect(el('statusBarTextColorInput').value).toBe('#ffffff');
    expect(find('#taskAppearanceSample').style.getPropertyValue('--sample-ink')).toBe(ink());
    change('statusBarIconScaleControl', '1.5');
    expect(phone.style.getPropertyValue('--status-bar-icon-scale')).toBe('1.5');
    expect(find('#taskAppearanceSample').style.getPropertyValue('--sample-scale')).toBe('1.5');
  });

  it('previews actual rows and allows selecting only after entering edit mode', () => {
    const before = JSON.stringify(state.export());
    el('taskFullPreview').click();
    const bubble = find('.studio-preview .msg-bubble');
    expect(bubble.textContent).toContain('Birinci');
    bubble.click();
    expect(el('settings').dataset.part).toBe('phone');
    find('.studio-preview-modal .app-modal-actions button').click();
    bubble.click();
    expect(el('settings').dataset.part).toBe('bubbles');
    expect(el('studioLine').value).toBe('0');
    expect(JSON.stringify(state.export())).toBe(before);
    expect(find('.studio-preview [id]')).toBeNull();
  });
  it('compares and applies device profiles atomically, retaining custom colors and scene data', () => {
    vi.advanceTimersByTime(200); // previous preview's closing animation
    find('[data-part=theme]').click();
    el('themeLightBtn').click();
    change('statusBarColorInput', '#123456');
    change('statusBarTextColorInput', '#abcdef');
    change('statusTimeInput', '11:52');
    change('batteryPercentInput', '47');
    state.set('settings.operatorName', 'Örnek operatör');
    const original = JSON.parse(JSON.stringify(state.export()));
    const phone = find('.stage .phone');
    const select = find('.appearance-profiles select');
    select.value = 'ios';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(state.export()).toEqual(original);
    expect(find('.appearance-profiles [data-candidate]')?.dataset.deviceProfile).toBe('ios');
    find('.appearance-profiles [data-use]').click();
    expect(phone.dataset.deviceProfile).toBe('ios');
    expect(find('.task-sample-phone').dataset.deviceProfile).toBe('ios');
    const current = state.export();
    for (const key of ['theme', 'statusBarColor', 'statusBarTextColor', 'operatorName',
      'batteryPercent', 'statusTimeOverride', 'wallpaperPreset', 'tickStatus']) {
      expect(current.settings[key]).toEqual(original.settings[key]);
    }
    for (const key of ['people', 'messages', 'conversations', 'messageTimes', 'player']) {
      expect(current[key]).toEqual(original[key]);
    }
    expect(phone.classList.contains('light')).toBe(true);
    el('themeDarkBtn').click();
    expect(phone.dataset.deviceProfile).toBe('ios');
    el('studioUndo').click();
    expect(state.get('settings.theme')).toBe('light');
    el('studioUndo').click();
    expect(state.get('settings')).toEqual(original.settings);
    expect(phone.dataset.deviceProfile).toBe(original.settings.deviceProfile);
    select.value = 'web';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    find('.appearance-profiles [data-use]').click();
    expect(phone.dataset.deviceProfile).toBe('web');
    expect(phone.querySelector('.device-web-rail [aria-current=true]').textContent).toContain(state.get('group.title'));
    el('taskFullPreview').click();
    expect(find('.studio-preview').dataset.deviceProfile).toBe('web');
    expect(find('.studio-preview [id]')).toBeNull();
    expect(find('.studio-preview .device-web-rail [aria-current=true]').textContent).toContain(state.get('group.title'));
    find('.studio-preview-modal .app-modal-actions button:last-child').click();
    el('studioUndo').click();
    expect(phone.querySelector('.device-web-rail')).toBeNull();
  });

});
