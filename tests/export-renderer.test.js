// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import html2canvas from 'html2canvas';
import { state } from '../js/state.js';
import { syncDeviceLayout, cloneDeviceRail } from '../js/phone/device-layout.js';
import { prepareExport, createVideoFrameRenderer } from '../js/features/export-renderer.js';

vi.mock('html2canvas', () => ({ default: vi.fn() }));

const fixture = () => {
  document.body.innerHTML = '<div class="app-container"><div class="phone" id="phone"><div class="status-bar">12:34</div><section class="phone-chat-detail phone-view"><div class="chat-header">Chat</div><div class="chat-body" id="chatBody"><div class="day-divider">Today</div><div class="msg-row">Visible conversation</div><div class="scenario-composer-tools">Editor</div></div><div class="chat-input"><input id="liveInput" type="text"></div></section></div></div>';
  const phone = document.getElementById('phone');
  Object.defineProperties(phone, {
    offsetWidth: { value: 390 }, offsetHeight: { value: 750 },
  });
  return phone;
};
const snapshot = (count = 100) => {
  const messages = Array.from({ length: count }, (_, i) => ({
    id: i, speaker: i % 2 === 0 ? 'Me' : 'Ali', text: 'Message ' + (i + 1),
    time: '12:30', scriptLineId: 'line-' + i, reactions: i === 17 ? [{ who: 'Me', emoji: '👍' }] : [],
    exportSpeakerColor: '#007788',
  }));
  return {
    messages, messageCount: count,
    rows: messages.map((message, i) => ({ kind: 'message', message, messageIndex: i + 1 })),
    omitted: 0, parserIssueCount: 0,
  };
};
const fakeCanvas = () => ({
  width: 780, height: 1500,
  toBlob: cb => cb(new Blob(['png'], { type: 'image/png' })),
});

