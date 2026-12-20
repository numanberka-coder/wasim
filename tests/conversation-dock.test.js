import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { initConversationDock, initWorkspaceShell } from '../js/ui/workspace-shell.js';

const query = (selector) => document.querySelector(selector);
const mount = () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html').body.innerHTML;
};

beforeEach(() => {
  localStorage.clear();
  mount();
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Konuşma araçları', () => {
  it('düğmeleri tek bir alt sıraya taşır, olayları ve taslağı korur', () => {
    const add = query('#mobileScriptAddBtn');
    const play = query('#playBtn');
    const click = vi.fn();
    add.addEventListener('click', click);
    play.addEventListener('click', click);
    query('#mobileScriptMessage').value = 'Yarım kalan mesaj';
    initConversationDock();
    initConversationDock();
    expect(document.querySelectorAll('.conversation-dock')).toHaveLength(1);
    const dock = query('#script').lastElementChild;
    expect(dock.querySelector('#mobileScriptAddBtn')).toBe(add);
    expect(dock.querySelector('#playBtn')).toBe(play);
    expect(dock.closest('.phone')).toBeNull();
    expect(dock.querySelector('#resetBtn').getAttribute('aria-label')).toBe('Baştan Oynat');
    play.click();
    add.click();
    expect(click).toHaveBeenCalledTimes(2);
    expect(query('#mobileScriptMessage').value).toBe('Yarım kalan mesaj');
  });

  it('açılan kart menüsünü yalnızca açılışta görünür alana kaydırır', () => {
    initConversationDock();
    const list = query('#mobileScriptList');
    list.innerHTML = '<details class="conversation-card-menu"><div class="conversation-card-options"></div></details>';
    const options = query('.conversation-card-options');
    options.scrollIntoView = vi.fn();
    const menu = query('.conversation-card-menu');
    menu.open = true;
    menu.dispatchEvent(new Event('toggle'));
    menu.open = false;
    menu.dispatchEvent(new Event('toggle'));
    expect(options.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(options.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('ilk tam ekrana girişte çıkış ipucunu kaldırır, Proje yardımını korur', () => {
    initWorkspaceShell();
    expect(query('.workspace-record-tip').textContent).toContain('saate çift dokun');
    document.dispatchEvent(new CustomEvent('recording:change', { detail: { active: true } }));
    expect(query('.workspace-record-tip')).toBeNull();
    expect(query('#recordingViewHelp')).not.toBeNull();
    mount();
    initWorkspaceShell();
    expect(query('.workspace-record-tip')).toBeNull();
  });
});
