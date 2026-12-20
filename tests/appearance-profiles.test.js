import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initAppearanceProfiles } from '../js/ui/appearance-profiles.js';
import { DEFAULT_STATE } from '../js/config.js';

const KEY = 'wa_sim_appearance_profiles_v1';
const get = selector => document.querySelector('.appearance-profiles ' + selector);
const click = action => get('[data-' + action + ']').click();
const status = () => get('[role=status]').textContent;
const custom = () => get('select').lastElementChild;
const apply = vi.fn();

function mount(settings = DEFAULT_STATE) {
  document.body.replaceChildren();
  initAppearanceProfiles(document.body, { read: () => settings, apply });
  document.querySelector('details').open = true;
}
function choose(label) {
  const select = get('select');
  select.value = label;
  expect(select.selectedIndex).not.toBe(-1);
  select.dispatchEvent(new Event('change'));
}

describe('cihaza özel görünüm profilleri', () => {
  beforeEach(() => { localStorage.clear(); apply.mockClear(); });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); document.body.replaceChildren(); });

  it('hazır stiller sohbetin saatini, pilini ve içeriğini değiştirmez', () => {
    mount();
    for (const [name, theme, size] of [['Android Koyu', 'dark', 14], ['Android Açık', 'light', 14], ['iOS tarzı', 'light', 16]]) {
      choose(name);
      expect(get('[data-remove]').hidden).toBe(true);
      click('use');
      const patch = apply.mock.lastCall[0];
      expect(patch).toMatchObject({ theme, chatFontSize: size, wallpaperImageDataUrl: null });
      for (const key of ['statusTimeOverride', 'batteryPercent', 'tickStatus', 'script']) expect(patch).not.toHaveProperty(key);
    }
  });

  it('Kendi telefonum farklı projede görsel dahil yalnızca görünümü yükler', () => {
    const image = 'data:image/png;base64,c2FtcGxl';
    mount({ ...DEFAULT_STATE, chatFontSize: 18, statusTimeOverride: '17:21', wallpaperPreset: 'custom-image',
      wallpaperImageDataUrl: image, script: 'Ali: Merhaba', operatorName: 'Operatör' });
    expect(get('input').value).toBe('Kendi telefonum');
    click('store');
    expect(status()).toContain('kaydedildi');
    mount();
    choose('Kendi telefonum');
    click('use');
    const patch = apply.mock.lastCall[0];
    expect(patch).toMatchObject({ chatFontSize: 18, statusTimeOverride: '17:21', wallpaperImageDataUrl: image, operatorName: 'Operatör' });
    for (const key of ['groupTitle', 'script', 'selfName', 'tickStatus', 'speed']) expect(patch).not.toHaveProperty(key);
  });

  it('isimleri metin olarak gösterir, üzerine yazma ve silme için onay ister', () => {
    const settings = { ...DEFAULT_STATE };
    mount(settings);
    get('input').value = '<em>Yayın</em>';
    click('store');
    expect(custom().textContent).toBe('<em>Yayın</em>');
    expect(get('em')).toBeNull();
    settings.bubbleSize = 90;
    click('store');
    click('cancel');
    click('use');
    expect(apply.mock.lastCall[0].bubbleSize).toBe(78);
    click('store');
    click('confirm');
    click('use');
    expect(apply.mock.lastCall[0].bubbleSize).toBe(90);
    click('remove');
    click('cancel');
    expect(get('select').options).toHaveLength(4);
    click('remove');
    click('confirm');
    mount();
    expect(get('select').options).toHaveLength(3);
  });

  it('boş veya hazır profil adıyla kaydetmez', () => {
    mount();
    for (const invalid of ['  ', ' Android Koyu ']) {
      get('input').value = invalid;
      click('store');
      expect(status()).toBeTruthy();
      expect(localStorage.getItem(KEY)).toBeNull();
    }
  });

  it('yazma hatasını bildirir, bellekte ve diskte eski profili korur', () => {
    mount();
    click('store');
    const before = localStorage.getItem(KEY);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    get('input').value = 'Yeni';
    click('store');
    expect(status()).toContain('kaydedilemedi');
    expect(get('select').options).toHaveLength(4);
    expect(localStorage.getItem(KEY)).toBe(before);
  });

  it('başka sekmede kaydedilen profilleri ezmez', () => {
    mount();
    const changed = JSON.stringify([{ name: 'Yeni', settings: { theme: 'light' } }]);
    localStorage.setItem(KEY, changed);
    click('store');
    expect(status()).toContain('başka bir sekmede');
    expect(localStorage.getItem(KEY)).toBe(changed);
  });

  it('bozuk kaydı ezmez ve hazır stilleri kullanıma açık tutar', () => {
    localStorage.setItem(KEY, '{');
    mount();
    expect(get('[data-store]').disabled).toBe(true);
    expect(status()).toContain('okunamadı');
    click('use');
    expect(apply).toHaveBeenCalledOnce();
    expect(localStorage.getItem(KEY)).toBe('{');
  });
});