describe('detached image renderer', () => {
  let source, sessions;
  beforeEach(() => {
    source = fixture();
    state.reset();
    state.set('people', {}, true);
    sessions = [];
    vi.mocked(html2canvas).mockReset();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const height = this.classList.contains('status-bar') ? 30 :
        this.classList.contains('chat-header') ? 44 :
          this.classList.contains('day-divider') ? 24 : 60;
      return { width: 390, height, top: 0, bottom: height, left: 0, right: 390, x: 0, y: 0 };
    });
  });
  afterEach(() => {
    for (const session of sessions) session.dispose();
    vi.restoreAllMocks();
  });
  const begin = async (...args) => {
    const session = await prepareExport(...args);
    sessions.push(session);
    return session;
  };
  it('captures current viewport in a clone with original scroll/input values and no editor tools', async () => {
    const live = source.querySelector('.chat-body');
    live.scrollTop = 321;
    source.querySelector('input').value = 'draft';
    const before = source.outerHTML;
    const canvas = fakeCanvas();
    html2canvas.mockImplementation(async (phone, opts) => {
      expect(phone).not.toBe(source);
      expect(phone.querySelector('.chat-body').scrollTop).toBe(321);
      expect(phone.querySelector('input').value).toBe('draft');
      expect(phone.querySelector('.scenario-composer-tools')).toBeNull();
      expect(phone.querySelector('[id]')).toBeNull();
      expect(phone.hasAttribute('id')).toBe(false);
      expect(phone.parentElement.getAttribute('aria-hidden')).toBe('true');
      expect(opts).toMatchObject({ width: 390, height: 750, scale: 2, allowTaint: false });
      return canvas;
    });
    const session = await begin({ scope: 'screen' });
    expect(session.pages[0]).toMatchObject({ pixelWidth: 780, pixelHeight: 1500 });
    expect((await session.renderPage(0)).type).toBe('image/png');
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(live.scrollTop).toBe(321);
    expect(source.outerHTML).toBe(before);
    session.dispose();
    expect(document.querySelector('.export-stage')).toBeNull();
  });
  it.each([['9:16', 694], ['4:5', 488]])('renders every frozen row once in ordered %s pages', async (format, height) => {
    const before = source.outerHTML;
    const seen = [];
    const session = await begin({ scope: 'all', format, snapshot: snapshot(), scale: 1 });
    expect(session.pages.length).toBeGreaterThan(1);
    expect(html2canvas).not.toHaveBeenCalled();
    html2canvas.mockImplementation(async (phone, opts) => {
      expect(phone.querySelector('.chat-input')).toBeNull();
      expect(phone.querySelector('.chat-header').textContent).toBe('Chat');
      expect(phone.querySelector('.day-divider').textContent).toBe('Today');
      expect(opts.height).toBe(height);
      expect(opts.scale).toBe(1);
      const rows = [...phone.querySelectorAll('[data-export-message-index]')];
      for (const row of rows) {
        const index = Number(row.dataset.exportMessageIndex);
        if (index === 18) expect(row.querySelector('.msg-reaction').textContent).toContain('👍');
        seen.push(index);
      }
      expect(phone.parentElement.dataset.exportPageIndex).toBeDefined();
      return fakeCanvas();
    });
    for (let i = 0; i < session.pages.length; i++) {
      expect(await session.renderPage(i)).toBeInstanceOf(Blob);
      expect(document.querySelector('.export-stage [data-export-message-index]')).toBeNull();
    }
    expect(seen).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(source.outerHTML).toBe(before);
  });
  it('preserves full reply context when beginning a range inside a sender group', async () => {
    const model = snapshot(3);
    model.messages[1].speaker = model.messages[0].speaker;
    model.messages[1].replyTo = 'Me';
    const session = await begin({ scope: 'range', format: 'long', start: 2, end: 3, snapshot: model });
    html2canvas.mockImplementation(async phone => {
      const rows = [...phone.querySelectorAll('[data-export-message-index]')];
      expect(rows.map(r => Number(r.dataset.exportMessageIndex))).toEqual([2, 3]);
      expect(rows[0].classList.contains('group-first')).toBe(true);
      expect(rows[0].querySelector('.msg-reply-snippet')?.textContent).toContain('Message 1');
      return fakeCanvas();
    });
    await session.renderPage(0);
  });
  it('cleans stage after disposal during an in-flight canvas capture and rejects cancellation', async () => {
    const session = await begin({ scope: 'screen' });
    let finish;
    html2canvas.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const result = session.renderPage(0);
    const canvas = fakeCanvas();
    session.dispose();
    finish(canvas);
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    session.dispose();
    expect(canvas.width).toBe(0);
    expect(document.querySelector('.export-stage')).toBeNull();
  });
  it('rejects abort signals and invalid range without leaving a capture stage', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(prepareExport({ scope: 'screen' }, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(prepareExport({ scope: 'range', start: 3, end: 1, format: 'long', snapshot: snapshot(3) })).rejects.toThrow();
    expect(document.querySelector('.export-stage')).toBeNull();
  });
  it.each(['hyperos','ios','one-ui','pixel'])('keeps %s style and user colors in screen and conversation PNGs', async profile => {
    source.dataset.deviceProfile = profile;
    source.style.setProperty('--wa-status-bar-color', '#123456');
    source.style.setProperty('border-radius', '19px');
    source.style.setProperty('--status-ink', '#fedcba');
    source.style.setProperty('--chat-font-size', '16px');
    const before = source.outerHTML;
    html2canvas.mockImplementation(async phone => {
      expect(phone.dataset.deviceProfile).toBe(profile);
      if (phone.classList.contains('export-screen')) expect(phone.style.borderRadius).toBe('19px');
      expect(phone.style.getPropertyValue('--wa-status-bar-color')).toBe('#123456');
      expect(phone.style.getPropertyValue('--status-ink')).toBe('#fedcba');
      expect(phone.style.getPropertyValue('--chat-font-size')).toBe('16px');
      expect(phone.querySelector('.status-bar').textContent).toBe('12:34');
      return fakeCanvas();
    });
    for (const options of [{scope:'screen'}, {scope:'all', format:'long', snapshot:snapshot(2)}]) {
      const session = await begin(options);
      await session.renderPage(0);
      session.dispose();
    }
    expect(source.outerHTML).toBe(before);
  });

  it('keeps the wide web rail in current and long images but focuses portrait formats', async () => {
    source.dataset.deviceProfile = 'web';
    state.set('group.title', 'Grup <A>');
    syncDeviceLayout(source);
    const rail = source.querySelector('.device-web-rail');
    expect(rail.textContent).toContain('Grup <A>');
    expect(rail.querySelector('[aria-current="true"]')).not.toBeNull();
    const detached = source.cloneNode(false);
    cloneDeviceRail(source, detached);
    expect(detached.querySelector('.device-web-rail').textContent).toBe(rail.textContent);
    syncDeviceLayout(source);
    expect(source.querySelector('.device-web-rail')).toBe(rail);
    const before = source.outerHTML;
    for (const [scope, format, wide] of [['screen', undefined, true], ['all', 'long', true], ['all', '9:16', false], ['all', '4:5', false]]) {
      const session = await begin({scope, format, snapshot:snapshot(2)});
      html2canvas.mockImplementation(async phone => {
        expect(phone.dataset.deviceProfile).toBe('web');
        expect(Boolean(phone.querySelector('.device-web-rail'))).toBe(wide);
        expect(phone.classList.contains('export-portrait')).toBe(!wide);
        return fakeCanvas();
      });
      if (!wide) expect(session.warnings.some(warning => warning.includes('yan liste'))).toBe(true);
      await session.renderPage(0);
      session.dispose();
    }
    expect(source.outerHTML).toBe(before);
    source.dataset.deviceProfile = 'pixel';
    syncDeviceLayout(source);
    expect(source.querySelector('.device-web-rail')).toBeNull();
  });

  it('maintains the selected web profile in fixed portrait video without the rail', async () => {
    source.dataset.deviceProfile = 'web';
    syncDeviceLayout(source);
    const before = source.outerHTML;
    const session = await createVideoFrameRenderer({width:360,height:640});
    sessions.push(session);
    html2canvas.mockImplementation(async phone => {
      expect(phone.dataset.deviceProfile).toBe('web');
      expect(phone.classList.contains('export-portrait')).toBe(true);
      expect(phone.querySelector('.device-web-rail')).toBeNull();
      return {width:360,height:640};
    });
    await session.renderFrame(snapshot(2));
    expect(session.warnings.some(warning => warning.includes('yan liste'))).toBe(true);
    expect(source.outerHTML).toBe(before);
  });

  it('renders higher video resolution at the same logical 360 × 640 viewport', async () => {
    const session = await createVideoFrameRenderer({ width: 540, height: 960 });
    sessions.push(session);
    const canvas = { width: 540, height: 960 };
    html2canvas.mockImplementation(async (phone, opts) => {
      expect(phone.style.width).toBe('360px');
      expect(phone.style.height).toBe('640px');
      expect(opts).toMatchObject({ width: 360, height: 640, scale: 1.5 });
      return canvas;
    });
    expect(await session.renderFrame(snapshot(5))).toBe(canvas);
    await expect(createVideoFrameRenderer({ width: 540, height: 900 })).rejects.toThrow('boyutu');
  });

  it('renders a detached phone viewport with typing, only applicable messages and a fixed aspect ratio', async () => {
    const live = source.querySelector('.chat-body');
    source.querySelector('.chat-header').innerHTML = '<span class="header-status">Online</span>';
    live.scrollTop = 321;
    const before = source.outerHTML;
    const session = await createVideoFrameRenderer({ width: 360, height: 640 });
    sessions.push(session);
    const canvas = { width: 360, height: 640 };
    html2canvas.mockImplementation(async (phone, opts) => {
      expect(phone).not.toBe(source);
      expect(phone.querySelector('.header-status').textContent).toBe('Ali yazıyor…');
      expect(phone.querySelectorAll('[data-export-message-index]')).toHaveLength(2);
      expect(phone.querySelectorAll('.typing-row .typing-dot')).toHaveLength(3);
      expect(phone.querySelector('.scenario-composer-tools')).toBeNull();
      expect(opts).toMatchObject({ width: 360, height: 640, scale: 1, allowTaint: false });
      return canvas;
    });
    expect(await session.renderFrame(snapshot(2), { typing: 'Ali', members: ['Ali'] })).toBe(canvas);
    expect(canvas.width).toBe(360); // Ownership transferred to video recorder.
    expect(document.querySelector('.export-stage .phone')).toBeNull();
    expect(source.outerHTML).toBe(before);
    expect(live.scrollTop).toBe(321);
    session.dispose();
    expect(document.querySelector('.export-stage')).toBeNull();
  });

});
