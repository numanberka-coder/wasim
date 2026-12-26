import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCharacterBehaviorDialog } from '../js/ui/character-behavior-dialog.js';
import { DEFAULT_CHARACTER_BEHAVIOR } from '../js/features/character-behavior-schema.js';

const people = ['Kant', 'Ben', 'Ada', 'ADA', 'Ece', 'Deniz'];
const profile = { ...DEFAULT_CHARACTER_BEHAVIOR, readDelayMs: 700 };
const behavior = { revision: 1, profiles: { Kant: profile } };
const original = JSON.stringify(behavior);
const timelineEntry = (name, index, overrides = {}) => ({
  event: { scriptLineId: 'line-' + index, type: 'msg', who: name, text: 'Merhaba' },
  index, startMs: index * 2000 + 100, endMs: index * 2000 + 1100,
  gapBeforeMs: 100, durationMs: 1000, typing: name === 'Ben' ? null : name,
  typingPause: null, manualStart: false, manualDuration: false, ...overrides,
});
const previewResult = {
  baseline: { durationMs: 3100, entries: [
    timelineEntry('Kant', 0, { manualStart: true }),
    timelineEntry('Ben', 1, { manualDuration: true }),
  ] },
  proposed: { durationMs: 3900, entries: [
    timelineEntry('Kant', 0, {
      manualStart: true, generatedDuration: true, durationMs: 1800, endMs: 1900,
      typingPause: { startMs: 500, endMs: 900 },
    }),
    timelineEntry('Ben', 1, { startMs: 2900, endMs: 3900, manualDuration: true }),
  ] },
  generatedCount: 1, pausedCount: 1,
};

