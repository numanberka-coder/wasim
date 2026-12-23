import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openReferenceProfileWizard } from '../js/ui/reference-profile-wizard.js';
import { decodeReferenceImage } from '../js/features/reference-profile.js';

vi.mock('../js/features/reference-profile.js', async original => ({
  ...await original(),
  decodeReferenceImage: vi.fn(),
}));

let modal, canvas;
const save = vi.fn();
const get = s => modal.card.querySelector(s);
const event = (field, type = 'input') => field.dispatchEvent(new Event(type, { bubbles: true }));
const update = (selector, value, type) => { const field = get(selector); field.value = value; event(field, type); };

function makeImage() {
  const c = document.createElement('canvas');
  c.width = 400; c.height = 800;
  const data = new Uint8ClampedArray(64 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([34, 102, 153, 255], i);
  c.getContext = vi.fn(() => ({ getImageData: vi.fn(() => ({ data })) }));
  return { canvas: c, sourceWidth: 800, sourceHeight: 1600 };
}
function chooseFile() {
  const f = get('#referenceFile');
  Object.defineProperty(f, 'files', { configurable: true, value: [new File(['NOT A REAL IMAGE'], 'private-name.png', { type: 'image/png' })] });
  event(f, 'change');
}
async function load() {
  chooseFile();
  await vi.waitFor(() => expect(get('#referenceMark').hidden).toBe(false));
}
function chooseRegion(id, rect) {
  update('#referenceRegion', id, 'change');
  ['#referenceX', '#referenceY', '#referenceWidth', '#referenceHeight'].forEach((selector, i) => update(selector, String(rect[i])));
}
function suggestion(id) { return get(`[data-suggestion="${id}"]`); }
function approve(id) { suggestion(id).querySelector('[data-approve]').click(); }

describe('Faz 73 yerel referans profili sihirbazı', () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="opener">Aç</button>';
    document.getElementById('opener').focus();
    save.mockReset().mockReturnValue(true);
    const image = makeImage();
    canvas = image.canvas;
    decodeReferenceImage.mockReset().mockResolvedValue(image);
    modal = openReferenceProfileWizard({ save });
  });
  afterEach(() => {
    modal?.close('after-test');
    document.body.replaceChildren();
  });

  it('yalnız açıkça onaylanan alanlar ve özel profil adını iletir; resim kaydedilmez', async () => {
    expect(get('#referenceReview').hidden).toBe(true);
    await load();
    expect(get('#referenceDimensions').textContent).toBe('800 × 1600 piksel');
    expect(get('#referenceFile').value).toBe('');
    chooseRegion('statusBarColor', [10, 20, 100, 50]);
    expect(get('.reference-selection').style.left).toBe('1.25%');
    get('#referenceSample').click();
    chooseRegion('headerColor', [10, 100, 100, 50]);
    get('#referenceSample').click();
    get('#referenceReview').click();
    expect(suggestion('statusBarColor').querySelector('[data-value]').value).toBe('#226699');
    expect(suggestion('statusBarColor').querySelector('[data-alternative]')).toBeNull();
    expect(suggestion('statusBarColor').querySelector('[data-approve]').checked).toBe(false);
    expect(suggestion('headerColor').querySelector('[data-approve]').checked).toBe(false);
    expect(get('#referenceSave').disabled).toBe(true);
    approve('statusBarColor');
    expect(get('#referenceSave').disabled).toBe(false);
    const themeControl = suggestion('theme').querySelector('[data-value]');
    themeControl.value = 'light'; event(themeControl);
    expect(suggestion('theme').querySelector('[data-approve]').checked).toBe(false);
    approve('theme');
    update('#referenceProfileName', 'Açık referans');
    expect(save).not.toHaveBeenCalled();
    get('#referenceSave').click();
    expect(save).toHaveBeenCalledWith('Açık referans', { statusBarColor: '#226699', theme: 'light' });
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(canvas.isConnected).toBe(false);
    expect(get('#referenceFile').value).toBe('');
  });

  it('bilinen ölçek ister, ölçüyü yaklaşık önerir ve düzenleme sonrası yeniden onay gerektirir', async () => {
    await load();
    chooseRegion('statusBarHeight', [0, 0, 800, 72]);
    expect(get('#referenceSample').disabled).toBe(true);
    update('#referenceScale', '2');
    expect(get('#referenceSample').disabled).toBe(false);
    get('#referenceSample').click();
    get('#referenceReview').click();
    const proposal = suggestion('statusBarHeight');
    expect(proposal.querySelector('[data-value]').value).toBe('36');
    approve('statusBarHeight');
    const field = proposal.querySelector('[data-value]');
    field.value = '40'; event(field);
    expect(proposal.querySelector('[data-approve]').checked).toBe(false);
    expect(get('#referenceSave').disabled).toBe(true);
    approve('statusBarHeight');
    get('#referenceBack').click();
    update('#referenceScale', '3');
    expect(get('#referenceReview').disabled).toBe(true);
    get('#referenceSample').click();
    get('#referenceReview').click();
    expect(suggestion('statusBarHeight').querySelector('[data-value]').value).toBe('24');
    expect(suggestion('statusBarHeight').querySelector('[data-approve]').checked).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it('geçersiz koordinatları reddeder, depolama hatasında modalı açık tutar', async () => {
    await load();
    chooseRegion('bubbleOutColor', [799, 0, 10, 100]);
    expect(get('#referenceSample').disabled).toBe(true);
    expect(get('#referenceStatus').textContent).toContain('Koordinatlar');
    chooseRegion('bubbleOutColor', [600, 200, 100, 100]);
    get('#referenceSample').click();
    get('#referenceReview').click();
    approve('bubbleOutColor');
    save.mockReturnValue('Bu ad kullanılıyor.');
    update('#referenceProfileName', 'Profil');
    get('#referenceSave').click();
    expect(get('#referenceStatus').textContent).toBe('Bu ad kullanılıyor.');
    expect(canvas.width).toBe(400);
    expect(get('#referenceReviewStep').hidden).toBe(false);
    modal.close();
    expect(canvas.width).toBe(0);
  });

  it('karışık renk örneğinde alternatifleri sunar ve her tonu yeniden onaylatır', async () => {
    const data = new Uint8ClampedArray(64 * 4);
    for (let i = 0; i < data.length; i += 4) data.set(i < data.length / 2 ? [0, 0, 0, 255] : [255, 255, 255, 255], i);
    canvas.getContext = vi.fn(() => ({ getImageData: () => ({ data }) }));
    await load();
    chooseRegion('wallpaperColor', [20, 500, 100, 100]);
    get('#referenceSample').click();
    get('#referenceReview').click();
    const row = suggestion('wallpaperColor');
    expect(row.textContent).toContain('Belirsiz');
    expect(row.querySelector('[data-approve]').checked).toBe(false);
    const choices = row.querySelector('[data-alternative]');
    expect([...choices.options].map(option => option.value)).toEqual(['', '#000000', '#ffffff']);
    approve('wallpaperColor');
    choices.value = '#ffffff'; event(choices, 'change');
    expect(row.querySelector('[data-value]').value).toBe('#ffffff');
    expect(row.querySelector('[data-approve]').checked).toBe(false);
    approve('wallpaperColor');
    update('#referenceProfileName', 'Karışık');
    get('#referenceSave').click();
    expect(save).toHaveBeenCalledWith('Karışık', { wallpaperColor: '#ffffff', wallpaperPreset: 'custom-color' });
  });

  it('örneklenmiş bölge değişirse eski onayı ve öneriyi saklamaz', async () => {
    await load();
    chooseRegion('headerColor', [0, 100, 600, 70]);
    get('#referenceSample').click();
    get('#referenceReview').click();
    approve('headerColor');
    get('#referenceBack').click();
    expect(get('#referenceReview').disabled).toBe(false);
    update('#referenceY', '120');
    expect(get('#referenceReview').disabled).toBe(true);
    expect(get('#referenceLatest').textContent).toBe('');
    get('#referenceSample').click();
    get('#referenceReview').click();
    expect(suggestion('headerColor').querySelector('[data-approve]').checked).toBe(false);
    expect(get('#referenceSave').disabled).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it('iptal sırasında tamamlanan geç yüklemeyi göstermez ve serbest bırakır', async () => {
    let resolve;
    decodeReferenceImage.mockReturnValue(new Promise(done => { resolve = done; }));
    chooseFile();
    modal.close();
    expect(decodeReferenceImage.mock.calls[0][1].signal.aborted).toBe(true);
    resolve({ canvas, sourceWidth: 800, sourceHeight: 1600 });
    await vi.waitFor(() => expect(canvas.width).toBe(0));
    expect(canvas.isConnected).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it('kaynak görsel kaldırılınca onaylı önerileri ve ölçü ölçeğini de siler', async () => {
    await load();
    chooseRegion('wallpaperColor', [10, 1200, 140, 100]);
    get('#referenceSample').click();
    get('#referenceReview').click();
    approve('wallpaperColor');
    get('#referenceBack').click();
    update('#referenceScale', '2');
    get('#referenceDiscard').click();
    expect(canvas.width).toBe(0);
    expect(get('#referenceMark').hidden).toBe(true);
    expect(get('#referenceReviewStep').hidden).toBe(true);
    expect(get('#referenceScale').value).toBe('');
    expect(get('#referenceSuggestions').children.length).toBe(0);
    expect(save).not.toHaveBeenCalled();
  });
});
