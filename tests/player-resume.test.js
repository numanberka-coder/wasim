/** @vitest-environment jsdom */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

let player, state;

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML = `<div id="chatBody"></div><div id="headerStatus"></div>
    <textarea id="scriptBox"></textarea><input id="speed" value="200"><input id="jitter" value="0">`;
  ({ state } = await import('../js/state.js'));
  state.reset();
  player = await import('../js/features/player.js');
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  player.pause();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function load(script) {
  document.getElementById('scriptBox').value = script;
  return player.loadScript();
}

function texts() {
  return state.get('messages').map(message => message.text);
}

describe('player continuity and conversation isolation', () => {
  it('loads changed editor text and plays it without a transfer step', () => {
    load('Me: Eski');
    load('Me: Yeni\nAli: Yanıt');
    expect(player.play()).toBe(true);
    vi.runAllTimers();
    expect(texts()).toEqual(['Yeni', 'Yanıt']);
    expect(state.get('player').cursor).toBe(2);
    expect(player.isPlayerPlaying()).toBe(false);
  });

  it('keeps a pending incoming message on pause, removes typing, and resumes once', () => {
    load('Ali: Bekleyen mesaj\nMe: Cevap');
    player.play();
    expect(document.querySelector('.typing-row')).not.toBeNull();
    expect(state.get('player').cursor).toBe(0);
    vi.advanceTimersByTime(100);
    player.pause();
    expect(document.querySelector('.typing-row')).toBeNull();
    vi.advanceTimersByTime(5000);
    expect(texts()).toEqual([]);
    player.play();
    vi.runAllTimers();
    expect(texts()).toEqual(['Bekleyen mesaj', 'Cevap']);
  });

  it('does not skip a pending self message or duplicate timers on repeated play', () => {
    load('Me: Bir\nMe: İki');
    player.play();
    player.play();
    vi.advanceTimersByTime(30);
    player.pause();
    expect(texts()).toEqual([]);
    player.play();
    player.play();
    vi.runAllTimers();
    expect(texts()).toEqual(['Bir', 'İki']);
  });

  it('does not replay an already completed event when paused between messages', () => {
    load('Me: Bir\nMe: İki');
    player.play();
    vi.advanceTimersByTime(80);
    expect(texts()).toEqual(['Bir']);
    player.pause();
    player.play();
    vi.runAllTimers();
    expect(texts()).toEqual(['Bir', 'İki']);
  });

  it('cancels pending delivery immediately when another conversation is selected', () => {
    const original = state.get('conversations.activeId');
    const other = state.addConversation({ title: 'Başka sohbet' });
    state.selectConversation(original);
    load('Ali: Yalnız ilk sohbete');
    player.play();
    state.selectConversation(other.id);
    expect(state.get('player').paused).toBe(true);
    expect(document.querySelector('.typing-row')).toBeNull();
    vi.runAllTimers();
    expect(texts()).toEqual([]);
    expect(player.play()).toBe(false);
    state.selectConversation(original);
    expect(player.play()).toBe(true);
    vi.runAllTimers();
    expect(texts()).toEqual(['Yalnız ilk sohbete']);
    expect(state.get('conversations.items').find(item => item.id === other.id).messages).toEqual([]);
  });

  it('also guards a silent target switch at timer delivery', () => {
    const original = state.get('conversations.activeId');
    const other = state.addConversation({ title: 'Başka sohbet' });
    state.selectConversation(original);
    load('Me: Yanlış yere gitmemeli');
    player.play();
    state.selectConversation(other.id, true);
    vi.runAllTimers();
    expect(texts()).toEqual([]);
    expect(state.get('player').cursor).toBe(0);
  });

  it('emits loaded/reset/step progress after state changes and supports a pending step', () => {
    const snapshots = [];
    state.subscribe(path => {
      if (path === 'player.playback') snapshots.push({ cursor: state.get('player').cursor, count: state.get('player').queue.length });
    });
    load('Me: Tek adım');
    expect(snapshots.at(-1)).toEqual({ cursor: 0, count: 1 });
    expect(player.step()).toBe(true);
    player.pause();
    expect(player.step()).toBe(true);
    vi.runAllTimers();
    expect(texts()).toEqual(['Tek adım']);
    expect(snapshots.at(-1)).toEqual({ cursor: 1, count: 1 });
    player.reset();
    expect(snapshots.at(-1)).toEqual({ cursor: 0, count: 0 });
  });

  it('cancels the old player timers on project import', () => {
    load('Ali: Eski projenin bekleyen mesajı');
    player.play();
    state.import({ group: { title: 'Açılan proje' }, player: { script: 'Me: Yeni' } });
    vi.runAllTimers();
    expect(texts()).toEqual([]);
    expect(document.querySelector('.typing-row')).toBeNull();
    expect(state.get('player').queue).toEqual([]);
    expect(state.get('player').cursor).toBe(0);
  });
});

