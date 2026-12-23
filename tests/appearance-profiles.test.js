import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initAppearanceProfiles } from '../js/ui/appearance-profiles.js';
import { DEFAULT_STATE } from '../js/config.js';
import { DEVICE_PROFILES } from '../js/phone/device-profiles.js';

const KEY = 'wa_sim_appearance_profiles_v1';
const get = selector => document.querySelector('.appearance-profiles ' + selector);
const click = action => get('[data-' + action + ']').click();
const status = () => get('[role=status]').textContent;
const custom = () => get('select').lastElementChild;
const apply = vi.fn();

function mount(settings = DEFAULT_STATE) {
  document.body.replaceChildren();
  const profiles = initAppearanceProfiles(document.body, { read: () => settings, apply });
  document.querySelector('details').open = true;
  return profiles;
}
function choose(label) {
  const select = get('select');
  select.selectedIndex = Array.from(select.options).findIndex(o => o.value === label || o.textContent === label);
  expect(select.selectedIndex).not.toBe(-1);
  select.dispatchEvent(new Event('change'));
}

describe('cihaza özel görünüm profilleri', () => {
  beforeEach(() => { localStorage.clear(); apply.mockClear(); });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); document.body.replaceChildren(); });

  it('hazır stiller yalnız cihaz biçimini ve ölçülerini değiştirir; seçim salt okunurdur', () => {
    const context = {
      ...DEFAULT_STATE, theme: 'light', headerColor: '#123456', statusBarColor: '#111122',
      statusBarTextColor: '#fffabc', bubbleOutColor: '#432199', batteryPercent: 46,
      batteryHealth: 72, batteryVisible: true, statusTimeOverride: '22:13', operatorName: 'Örnek GSM',
      showMembers: true, tickStatus: 'delivered', script: 'Ali: Merhaba',
    };
    const before = structuredClone(context);
    mount(context);
    for (const preset of DEVICE_PROFILES) {
      const count = apply.mock.calls.length;
      choose(preset.id);
      expect(apply).toHaveBeenCalledTimes(count);
      expect(context).toEqual(before);
      expect(get('[data-remove]').hidden).toBe(true);
      expect(get('[data-candidate]').dataset.deviceProfile).toBe(preset.id);
      expect(get('[data-current]').dataset.deviceProfile).toBe('classic');
      expect(get('[data-candidate]').dataset.theme).toBe('light');
      for (const side of ['current', 'candidate']) {
        const screen = get(`[data-${side}] .profile-mini`);
        expect(screen.style.getPropertyValue('--profile-header')).toBe('#123456');
        expect(screen.style.getPropertyValue('--profile-status')).toBe('#111122');
        expect(screen.style.getPropertyValue('--profile-ink')).toBe('#fffabc');
        expect(screen.style.getPropertyValue('--profile-out')).toBe('#432199');
        expect(screen.querySelector('.profile-mini-clock').textContent).toBe('22:13');
        expect(screen.querySelector('.profile-mini-battery').textContent).toBe('46%');
        expect(screen.querySelector('.profile-mini-operator').textContent).toBe('Örnek GSM');
      }
      expect(get('.profile-palette-note').textContent).toContain('korunur');
      click('use');
      expect(apply.mock.lastCall[0]).toEqual(preset.settings);
      expect(status()).toContain('Geri al');
    }
  });

  it('ölçü karşılaştırması arka plandaki tema ve geri al işlemlerine uyum sağlar', () => {
    const context = { ...DEFAULT_STATE, deviceProfile: 'hyperos' };
    const profiles = mount(context);
    expect(get('select').value).toBe('hyperos');
    choose('web');
    expect(get('[data-candidate] .profile-mini-measures').textContent).toContain('16:10');
    expect(get('.profile-description').textContent).toContain('Dar ekranda');
    context.theme = 'light';
    context.deviceProfile = 'classic';
    context.statusBarColor = '#cafeaa';
    context.batteryVisible = false;
    profiles.refresh();
    expect(get('[data-current]').dataset.deviceProfile).toBe('classic');
    expect(get('[data-candidate]').dataset.deviceProfile).toBe('web');
    expect(get('[data-candidate]').dataset.theme).toBe('light');
    expect(get('[data-candidate] .profile-mini').style.getPropertyValue('--profile-status')).toBe('#cafeaa');
    expect(get('[data-candidate] .profile-mini-battery').hidden).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });

  it('Kendi telefonum farklı projede görsel dahil yalnızca görünümü yükler', () => {
    const image = 'data:image/png;base64,c2FtcGxl';
    mount({ ...DEFAULT_STATE, deviceProfile: 'pixel', chatFontSize: 18, statusTimeOverride: '17:21', wallpaperPreset: 'custom-image',
      headerColor: '#114477', wallpaperImageDataUrl: image, script: 'Ali: Merhaba', operatorName: 'Operatör',
      batteryPercent: 21, showMembers: true });
    expect(get('input').value).toBe('Kendi telefonum');
    click('store');
    expect(status()).toContain('kaydedildi');
    const saved = JSON.parse(localStorage.getItem(KEY))[0].settings;
    expect(saved).toMatchObject({ deviceProfile: 'pixel', chatFontSize: 18, wallpaperImageDataUrl: image });
    for (const key of ['statusTimeOverride', 'operatorName', 'batteryPercent', 'batteryHealth', 'batteryVisible', 'showMembers']) {
      expect(saved).not.toHaveProperty(key);
    }
    mount({ ...DEFAULT_STATE, theme: 'light', operatorName: 'Yeni', statusTimeOverride: '09:15', batteryPercent: 87 });
    choose('Kendi telefonum');
    expect(get('.profile-palette-note').textContent).toContain('Kayıtlı tema');
    expect(get('[data-current]').dataset.theme).toBe('light');
    expect(get('[data-candidate]').dataset.theme).toBe(DEFAULT_STATE.theme);
    expect(get('[data-candidate]').dataset.deviceProfile).toBe('pixel');
    expect(get('[data-candidate] .profile-mini-operator').textContent).toBe('Yeni');
    expect(get('[data-candidate] .profile-mini-clock').textContent).toBe('09:15');
    expect(get('[data-candidate] .profile-mini-battery').textContent).toBe('87%');
    click('use');
    const patch = apply.mock.lastCall[0];
    expect(patch).toMatchObject({ theme: DEFAULT_STATE.theme, deviceProfile: 'pixel', chatFontSize: 18, wallpaperImageDataUrl: image, headerColor: '#114477' });
    for (const key of ['statusTimeOverride', 'operatorName', 'batteryPercent', 'batteryHealth', 'batteryVisible', 'showMembers', 'groupTitle', 'script', 'selfName', 'tickStatus', 'speed']) {
      expect(patch).not.toHaveProperty(key);
    }
  });

  it('eski kayıtlı profilleri açar; sahne bilgilerini aday ayarlardan ayırır', () => {
    localStorage.setItem(KEY, JSON.stringify([{ name: 'Eski cihaz', settings: {
      theme: 'light', headerColor: '#ffeeaa', bubbleSize: 999, statusTimeOverride: '06:22',
      operatorName: 'Eski GSM', batteryPercent: 7, batteryVisible: false, showMembers: true,
    } }]));
    mount({ ...DEFAULT_STATE, deviceProfile: 'hyperos' });
    choose('Eski cihaz');
    expect(get('[data-candidate]').dataset.deviceProfile).toBe('classic');
    expect(get('[data-candidate] .profile-mini-battery').hidden).toBe(false);
    click('use');
    expect(apply.mock.lastCall[0]).toEqual({
      deviceProfile: 'classic', statusBarTextColor: null, bubbleSize: 90, theme: 'light', headerColor: '#ffeeaa',
    });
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
    expect(get('select').options).toHaveLength(DEVICE_PROFILES.length + 1);
    click('remove');
    click('confirm');
    mount();
    expect(get('select').options).toHaveLength(DEVICE_PROFILES.length);
  });

  it('boş veya hazır profil adıyla kaydetmez', () => {
    mount();
    for (const invalid of ['  ', ' Klasik ']) {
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
    expect(get('select').options).toHaveLength(DEVICE_PROFILES.length + 1);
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
