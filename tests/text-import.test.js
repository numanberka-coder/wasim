import { describe, expect, it } from 'vitest';
import {
  NEW_TARGET, UNRESOLVED_TARGET, personTarget, TEXT_IMPORT_LIMITS,
  isImportPersonName, samePersonName, normalizePersonName, parseTextImport, buildTextImport,
} from '../js/features/text-import.js';
import { EventType, parseScriptDetailed } from '../js/features/script-parser.js';

const people = { Me: { avatar: '', color: '#7dd3fc' }, Kant: { avatar: 'old-avatar' }, Nietzsche: { avatar: '' } };
const options = { people, selfName: 'Me' };
const errorText = result => result.errors.join('\n');
const find = (preview, name) => preview.speakers.find(speaker => speaker.name === name);

describe('plain-text conversation import', () => {
  it('previews a 20-line fixture, two newcomers, known people, Ben and one ambiguous line without mutation', () => {
    const source = [
      'Kant: Merhaba!', 'Nietzsche: İyi akşamlar.', 'Ada: Merhaba.',
      'Bora: Nasılsınız?', 'Ben: İyiyim.', 'Kant: Ben de.', 'Ada: Saat 12:30.',
      'Bora: Bir şey soracağım.', 'Ben: Buyur.', 'Nietzsche: Dinliyoruz.',
      'Ada: Bir plan var.', 'Kant: Ayrıntı?', 'Bora: Sonra anlatırım.',
      'Ben: Peki.', 'Ada: Yarın görüşürüz.', 'Kant: Tamam.',
      'Bora: Anlaştık.', 'Nietzsche: Görüşürüz.', 'Ben: Hoşça kalın.',
      'Bu satırın göndericisi bilinmiyor.',
    ].join('\n');
    const before = JSON.stringify(people);
    const preview = parseTextImport(source, options);
    expect(preview.error).toBeNull();
    expect(preview.rows).toHaveLength(20);
    expect(preview.rows.filter(row => row.kind === 'message')).toHaveLength(19);
    expect(preview.rows.at(-1)).toMatchObject({ id: 'row-20', kind: 'unknown', attachable: true });
    expect(find(preview, 'Kant').suggestedTarget).toBe(personTarget('Kant'));
    expect(find(preview, 'Ben').suggestedTarget).toBe(personTarget('Me'));
    expect(find(preview, 'Ada').suggestedTarget).toBe(NEW_TARGET);
    expect(find(preview, 'Bora').suggestedTarget).toBe(NEW_TARGET);
    expect(find(preview, 'Ada').color).not.toBe(find(preview, 'Bora').color);
    expect(buildTextImport(preview, options)).toMatchObject({ script: '', newPeople: {}, messageCount: 19 });
    const result = buildTextImport(preview, { ...options, rowActions: { 'row-20': 'skip' } });
    expect(result.errors).toEqual([]);
    expect(result.messageCount).toBe(19);
    expect(result.skippedCount).toBe(1);
    expect(Object.keys(result.newPeople)).toEqual(['Ada', 'Bora']);
    expect(result.newPeople.Ada).toEqual({ avatar: '', color: find(preview, 'Ada').color });
    expect(result.newPeople.Bora).toEqual({ avatar: '', color: find(preview, 'Bora').color });
    const { events, issues } = parseScriptDetailed(result.script);
    expect(issues).toEqual([]);
    expect(events).toHaveLength(19);
    expect(events.every(event => event.type === EventType.MESSAGE && !event.kind && !event.replyTo)).toBe(true);
    expect(events[6].text).toBe('Saat 12:30.');
    expect(events[4].who).toBe('Me');
    expect(JSON.stringify(people)).toBe(before);
    expect(parseTextImport(source, options)).toEqual(preview);
  });

  it('requires individual decisions for continuations and unknown lines, never crosses blank/command borders', () => {
    const preview = parseTextImport('Kant: İlk satır\r\n  İkinci satır\rAçıklama\n\nBağımsız satır\n@wait 300\nDevam edemez\nBen: Son', options);
    expect(preview.rows.map(row => [row.lineNumber, row.kind, row.attachable])).toEqual([
      [1, 'message', undefined], [2, 'continuation', true], [3, 'unknown', true],
      [5, 'unknown', false], [6, 'command', false], [7, 'unknown', false], [8, 'message', undefined],
    ]);
    expect(buildTextImport(preview, options).errors).toHaveLength(5);
    const rowActions = { 'row-2': 'attach', 'row-3': 'attach', 'row-5': 'skip', 'row-6': 'skip', 'row-7': 'skip' };
    const result = buildTextImport(preview, { ...options, rowActions });
    expect(result).toEqual({
      script: 'Kant: İlk satır İkinci satır Açıklama\nMe: Son',
      newPeople: {}, messageCount: 2, skippedCount: 3, errors: [],
    });
    expect(errorText(buildTextImport(preview, { ...options, rowActions: { ...rowActions, 'row-5': 'attach' } }))).toContain('5. satır');
    expect(errorText(buildTextImport(preview, { ...options, rowActions: { ...rowActions, 'row-6': 'attach' } }))).toContain('6. satır');
  });

  it('does not interpret commands, reply syntax or interactive blocks as plain-message events', () => {
    const preview = parseTextImport([
      '@add Ali', '@unknown xx', '#block', 'trigger: hi', 'alias: hey', '---',
      'Kant > Nietzsche: Yanıt', 'Kant: @wait 500', 'Kant: 3 > 2: doğru', 'Kant: Dikkat:',
    ].join('\n'), options);
    expect(preview.rows.slice(0, 7).every(row => row.kind === 'command')).toBe(true);
    const rowActions = Object.fromEntries(preview.rows.slice(0, 7).map(row => [row.id, 'skip']));
    const result = buildTextImport(preview, { ...options, rowActions });
    expect(result.script).toBe('Kant: @wait 500\nKant: 3 > 2: doğru\nKant: Dikkat:');
    expect(result.errors).toEqual([]);
    expect(parseScriptDetailed(result.script).events.map(event => event.text)).toEqual(['@wait 500', '3 > 2: doğru', 'Dikkat:']);
  });

  it('matches Unicode and Turkish names while preserving exact known person keys', () => {
    const model = { people: { 'İpek': {}, 'Çağla': {}, Nietzsche: {} }, selfName: 'Benim' };
    const preview = parseTextImport('ipek: a\nÇağla: b\nNIETZSCHE: c\nBen: d', model);
    expect(normalizePersonName('  İPEK   YILMAZ  ')).toBe('ipek yılmaz');
    expect(samePersonName('NIETZSCHE', 'Nietzsche')).toBe(true);
    expect(preview.speakers.map(speaker => speaker.suggestedTarget)).toEqual([
      personTarget('İpek'), personTarget('Çağla'), personTarget('Nietzsche'), personTarget('Benim'),
    ]);
    expect(buildTextImport(preview, model)).toMatchObject({
      script: 'İpek: a\nÇağla: b\nNietzsche: c\nBenim: d', errors: [], newPeople: {},
    });
  });

  it('flags existing same-name/case collisions even for exact matches, never auto-merges source aliases', () => {
    const model = { people: { Ayşe: {}, AYŞE: {}, Bora: {} }, selfName: '' };
    const preview = parseTextImport('Ayşe: bir\nayşe: iki\nBora: üç\nBORA: dört\nYeni: beş\nYENİ: altı', model);
    expect(preview.speakers.every(speaker => speaker.ambiguous && speaker.suggestedTarget === UNRESOLVED_TARGET)).toBe(true);
    expect(find(preview, 'Ayşe').matches).toEqual(['Ayşe', 'AYŞE']);
    expect(find(preview, 'Bora').matches).toEqual(['Bora']);
    expect(buildTextImport(preview, model).errors).toHaveLength(6);
    const targets = Object.fromEntries(preview.speakers.map(speaker => [
      speaker.id,
      samePersonName(speaker.name, 'Ayşe') ? personTarget('Ayşe')
        : samePersonName(speaker.name, 'Bora') ? personTarget('Bora') : NEW_TARGET,
    ]));
    expect(errorText(buildTextImport(preview, { ...model, targets }))).toContain('Bu ad zaten kullanılıyor');
    const names = { [find(preview, 'YENİ').id]: 'Yeni 2' };
    expect(buildTextImport(preview, { ...model, targets, names })).toMatchObject({
      script: 'Ayşe: bir\nAyşe: iki\nBora: üç\nBora: dört\nYeni: beş\nYeni 2: altı',
      errors: [], messageCount: 6,
    });
  });

  it('can explicitly map an imported name to Ben without changing current identity', () => {
    const preview = parseTextImport('Kişi: Selam\nBen: Yanıt', options);
    const target = personTarget('Me');
    const result = buildTextImport(preview, { ...options, targets: { [find(preview, 'Kişi').id]: target } });
    expect(result).toMatchObject({ script: 'Me: Selam\nMe: Yanıt', newPeople: {}, errors: [] });
    expect(options.selfName).toBe('Me');
    const other = { people: { Ben: {}, Me: {} }, selfName: 'Me' };
    expect(find(parseTextImport('Ben: Selam', other), 'Ben').suggestedTarget).toBe(personTarget('Ben'));
  });

  it('accepts user-edited new person names/colors, rejects stale person choices and normalized collisions', () => {
    const preview = parseTextImport('Yeni: Bir\nBaşka: İki', options);
    const first = preview.speakers[0].id;
    const choice = { names: { [first]: '  Yeni Ad  ' }, colors: { [first]: '#AABBCC' } };
    expect(buildTextImport(preview, { ...options, ...choice })).toMatchObject({
      script: 'Yeni Ad: Bir\nBaşka: İki', newPeople: { 'Yeni Ad': { avatar: '', color: '#aabbcc' } }, errors: [],
    });
    expect(errorText(buildTextImport(preview, { ...options, targets: { [first]: personTarget('Silinen') } }))).toContain('Bir kişi eşleştirin');
    expect(errorText(buildTextImport(preview, { ...options, names: { [first]: 'KANT' } }))).toContain('Bu ad zaten kullanılıyor');
    expect(errorText(buildTextImport(preview, { ...options, colors: { [first]: 'red' } }))).toContain('Geçerli bir renk');
  });

  it('blocks reserved/prototype keys, command-like or malformed person names and inherited choices', () => {
    for (const name of ['__proto__', 'constructor', 'prototype', 'toString', 'TRIGGER', 'alias', '@sistem', '#başlık',
      'a:b', 'a > b', ' başta boşluk', 'a\nb', 'a\u202e', '"Alıntı"', '＠komut', '：']) {
      expect(isImportPersonName(name), name).toBe(false);
    }
    const preview = parseTextImport('__proto__: Mesaj\nconstructor: Mesaj', options);
    expect(preview.speakers.every(speaker => speaker.suggestedTarget === UNRESOLVED_TARGET)).toBe(true);
    const targets = Object.fromEntries(preview.speakers.map(speaker => [speaker.id, NEW_TARGET]));
    expect(buildTextImport(preview, { ...options, targets })).toMatchObject({ script: '', newPeople: {} });
    expect({}.polluted).toBeUndefined();
    const safe = parseTextImport('Kant: Mesaj', options);
    const inherited = Object.create({ [safe.speakers[0].id]: NEW_TARGET });
    expect(buildTextImport(safe, { ...options, targets: inherited }).script).toBe('Kant: Mesaj');
    const result = buildTextImport(safe, { ...options, targets: { [safe.speakers[0].id]: 'person:__proto__' } });
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('separates standalone addresses, timestamps and colonless rows from named messages', () => {
    const preview = parseTextImport('https://example.test\n12:30\nKant: https://example.test:8080\n  devam', options);
    expect(preview.rows.map(row => row.kind)).toEqual(['unknown', 'unknown', 'message', 'continuation']);
    expect(preview.speakers.map(speaker => speaker.name)).toEqual(['Kant']);
    const rowActions = { 'row-1': 'skip', 'row-2': 'skip', 'row-4': 'attach' };
    expect(buildTextImport(preview, { ...options, rowActions }).script).toBe('Kant: https://example.test:8080 devam');
    const dated = parseTextImport('[23.12.2026, 10:12] Kant: Mesaj\n23/12/2026, 10:12 - Kant: Mesaj', options);
    expect(dated.rows.every(row => row.kind === 'unknown' && !row.attachable)).toBe(true);
    expect(dated.speakers).toEqual([]);
  });

  it('rejects empty, oversized input, too many speakers, and oversized joined messages', () => {
    const limits = TEXT_IMPORT_LIMITS;
    expect(parseTextImport('  ').error).toBeTruthy();
    expect(parseTextImport('Kant: a\x00b').error).toContain('kontrol');
    expect(parseTextImport('x'.repeat(limits.maxChars + 1)).error).toContain('100.000');
    expect(parseTextImport(Array(limits.maxLines + 1).fill('A: b').join('\n')).error).toContain('500');
    expect(parseTextImport(Array.from({ length: limits.maxSpeakers + 1 }, (_, i) => 'Kişi ' + i + ': x').join('\n')).error).toContain('100 farklı');
    expect(parseTextImport('A: ' + 'x'.repeat(limits.maxMessageLength + 1)).error).toContain('8.000');
    const preview = parseTextImport('A: ' + 'x'.repeat(limits.maxMessageLength) + '\n  y');
    expect(errorText(buildTextImport(preview, { rowActions: { 'row-2': 'attach' } }))).toContain('8.000');
    expect(buildTextImport(parseTextImport('@wait 1'), { rowActions: { 'row-1': 'skip' } }).errors).toContain('Aktarılabilecek mesaj yok.');
    expect(buildTextImport({}).errors).toContain('Önizleme geçersiz. Metni yeniden ayrıştırın.');
  });
});