let modal;
const onPreview = vi.fn();
const onApply = vi.fn();
const get = selector => modal.card.querySelector(selector);
const person = name => [...modal.card.querySelectorAll('[data-behavior-person]')].find(card => card.dataset.behaviorPerson === name);
const field = (name, key) => person(name).querySelector('[data-behavior-field="' + key + '"]');
const set = (input, value) => {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const toggle = name => person(name).querySelector('[data-behavior-enabled]').click();
const row = id => get('[data-behavior-line="' + id + '"]');
const open = extra => openCharacterBehaviorDialog({
  people, selfName: 'Ben', activeTitle: 'Felsefe Grubu', behavior, onPreview, onApply, ...extra,
});

describe('Karakter davranışları modalı', () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="open">Aç</button>';
    document.querySelector('#open').focus();
    onPreview.mockReset().mockReturnValue(previewResult);
    onApply.mockReset().mockReturnValue(true);
    modal = open();
  });
  afterEach(() => {
    modal?.close('test');
    document.body.replaceChildren();
    expect(JSON.stringify(behavior)).toBe(original);
  });

  it('kaydedilen profilleri taslak olarak açar; yeni profilleri yalnız onayla uygular', () => {
    expect(get('#characterBehaviorTitle').textContent).toBe('Felsefe Grubu');
    expect(get('#characterBehaviorPreview').textContent).toContain('Yeniden üret ve önizle');
    expect(get('#characterBehaviorApply').hidden).toBe(true);
    expect(get('#characterBehaviorApply').disabled).toBe(true);
    expect(person('Kant').querySelector('[data-behavior-enabled]').checked).toBe(true);
    expect(field('Kant', 'readDelayMs').value).toBe('700');
    expect(person('Ada').querySelector('[data-behavior-enabled]').checked).toBe(false);
    toggle('Ada');
    set(field('Ada', 'typingCps'), '15');
    set(field('Kant', 'pauseChance'), '50');
    get('#characterBehaviorPreview').click();
    expect(onPreview).toHaveBeenCalledWith({
      Kant: { ...profile, pauseChance: 50 },
      Ada: { ...DEFAULT_CHARACTER_BEHAVIOR, typingCps: 15 },
    });
    expect(get('#characterBehaviorReviewStep').hidden).toBe(false);
    expect(get('#characterBehaviorEditStep').hidden).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
    expect(get('#characterBehaviorApply').disabled).toBe(false);
    get('#characterBehaviorApply').click();
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0]).toBe(previewResult);
    expect(modal.overlay.classList.contains('is-closing')).toBe(true);
  });

  it('sayısal sınırları, boş değerleri ve ters yanıt aralığını reddeder', () => {
    set(field('Kant', 'readDelayMs'), '30001');
    expect(get('#characterBehaviorPreview').disabled).toBe(true);
    expect(get('#characterBehaviorStatus').textContent).toContain('0–30000');
    set(field('Kant', 'readDelayMs'), '0');
    set(field('Kant', 'typingCps'), '');
    expect(get('#characterBehaviorPreview').disabled).toBe(true);
    set(field('Kant', 'typingCps'), '1.5');
    expect(get('#characterBehaviorPreview').disabled).toBe(true);
    set(field('Kant', 'typingCps'), '40');
    set(field('Kant', 'replyMinMs'), '30000');
    expect(get('#characterBehaviorStatus').textContent).toContain('alt sınırı');
    expect(get('#characterBehaviorPreview').disabled).toBe(true);
    get('#characterBehaviorPreview').click();
    expect(onPreview).not.toHaveBeenCalled();
    set(field('Kant', 'replyMaxMs'), '30000');
    expect(get('#characterBehaviorPreview').disabled).toBe(false);
  });

  it('Ben profilinde yazıyor duraklaması ayarlarını göstermez, eksiksiz profil üretir', () => {
    toggle('Ben');
    expect(person('Ben').textContent).toContain('(Ben)');
    expect(person('Ben').textContent).toContain('gösterge');
    expect(field('Ben', 'pauseChance')).toBeNull();
    expect(field('Ben', 'pauseMs')).toBeNull();
    get('#characterBehaviorPreview').click();
    expect(onPreview.mock.calls[0][0].Ben).toEqual(DEFAULT_CHARACTER_BEHAVIOR);
  });

  it('önizleme toplam süreyi, elle ayarlanan zamanları ve duraklama aralığını gösterir', () => {
    get('#characterBehaviorPreview').click();
    expect(get('#characterBehaviorSummary').textContent).toContain('3,1 sn');
    expect(get('#characterBehaviorSummary').textContent).toContain('3,9 sn');
    expect(get('#characterBehaviorSummary').textContent).toContain('1 yazma duraklaması');
    expect(row('line-0').textContent).toContain('Önceki bekleme · Elle');
    expect(row('line-0').textContent).toContain('0,4 sn – 0,8 sn');
    expect(row('line-1').textContent).toContain('Gönderim süresi · Elle');
    expect(row('line-1').textContent).toContain('Ben');
    expect(row('line-0').dataset.behaviorChanged).toBe('true');
  });

  it('geri dönüldüğünde eski önizleme uygulanamaz, yeni değerler tekrar önizlenir', () => {
    get('#characterBehaviorPreview').click();
    get('#characterBehaviorBack').click();
    expect(get('#characterBehaviorReviewStep').hidden).toBe(true);
    get('#characterBehaviorApply').click();
    expect(onApply).not.toHaveBeenCalled();
    set(field('Kant', 'typingCps'), '20');
    const next = { ...previewResult, generatedCount: 2 };
    onPreview.mockReturnValue(next);
    get('#characterBehaviorPreview').click();
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(onPreview.mock.calls[1][0].Kant.typingCps).toBe(20);
    get('#characterBehaviorApply').click();
    expect(onApply.mock.calls[0][0]).toBe(next);
  });

  it('son profil kapatılınca eski üretilen zamanlar boş profil ile sıfırlanabilir', () => {
    set(field('Kant', 'readDelayMs'), '');
    expect(get('#characterBehaviorPreview').disabled).toBe(true);
    toggle('Kant');
    expect(get('#characterBehaviorPreview').disabled).toBe(false);
    get('#characterBehaviorPreview').click();
    expect(onPreview).toHaveBeenCalledWith({});
    expect(onApply).not.toHaveBeenCalled();
  });

  it('önizleme ve uygulama hatalarında taslağı kaybetmez', () => {
    toggle('Ece');
    onPreview.mockImplementationOnce(() => { throw new Error('Senaryo değişti.'); });
    get('#characterBehaviorPreview').click();
    expect(get('#characterBehaviorEditStep').hidden).toBe(false);
    expect(get('#characterBehaviorStatus').textContent).toContain('Senaryo değişti.');
    expect(person('Ece').querySelector('[data-behavior-enabled]').checked).toBe(true);
    get('#characterBehaviorPreview').click();
    onApply.mockImplementationOnce(() => { throw new Error('Tekrar dene.'); });
    get('#characterBehaviorApply').click();
    expect(get('#characterBehaviorReviewStep').hidden).toBe(false);
    expect(get('#characterBehaviorStatus').textContent).toContain('Tekrar dene.');
    expect(get('#characterBehaviorApply').disabled).toBe(false);
    get('#characterBehaviorApply').click();
    expect(modal.overlay.classList.contains('is-closing')).toBe(true);
  });

  it('uzun kişi listesinde arama ve değişen satır filtresi kullanılır', () => {
    expect(get('#characterBehaviorSearchPanel').hidden).toBe(false);
    set(get('#characterBehaviorSearch'), 'ada');
    expect(person('Ada').hidden).toBe(false);
    expect(person('ADA').hidden).toBe(false);
    expect(person('Kant').hidden).toBe(true);
    onPreview.mockReturnValue({
      ...previewResult,
      proposed: { ...previewResult.proposed, entries: [previewResult.proposed.entries[0], previewResult.baseline.entries[1]] },
    });
    get('#characterBehaviorPreview').click();
    get('#characterBehaviorFilter').click();
    expect(row('line-0').hidden).toBe(false);
    expect(row('line-1').hidden).toBe(true);
    get('#characterBehaviorFilter').click();
    expect(row('line-1').hidden).toBe(false);
  });

  it('Escape ile onaysız kapatır ve açan düğmeye odak döner', async () => {
    get('#characterBehaviorPreview').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => expect(modal.overlay.classList.contains('is-closing')).toBe(true));
    expect(onApply).not.toHaveBeenCalled();
    expect(document.activeElement.id).toBe('open');
  });
});
