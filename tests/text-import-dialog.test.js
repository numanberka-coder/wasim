import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openTextImportDialog } from '../js/ui/text-import-dialog.js';

const people = {
  Me: { avatar: '', color: '#abcdef' },
  Kant: { avatar: '', color: '#225588' },
  'Ada': { avatar: '' },
  'ADA': { avatar: '' },
};
const peopleBefore = JSON.stringify(people);
let modal;
const apply = vi.fn();
const openScenario = vi.fn();
const get = selector => modal.card.querySelector(selector);
const set = (selector, value, event = 'input') => {
  const field = typeof selector === 'string' ? get(selector) : selector;
  field.value = value;
  field.dispatchEvent(new Event(event, { bubbles: true }));
};
const review = source => {
  set('#textImportSource', source);
  get('#textImportPreview').click();
};
const findSpeaker = name => [...modal.card.querySelectorAll('[data-import-speaker]')].find(card => card.querySelector('strong').textContent === name);
const unresolvedRow = kind => get('[data-kind="' + kind + '"] [data-row-action]');

describe('Düz metin aktarım önizlemesi', () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="open">Aç</button>';
    document.querySelector('#open').focus();
    apply.mockReset().mockReturnValue(true);
    openScenario.mockReset();
    modal = openTextImportDialog({ people, selfName: 'Me', activeTitle: 'Felsefe Grubu', onApply: apply, onOpenScenario: openScenario });
  });
  afterEach(() => {
    modal?.close('test');
    document.body.replaceChildren();
    expect(JSON.stringify(people)).toBe(peopleBefore);
  });

  it('20 satır önizlenir, iki yeni kişi ve belirsiz satır onaydan önce değiştirilmez', async () => {
    const lines = Array.from({ length: 19 }, (_, index) => ['Kant', 'Ece', 'Deniz'][index % 3] + ': Mesaj ' + (index + 1));
    lines.splice(6, 0, 'Konuşmacı belirtilmemiş');
    review(lines.join('\n'));
    expect(get('#textImportReviewStep').hidden).toBe(false);
    expect(modal.card.querySelectorAll('[data-import-row]').length).toBe(20);
    expect(findSpeaker('Kant').querySelector('[data-target]').value).toBe('person:Kant');
    expect(findSpeaker('Ece').querySelector('[data-target]').value).toBe('new');
    expect(findSpeaker('Deniz').querySelector('[data-target]').value).toBe('new');
    expect(get('#textImportApply').disabled).toBe(true);
    expect(apply).not.toHaveBeenCalled();
    get('#textImportFilter').click();
    expect(get('[data-kind=message]').hidden).toBe(true);
    set(unresolvedRow('unknown'), 'skip', 'change');
    expect(get('#textImportApply').disabled).toBe(false);
    expect(get('#textImportSummary').textContent).toContain('19 mesaj');
    expect(get('#textImportSummary').textContent).toContain('2 yeni kişi');
    set(findSpeaker('Ece').querySelector('[data-name]'), 'Ece Yılmaz');
    set(findSpeaker('Ece').querySelector('[data-color]'), '#123456');
    get('#textImportApply').click();
    await vi.waitFor(() => expect(modal.overlay.classList.contains('is-closing')).toBe(true));
    expect(apply).toHaveBeenCalledTimes(1);
    const payload = apply.mock.calls[0][0];
    expect(payload.destination).toBe('append');
    expect(payload.script).toContain('Ece Yılmaz: Mesaj 2');
    expect(payload.script).not.toContain('Konuşmacı belirtilmemiş');
    expect(Object.keys(payload.newPeople).sort()).toEqual(['Deniz', 'Ece Yılmaz']);
    expect(payload.newPeople['Ece Yılmaz'].color).toBe('#123456');
    expect(payload.messageCount).toBe(19);
    expect(payload.skippedCount).toBe(1);
  });

  it('var olan Ben kişisine eşler ve ayrı sohbet için ad ister', async () => {
    review('Ben: Merhaba\nKant: Nasılsın?');
    expect(findSpeaker('Ben').querySelector('[data-target]').value).toBe('person:Me');
    expect(findSpeaker('Ben').querySelector('option[value="person:Me"]').textContent).toBe('Ben (Me)');
    set('#textImportDestination', 'new', 'change');
    expect(get('#textImportNewTitle').hidden).toBe(false);
    expect(get('#textImportApply').disabled).toBe(true);
    set('#textImportTitle', ' Yeni grup ');
    expect(get('#textImportApply').disabled).toBe(false);
    get('#textImportApply').click();
    await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(apply.mock.calls[0][0]).toMatchObject({ destination: 'new', title: 'Yeni grup', messageCount: 2, newPeople: {} });
    expect(apply.mock.calls[0][0].script).toContain('Me: Merhaba');
  });

  it('benzer kişi adını açıkça seçtirir', () => {
    review('ada: Selam');
    const choice = findSpeaker('ada').querySelector('[data-target]');
    expect(choice.value).toBe('');
    expect(get('#textImportApply').disabled).toBe(true);
    set(choice, 'person:ADA', 'change');
    expect(get('#textImportApply').disabled).toBe(false);
    expect(get('#textImportScript').textContent).toContain('ADA: Selam');
  });

  it('devam satırına ekleme, komut satırına yalnız atlama kararı sunar', async () => {
    review('Kant: Satır 1\n  Satır 2\n@wait 500\nMe: Tamam');
    const continuation = unresolvedRow('continuation');
    const command = unresolvedRow('command');
    expect(get('#textImportApply').disabled).toBe(true);
    expect([...command.options].map(o => o.value)).toEqual(['', 'skip']);
    set(continuation, 'attach', 'change');
    set(command, 'skip', 'change');
    get('#textImportApply').click();
    await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(apply.mock.calls[0][0].script).toContain('Kant: Satır 1 Satır 2');
    expect(apply.mock.calls[0][0].script).not.toContain('@wait');
  });

  it('metni düzenlemeye dönünce seçimleri korur; yeni metinde eski kararları kullanmaz', () => {
    review('Yeni: Merhaba\nbelirsiz');
    set(unresolvedRow('unknown'), 'skip', 'change');
    get('#textImportBack').click();
    expect(get('#textImportSource').value).toBe('Yeni: Merhaba\nbelirsiz');
    get('#textImportPreview').click();
    expect(unresolvedRow('unknown').value).toBe('skip');
    get('#textImportBack').click();
    review('Farklı: Merhaba\nbelirsiz');
    expect(unresolvedRow('unknown').value).toBe('');
    expect(get('#textImportApply').disabled).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });

  it('komutlu düzenleyici ayrı açılır ve dolu kaynak metni sessizce atılmaz', () => {
    expect(get('#textImportPreview').disabled).toBe(true);
    set('#textImportSource', '@wait 3');
    expect(get('#textImportOpenScenario').disabled).toBe(true);
    get('#textImportOpenScenario').click();
    expect(openScenario).not.toHaveBeenCalled();
    set('#textImportSource', '');
    get('#textImportOpenScenario').click();
    expect(openScenario).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();
  });

  it('Escape ile iptal ham metni bırakmaz ve aktarım yapmaz', () => {
    review('Kant: Selam\nYeni: Gizli taslak');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(modal.overlay.classList.contains('is-closing')).toBe(true);
    expect(get('#textImportSource').value).toBe('');
    expect(get('#textImportRows').childElementCount).toBe(0);
    expect(apply).not.toHaveBeenCalled();
    expect(document.activeElement.id).toBe('open');
  });

  it('aktarım hatasında seçimleri korur ve kullanıcıya tekrar deneme olanağı verir', async () => {
    apply.mockImplementationOnce(() => { throw new Error('Proje değişti. Tekrar dene.'); });
    review('Kant: Merhaba');
    get('#textImportApply').click();
    await vi.waitFor(() => expect(get('#textImportStatus').textContent).toContain('Proje değişti.'));
    expect(get('#textImportReviewStep').hidden).toBe(false);
    expect(get('#textImportApply').disabled).toBe(false);
    expect(modal.overlay.classList.contains('is-closing')).toBe(false);
    get('#textImportApply').click();
    await vi.waitFor(() => expect(modal.overlay.classList.contains('is-closing')).toBe(true));
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('sınır dışı kaynak gösterilir ve önizleme açılmaz', () => {
    review('Kant: ' + 'a'.repeat(100001));
    expect(get('#textImportReviewStep').hidden).toBe(true);
    expect(get('#textImportStatus').textContent).not.toBe('');
    expect(apply).not.toHaveBeenCalled();
  });
});