describe('fixed scene clock and seeking', () => {
  it('rebuilds the same messages, ticks, reactions, members, and typing on a direct 8-second seek', () => {
    document.getElementById('speed').value = '400';
    document.getElementById('jitter').value = '200';
    state.set('messageTimes.baseTime', '13:00');
    load('@sent\nMe: First\n@reaction Ali 👍 First\n@read\nMe: Second\n@leave Ali\n@wait 2500\n@add Veli\n@typing Veli 2500\nVeli: Last');
    const timeline = player.getPlaybackTimeline();
    expect(timeline.durationMs).toBeGreaterThan(8000);
    const projection = () => ({
      messages: structuredClone(state.get('messages')),
      members: [...state.get('active')].sort(),
      tickStatus: state.get('messages').map(msg => msg.tickStatus),
      typing: document.querySelector('.typing-row')?.dataset.typingSpeaker || null,
      systems: [...document.querySelectorAll('.system-msg')].map(el => el.textContent),
    });
    expect(player.play()).toBe(true);
    vi.advanceTimersByTime(8000);
    const normally = projection();
    expect(normally.messages.map(msg => msg.text)).toEqual(['First', 'Second']);
    expect(normally.tickStatus).toEqual(['sent', 'read']);
    expect(normally.messages[0].reactions).toHaveLength(1);
    expect(normally.members).not.toContain('Ali');
    expect(player.getPlaybackPosition()).toBe(8000);
    expect(player.seekPlayback(8000)).toBe(true);
    expect(player.getPlaybackPosition()).toBe(8000);
    expect(projection()).toEqual(normally);
    expect(player.seekPlayback(0)).toBe(true);
    expect(texts()).toEqual([]);
    expect(player.seekPlayback(timeline.durationMs)).toBe(true);
    expect(texts()).toEqual(['First', 'Second', 'Last']);
    expect(player.seekPlayback(8000)).toBe(true);
    expect(projection()).toEqual(normally);
    expect(player.play()).toBe(true);
    vi.runAllTimers();
    expect(texts()).toEqual(['First', 'Second', 'Last']);
  });

  it('resumes a silent wait from its exact elapsed position instead of restarting the delay', () => {
    load('@wait 1000\nMe: Later');
    const plan = player.getPlaybackTimeline();
    expect(player.play()).toBe(true);
    vi.advanceTimersByTime(600);
    player.pause();
    expect(player.getPlaybackPosition()).toBe(600);
    expect(document.querySelector('.typing-row')).toBeNull();
    vi.advanceTimersByTime(3000);
    expect(player.getPlaybackPosition()).toBe(600);
    expect(texts()).toEqual([]);
    expect(player.play()).toBe(true);
    vi.advanceTimersByTime(plan.durationMs - 600 - 1);
    expect(texts()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual(['Later']);
  });

  it('seeks a scene before the queue was loaded and clamps the requested position', () => {
    document.getElementById('scriptBox').value = 'Me: One';
    expect(player.seekPlayback(99999)).toBe(true);
    expect(texts()).toEqual(['One']);
    expect(player.getPlaybackPosition()).toBe(player.getPlaybackTimeline().durationMs);
    expect(player.seekPlayback(-500)).toBe(true);
    expect(texts()).toEqual([]);
    expect(player.getPlaybackPosition()).toBe(0);
  });
});

describe('selected playback range', () => {
  it('starts and stops at exact scene positions, including an endpoint inside typing', () => {
    load('@sent\nMe: İlk\n@reaction Ali 👍 İlk\nAli: Sonraki\nMe: Bitti');
    const entries = player.getPlaybackTimeline().entries;
    const incoming = entries[3];
    const start = entries[2].endMs;
    const end = incoming.startMs + 42;

    expect(player.playPlaybackRange(start, end)).toBe(true);
    expect(player.getPlaybackPosition()).toBe(start);
    expect(texts()).toEqual(['İlk']);
    expect(state.get('messages.0.reactions')).toHaveLength(1);
    vi.advanceTimersByTime(end - start);
    expect(player.getPlaybackPosition()).toBe(end);
    expect(player.isPlayerPlaying()).toBe(false);
    expect(state.get('player').paused).toBe(true);
    expect(texts()).toEqual(['İlk']);
    expect(document.querySelector('.typing-row')?.dataset.typingSpeaker).toBe('Ali');
    const snapshot = structuredClone(state.get('messages'));
    vi.advanceTimersByTime(5000);
    expect(player.getPlaybackPosition()).toBe(end);
    expect(player.seekPlayback(end)).toBe(true);
    expect(state.get('messages')).toEqual(snapshot);
    expect(document.querySelector('.typing-row')?.dataset.typingSpeaker).toBe('Ali');
    expect(player.play()).toBe(true);
    vi.runAllTimers();
    expect(texts()).toEqual(['İlk', 'Sonraki', 'Bitti']);
    expect(state.get('messages.0.reactions')).toHaveLength(1);
  });

  it('loops through the full selected interval without duplicating messages or reactions', () => {
    load('@sent\nMe: İlk\n@reaction Ali 👍 İlk\n@read\nMe: İkinci\n@leave Ali\n@wait 1000');
    const timeline = player.getPlaybackTimeline();
    const start = timeline.entries[1].endMs;
    const end = timeline.durationMs;
    const interval = end - start;
    const beforeWait = timeline.entries[5].endMs - start;
    const projection = () => ({
      messages: structuredClone(state.get('messages')),
      members: [...state.get('active')].sort(),
      systems: [...document.querySelectorAll('.system-msg')].map(el => el.textContent),
    });

    expect(player.playPlaybackRange(start, end, { loop: true })).toBe(true);
    const initial = projection();
    expect(initial.messages.map(msg => msg.text)).toEqual(['İlk']);
    expect(initial.members).toContain('Ali');
    vi.advanceTimersByTime(beforeWait);
    const later = projection();
    expect(later.messages.map(msg => msg.text)).toEqual(['İlk', 'İkinci']);
    expect(later.messages.map(msg => msg.tickStatus)).toEqual(['sent', 'read']);
    expect(later.messages[0].reactions).toHaveLength(1);
    expect(later.members).not.toContain('Ali');
    vi.advanceTimersByTime(interval - beforeWait);
    expect(player.getPlaybackPosition()).toBe(start);
    expect(projection()).toEqual(initial);
    expect(player.isPlayerPlaying()).toBe(true);
    vi.advanceTimersByTime(beforeWait);
    expect(projection()).toEqual(later);
    vi.advanceTimersByTime(2 * interval);
    expect(projection()).toEqual(later);

    player.pause();
    const paused = player.getPlaybackPosition();
    vi.advanceTimersByTime(5 * interval);
    expect(player.getPlaybackPosition()).toBe(paused);
    expect(projection()).toEqual(later);
    expect(player.play()).toBe(true);
    vi.runAllTimers();
    expect(player.getPlaybackPosition()).toBe(end);
    expect(player.isPlayerPlaying()).toBe(false);
    expect(projection()).toEqual(later);
  });

  it('rejects invalid and empty ranges without disturbing a valid running range', () => {
    load('');
    expect(player.playPlaybackRange(0, 1)).toBe(false);
    load('Me: İlk\n@wait 1000\nMe: Son');
    const end = player.getPlaybackTimeline().durationMs;
    expect(player.playPlaybackRange(0, end, { loop: true })).toBe(true);
    vi.advanceTimersByTime(123);
    for (const [start, stop] of [[0, 0], [5, 1], [-1, end], [0, end + 1], [NaN, end], [0, Infinity], ['0', end]]) {
      expect(player.playPlaybackRange(start, stop)).toBe(false);
    }
    expect(player.isPlayerPlaying()).toBe(true);
    expect(player.getPlaybackPosition()).toBe(123);
  });

  it('loads a current scenario into an empty queue and cancels looping on seek, reset and edit', () => {
    const script = 'Me: One\n@wait 1000\nMe: Two';
    document.getElementById('scriptBox').value = script;
    state.set('player.script', script);
    const end = player.getPlaybackTimeline().durationMs;
    expect(player.playPlaybackRange(0, end, { loop: true })).toBe(true);
    expect(player.seekPlayback(500)).toBe(true);
    vi.advanceTimersByTime(end * 3);
    expect(player.getPlaybackPosition()).toBe(500);
    expect(texts()).toEqual(['One']);
    expect(player.playPlaybackRange(0, end, { loop: true })).toBe(true);
    player.reset();
    vi.advanceTimersByTime(end * 3);
    expect(texts()).toEqual([]);
    expect(player.getPlaybackPosition()).toBe(0);
    expect(player.playPlaybackRange(0, end, { loop: true })).toBe(true);
    state.set('player.script', 'Me: Edited');
    vi.advanceTimersByTime(end * 3);
    expect(player.isPlayerPlaying()).toBe(false);
    expect(player.getPlaybackPosition()).toBe(0);
    expect(texts()).not.toContain('Two');
    expect(state.get('player.queue')).toEqual([]);
  });

  it('cancels loop before it can replay in a different conversation', () => {
    const original = state.get('conversations.activeId');
    const other = state.addConversation({ title: 'Diğer' });
    state.selectConversation(original);
    load('Me: İlk\nAli: Son');
    const end = player.getPlaybackTimeline().durationMs;
    expect(player.playPlaybackRange(0, end, { loop: true })).toBe(true);
    vi.advanceTimersByTime(end * 2 + 1);
    state.selectConversation(other.id);
    vi.advanceTimersByTime(end * 3);
    expect(player.isPlayerPlaying()).toBe(false);
    expect(player.getPlaybackPosition()).toBe(0);
    expect(texts()).toEqual([]);
    state.selectConversation(original);
    expect(player.play()).toBe(true);
    vi.runAllTimers();
    expect(texts()).toEqual(['İlk', 'Son']);
    expect(player.isPlayerPlaying()).toBe(false);
  });
});
