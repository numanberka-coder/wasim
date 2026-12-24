import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { state } from '../js/state.js';
import { DEFAULT_SCRIPT } from '../js/config.js';
import { createExportSnapshot, selectExportRows } from '../js/features/export-snapshot.js';
import { messageReference, resolveMessageTarget } from '../js/features/script-identity.js';
import { loadScript, handleEvent, clearPlaybackQueue } from '../js/features/player.js';

const snapshotOf = (lines, overrides = {}) => createExportSnapshot({
  scenario: {
    text: lines.join('\n'),
    ids: lines.map((_, i) => 'line-' + i),
    times: {},
  },
  history: [], live: false, chatBody: null, selfName: 'Me', fallbackTime: '13:04',
  settings: { auto: true, baseTime: '23:56', increment: 2 },
  ...overrides,
});

describe('export-only conversation snapshot', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    state.reset();
  });

  it('projects the entire example script before playback without changing state or the supplied DOM', () => {
    state.setScenario(DEFAULT_SCRIPT, null, true);
    state.set('messageTimes', { auto: true, baseTime: '12:00', increment: 1 }, true);
    document.body.innerHTML = '<div id="chatBody"><div class="day-divider">Bugün</div></div>';
    const before = {
      script: state.getScenario(), messages: JSON.stringify(state.get('messages')),
      active: [...state.get('active')], queue: state.get('player.queue'),
      html: document.body.innerHTML,
    };
    const listener = vi.fn();
    const stop = state.subscribe(listener);
    const snapshot = createExportSnapshot();
    stop();

    expect(snapshot.source).toBe('scenario');
    expect(snapshot.messages.map(m => m.speaker)).toEqual(['Aristoteles', 'Nietzsche', 'Kant', 'Diogenes', 'Me']);
    expect(snapshot.messages[1].reactions).toEqual([{ who: 'Diogenes', emoji: '😂' }]);
    expect(snapshot.messages[2].replyTo).toBe('Nietzsche');
    expect(snapshot.messages.map(m => m.time)).toEqual(['12:00', '12:01', '12:02', '12:03', '12:04']);
    expect(snapshot.rows.filter(r => r.kind === 'system').map(r => r.text)).toEqual([
      'Aristoteles gruba katıldı', 'Nietzsche gruba katıldı', 'Kant gruba katıldı',
      'Diogenes gruba katıldı', 'Diogenes gruptan çıktı', 'Nietzsche mesajını sildi',
    ]);
    expect(snapshot.messageCount).toBe(5);
    expect(snapshot.omitted).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    expect(state.getScenario()).toEqual(before.script);
    expect(JSON.stringify(state.get('messages'))).toBe(before.messages);
    expect([...state.get('active')]).toEqual(before.active);
    expect(state.get('player.queue')).toBe(before.queue);
    expect(document.body.innerHTML).toBe(before.html);
  });

  it('uses an explicitly imported speaker color in authored export while old people keep automatic colors', () => {
    state.set('people', { Me: { avatar: '', color: '#f00000' }, Ali: { avatar: '', color: '#123abc' }, Veli: { avatar: '' }, Test: { avatar: '', color: 'url(bad)' } }, true);
    const snapshot = snapshotOf(['Ali: Merhaba', 'Me > Ali: Yanıt', 'Veli: Selam', 'Test: Merhaba']);
    expect(snapshot.messages[0].exportSpeakerColor).toBe('#123abc');
    expect(snapshot.messages[1].exportReplyColor).toBe('#123abc');
    expect(snapshot.messages[1].exportSpeakerColor).toBe('var(--wa-text)');
    expect(snapshot.messages[2].exportSpeakerColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(snapshot.messages[3].exportSpeakerColor).toMatch(/^#[0-9a-f]{6}$/i);
    state.addActive('Ali');
    expect(state.getColorForSpeaker('Ali')).toBe('#123abc');
    expect(state.getColorForSpeaker('Me')).toBe('var(--wa-text)');
  });

  it('matches the real immediate player for the same unplayed script', () => {
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html').body.innerHTML;
    const scenario = '@add Ali\n@sent\nAli: Aynı\nAli: Aynı\n@reaction Me 👍 #0\n@leave Ali\nAli: Gösterme\n@add Ali\nMe > Ali: Yanıt\n@typing Ali 600\n@voice Ali 10s Ses\n@system Bitti';
    document.getElementById('scriptBox').value = scenario;
    state.setScenario(scenario, null, true);
    state.set('messageTimes', { auto: true, baseTime: '23:58', increment: 1 }, true);
    const snapshot = createExportSnapshot({ live: false });
    const { events } = loadScript();
    for (const event of events) handleEvent(event, () => {}, true);

    const fields = ({ id, speaker, text, replyTo, scriptLineId, kind, src, durationSec, time, tickStatus, reactions }) =>
      ({ id, speaker, text, replyTo, scriptLineId, kind, src, durationSec, time, tickStatus, reactions });
    expect(snapshot.messages.map(fields)).toEqual(state.get('messages').map(fields));
    expect(snapshot.rows.filter(row => row.kind === 'system').map(row => row.text)).toEqual(
      [...document.querySelectorAll('#chatBody .system-msg')].map(row => row.textContent)
    );
    clearPlaybackQueue();
  });

  it('keeps numeric and canonical targets tied to the right duplicate, including forward references and case-insensitive react updates', () => {
    const snapshot = snapshotOf([
      'Ayşe: Aynı',
      '@reaction Me 😂 #0',
      'Ayşe: Aynı',
      'Me > @msg/line-0: Önceki',
      '@reaction Me 👍 @msg/line-0',
      '@reaction me 😄 @msg/line-0',
      '@reaction B ❤️ @msg/line-8',
      'Me > @msg/line-8: Sonraki',
      'Ayşe: Son mesaj',
      '@reaction B 😂 nonexistent',
    ]);
    expect(snapshot.messages.map(m => m.id)).toEqual([0, 1, 2, 3, 4]);
    expect(snapshot.messages[0].reactions).toEqual([{ who: 'Me', emoji: '😄' }]);
    expect(snapshot.messages[1].reactions).toEqual([]);
    expect(snapshot.messages[4].reactions).toEqual([{ who: 'B', emoji: '❤️' }]);
    expect(resolveMessageTarget(snapshot.messages[2].replyTo, snapshot.messages, 2)).toBe(snapshot.messages[0]);
    expect(resolveMessageTarget(snapshot.messages[3].replyTo, snapshot.messages, 3)).toBe(snapshot.messages[4]);
    expect(snapshot.messages[3].exportReplyColor).toMatch(/^#/);
    expect(snapshot.rows.at(-1).text).toBe('Tepki hedefi bulunamadı: nonexistent');
  });

  it('recreates membership, muted typing, per-message tick overrides and auto clock rollover', () => {
    const lines = [
      'Ali: İlk', '@leave Ali', 'Ali: Atlanır', '@typing Ali 800', '@sent',
      'Me: Gönderildi', '@add Ali', '@delivered', 'Ali: Tekrar', '@read',
      'Me: Okundu', '@system Bir not',
    ];
    const snapshot = snapshotOf(lines);
    expect(snapshot.messages.map(m => m.text)).toEqual(['İlk', 'Gönderildi', 'Tekrar', 'Okundu']);
    expect(snapshot.messages.map(m => m.tickStatus)).toEqual([null, 'sent', 'delivered', 'read']);
    expect(snapshot.messages.map(m => m.time)).toEqual(['23:56', '23:58', '00:00', '00:02']);
    expect(snapshot.omitted).toBe(1);
    expect(snapshot.rows.filter(r => r.kind === 'system').map(r => r.text)).toEqual([
      'Ali gruptan çıktı', 'Ali gruba katıldı', 'Bir not',
    ]);
  });

  it('preserves manual pin, media data, the global message ordering and manual time progression', () => {
    const lines = ['Ali: Başla', '@voice Me 15s Ses', '@photo Ali https://example.com/a.jpg Fotoğraf', '@link Me "Başlık" https://example.com'];
    const snapshot = snapshotOf(lines, {
      scenario: { text: lines.join('\n'), ids: lines.map((_, i) => 'line-' + i), times: { 'line-1': '08:59' } },
      settings: { auto: false, baseTime: '23:59', increment: 0 },
    });
    expect(snapshot.messages.map(m => m.time)).toEqual(['23:59', '08:59', '09:00', '09:01']);
    expect(snapshot.messages[1]).toMatchObject({ kind: 'voice', durationSec: 15, text: 'Ses' });
    expect(snapshot.messages[2]).toMatchObject({ kind: 'photo', src: 'https://example.com/a.jpg', text: 'Fotoğraf' });
    expect(snapshot.messages[3]).toMatchObject({ kind: 'link', durationSec: 'https://example.com', text: 'Başlık' });
  });

  it('retains all 100 messages and their reactions in original sequence; range excludes adjacent system notices', () => {
    const lines = ['@system Başlangıç'];
    for (let i = 1; i <= 100; i++) {
      const sender = i % 2 ? 'Ali' : 'Me';
      lines.push(sender + ': Mesaj ' + i);
      if (i % 5 === 0) lines.push('@reaction Ali 👍 ' + messageReference('line-' + (lines.length - 1)));
      if (i === 10) lines.push('@system Onuncu mesajdan sonra');
      if (i === 20) lines.push('@system Yirminci mesajdan sonra');
    }
    const snapshot = snapshotOf(lines);
    expect(snapshot.messageCount).toBe(100);
    const all = selectExportRows(snapshot, { scope: 'all' });
    const messages = all.filter(r => r.kind === 'message');
    expect(messages.map(r => r.messageIndex)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(messages.filter(r => r.message.reactions.length).length).toBe(20);
    expect(messages.map(r => r.message.text)).toEqual(Array.from({ length: 100 }, (_, i) => 'Mesaj ' + (i + 1)));
    const range = selectExportRows(snapshot, { scope: 'range', start: 10, end: 20 });
    expect(range.filter(r => r.kind === 'message').map(r => r.messageIndex)).toEqual(Array.from({ length: 11 }, (_, i) => i + 10));
    expect(range.filter(r => r.kind === 'system').map(r => r.text)).toEqual(['Onuncu mesajdan sonra']);
    expect(selectExportRows(snapshot, { scope: 'range', start: '5', end: '5' })).toEqual([messages[4]]);
    for (const [start, end] of [[0, 1], [5, 2], [1, 101], [2.5, 3], ['', 3]]) {
      expect(() => selectExportRows(snapshot, { scope: 'range', start, end })).toThrow(RangeError);
    }
  });

  it('reads live history only when selected, keeps matching system notices, and never aliases reaction records', () => {
    const history = [
      { id: 5, speaker: 'Me', text: 'Canlı', time: '10:30', reactions: [{ who: 'Ali', emoji: '🔥' }] },
      { id: 8, speaker: 'Ali', text: 'Yanıt', time: '10:31', replyTo: '#5' },
    ];
    document.body.innerHTML = '<div id="chatBody"><div class="day-divider">Bugün</div><div class="msg-row" data-msg-id="5"></div><div class="typing-row">Yazıyor...</div><div class="system-msg"><span>Canlı uyarı</span></div><div class="msg-row" data-msg-id="8"><span class="msg-name" style="color: red">Ali</span></div></div>';
    const chatBody = document.getElementById('chatBody');
    const snapshot = snapshotOf(['Me: Yalnızca senaryo'], { history, live: true, chatBody });
    expect(snapshot.source).toBe('live');
    expect(snapshot.rows.map(r => r.kind)).toEqual(['message', 'system', 'message']);
    expect(snapshot.rows[1].text).toBe('Canlı uyarı');
    expect(snapshot.messages[1].exportSpeakerColor).toBe('red');
    snapshot.messages[0].reactions[0].emoji = '😀';
    expect(history[0].reactions[0].emoji).toBe('🔥');
    expect(snapshotOf(['Me: Yalnızca senaryo'], { history, live: false, chatBody }).messages[0].text).toBe('Yalnızca senaryo');

    chatBody.querySelector('[data-msg-id="8"]').dataset.msgId = '99';
    const fallback = snapshotOf([], { history, live: false, chatBody });
    expect(fallback.rows.map(r => r.kind)).toEqual(['message', 'message']);
    expect(fallback.messages.map(m => m.id)).toEqual([5, 8]);
  });

  it('exposes parser error/warning counts and handles empty range validation', () => {
    const snapshot = snapshotOf(['@unknown komut', 'Me: Geçerli', '@reaction Ali 👍 @msg/gone']);
    expect(snapshot.errors).toBeGreaterThan(0);
    expect(snapshot.warnings).toBeGreaterThan(0);
    expect(snapshot.parserIssueCount).toBe(snapshot.errors + snapshot.warnings);
    expect(snapshot.rows.filter(r => r.kind === 'message')).toHaveLength(1);
    expect(snapshot.rows.at(-1).text).toBe('Tepki hedefi silinmiş veya henüz gösterilmemiş.');
    const empty = snapshotOf([]);
    expect(empty.messageCount).toBe(0);
    expect(selectExportRows(empty)).toEqual([]);
    expect(() => selectExportRows(empty, { scope: 'range' })).toThrow(RangeError);
  });
});
