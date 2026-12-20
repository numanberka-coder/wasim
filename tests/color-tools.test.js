import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { state } from '../js/state.js';
import { initColorTools, normalizeHex, contrastRatio, paletteFromPixels } from '../js/ui/color-tools.js';

const find = selector => document.querySelector(selector);

describe('Görünüm renk araçları', () => {
  let cleanup;
  beforeEach(() => {
    state.reset();
    localStorage.clear();
    document.body.innerHTML = `<section id="settings">
      <label for="bubbleOutColorInput">Giden balon</label>
      <input id="bubbleOutColorInput" type="color">
      <input id="headerColorInput" type="color">
      <input id="headerIconColorInput" type="color">
      <input id="statusBarColorInput" type="color">
    </section>`;
    find('#bubbleOutColorInput').addEventListener('input', e => state.set('settings.bubbleOutColor', e.target.value));
    cleanup = initColorTools();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('accepts three or six digits, with or without the hash', () => {
    expect(normalizeHex(' #Ac3 ')).toBe('#aacc33');
    expect(normalizeHex('A1b2C3')).toBe('#a1b2c3');
    for (const value of ['#12345678', 'ABCDE', 'www', '']) expect(normalizeHex(value)).toBeNull();
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
  });

  it('commits valid HEX via the existing color picker and rejects invalid drafts', () => {
    const input = find('.color-hex');
    input.value = 'BAD!';
    input.dispatchEvent(new Event('change'));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(state.get('settings.bubbleOutColor')).toBeNull();
    input.value = 'bcd';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(state.get('settings.bubbleOutColor')).toBe('#bbccdd');
    expect(find('#bubbleOutColorInput').value).toBe('#bbccdd');
    expect(find('.color-feedback').textContent).toContain('kontrast');
  });

  it('tracks chat theme independently of the editor and reverts to the correct defaults', () => {
    state.set('settings.bubbleOutColor', '#ffffff');
    expect(find('.color-feedback').textContent).toContain('kontrast');
    state.set('settings.theme', 'light');
    expect(find('.color-feedback').textContent).toBe('');
    expect(find('#headerIconColorInput').value).toBe('#ffffff');
    state.set('settings.bubbleOutColor', null);
    expect(find('.color-hex').value).toBe('#D4F5E2');
    state.set('settings.headerColor', '#8899aa');
    expect(find('#statusBarColorInput').value).toBe('#8899aa');
  });

  it('retains the last five different colors and applies a swatch to the native input', () => {
    find('.color-fields button').click();
    const input = find('#bubbleOutColorInput');
    for (const hex of ['#abcdef','#112233','#aaeecc','#334455','#ffeedd','#223344','#223344']) {
      input.value = hex;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    }
    const recent = find('[aria-label="Son kullanılanlar"]');
    expect(recent.children).toHaveLength(5);
    expect(recent.firstChild.dataset.color).toBe('#223344');
    recent.lastChild.click();
    expect(state.get('settings.bubbleOutColor')).toBe('#112233');
    expect(find('.color-hex').value).toBe('#112233');
  });

  it('combines similar tones, skips transparent pixels and loads only local images', async () => {
    const data = [0,255,0,0, 220,0,0,255, 222,0,0,255, 0,0,255,255];
    expect(paletteFromPixels(data)).toEqual(['#dd0000','#0000ff']);
    vi.stubGlobal('Image', class { decode() { return Promise.resolve(); } });
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage() {}, getImageData() { return { data }; },
    });
    find('.color-fields button').click();
    state.set('settings.wallpaperImageDataUrl', 'https://example.org/test.png');
    await Promise.resolve();
    expect(context).not.toHaveBeenCalled();
    state.set('settings.wallpaperImageDataUrl', 'data:image/png;base64,AA==');
    await vi.waitFor(() => expect(find('[aria-label="Duvar kâğıdından"]')).toBeTruthy());
    find('[aria-label="Duvar kâğıdından"] button').click();
    expect(state.get('settings.bubbleOutColor')).toBe('#dd0000');
    state.set('settings.wallpaperImageDataUrl', null);
    expect(find('[aria-label="Duvar kâğıdından"]')).toBeNull();
  });
});
