import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_STATE } from '../js/config.js';
import { DEVICE_PROFILES, getDeviceProfile, normalizeDeviceProfile } from '../js/phone/device-profiles.js';
import { StateManager, state } from '../js/state.js';
import { setTheme } from '../js/phone/header.js';
import { createSceneTimeline } from '../js/features/timeline.js';

const metricBounds = {
  chatFontSize: [12, 18],
  chatLineHeight: [1.2, 1.6],
  bubbleSize: [70, 90],
  bubblePaddingY: [8, 14],
  statusBarHeight: [24, 48],
  statusBarFontSize: [10, 16],
  statusBarIconScale: [0.8, 1.5],
};
const ids = ['classic', 'hyperos', 'ios', 'one-ui', 'pixel', 'web'];
const copy = value => JSON.parse(JSON.stringify(value));

describe('Faz 72: cihaz profilleri', () => {
  beforeEach(() => state.reset());

  it('defines distinct, immutable profiles limited to appearance geometry and valid slider values', () => {
    expect(DEVICE_PROFILES.map(p => p.id)).toEqual(ids);
    expect(Object.isFrozen(DEVICE_PROFILES)).toBe(true);
    for (const p of DEVICE_PROFILES) {
      expect(getDeviceProfile(p.id)).toBe(p);
      expect(normalizeDeviceProfile(p.id)).toBe(p.id);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.description.length).toBeGreaterThan(0);
      expect(Object.isFrozen(p.settings)).toBe(true);
      expect(Object.isFrozen(p.layout)).toBe(true);
      expect(p.layout.bubbleRadius).toBeGreaterThan(0);
      const ratio = p.layout.width / p.layout.height;
      expect(ratio).toBeGreaterThan(0);
      if (p.id === 'web') expect(ratio).toBe(16 / 10);
      else expect(ratio).toBeLessThan(1);
      expect(Object.keys(p.settings).sort()).toEqual(['deviceProfile', ...Object.keys(metricBounds)].sort());
      expect(p.settings.deviceProfile).toBe(p.id);
      for (const [key, [min, max]] of Object.entries(metricBounds)) {
        expect(p.settings[key]).toBeGreaterThanOrEqual(min);
        expect(p.settings[key]).toBeLessThanOrEqual(max);
      }
    }
    const distinct = new Set(DEVICE_PROFILES.map(p => JSON.stringify(Object.values(p.settings).slice(1))));
    expect(distinct.size).toBe(ids.length);
    expect(getDeviceProfile('classic').settings).toMatchObject(Object.fromEntries(
      Object.keys(metricBounds).map(key => [key, DEFAULT_STATE[key]])
    ));
  });

  it.each([undefined, null, false, [], {}, 1, 'unknown', '__proto__'])('safely normalizes unrecognized profile IDs: %s', id => {
    expect(normalizeDeviceProfile(id)).toBe('classic');
    expect(getDeviceProfile(id)).toBe(getDeviceProfile('classic'));
    const model = new StateManager();
    model.set('settings.deviceProfile', id);
    expect(model.get('settings.deviceProfile')).toBe('classic');
    model.set('settings', { ...model.get('settings'), deviceProfile: id });
    expect(model.get('settings.deviceProfile')).toBe('classic');
    model.import({ settings: { deviceProfile: id } });
    expect(model.get('settings.deviceProfile')).toBe('classic');
  });

  it.each(ids)('preserves %s and its manually adjusted geometry across export/import', id => {
    const model = new StateManager();
    model.set('settings', {
      ...model.get('settings'), ...getDeviceProfile(id).settings,
      chatFontSize: 18,
      statusBarColor: '#343434',
      theme: 'light',
    });
    const restored = new StateManager();
    restored.import(copy(model.export()));
    expect(restored.get('settings')).toEqual(model.get('settings'));
    expect(restored.get('settings.deviceProfile')).toBe(id);
    restored.reset();
    expect(restored.get('settings.deviceProfile')).toBe('classic');
  });

  it('defaults legacy imports to classic without replacing saved geometry or colors', () => {
    const model = new StateManager();
    model.set('settings.deviceProfile', 'web', true);
    model.import({ settings: {
      chatFontSize: 17, statusBarHeight: 46, statusBarTextColor: '#123456', theme: 'light',
      wallpaperPreset: 'custom-color', wallpaperColor: '#654321',
    } });
    expect(model.get('settings')).toMatchObject({
      deviceProfile: 'classic',
      chatFontSize: 17,
      statusBarHeight: 46,
      statusBarTextColor: '#123456',
      theme: 'light',
      wallpaperPreset: 'custom-color',
      wallpaperColor: '#654321',
    });
    model.set('settings.deviceProfile', 'pixel', true);
    model.import({});
    expect(model.get('settings.deviceProfile')).toBe('classic');
  });

  it('device patches maintain palette, phone values, people, history and authored scenario/timeline', () => {
    const custom = {
      theme: 'light', operatorName: 'TestNet', statusTimeOverride: '09:42',
      batteryPercent: 47, batteryHealth: 92, batteryVisible: false, showMembers: true,
      headerColor: '#abcdef', headerTextColor: '#223344', headerIconColor: '#667788',
      wallpaperPreset: 'custom-color', wallpaperColor: '#fedcba', wallpaperImageDataUrl: null,
      bubbleInColor: '#aabbcc', bubbleOutColor: '#445566',
      statusBarColor: '#654321', statusBarTextColor: '#123456', tickStatus: 'delivered',
    };
    state.set('settings', { ...state.get('settings'), ...custom });
    state.set('people.Ali', { avatar: 'https://example.com/a.png' });
    state.addMessage({ speaker: 'Ali', text: 'Canlı geçmiş', time: '09:31' });
    state.setScenario('Me: İlk\nAli: Yanıt\n@wait 1000', ['a', 'b', 'w'], true, { a: '09:40' }, null, {
      b: { gapBeforeMs: 2350, durationMs: 350 },
    });
    state.set('messageTimes.baseTime', '09:40', true);
    const { settings, ...before } = copy(state.export());
    const timeline = createSceneTimeline();
    const scenario = state.getScenario();
    for (const p of DEVICE_PROFILES) {
      state.set('settings', { ...state.get('settings'), ...p.settings });
      const { settings: current, ...project } = copy(state.export());
      expect(current).toMatchObject(custom);
      expect(current).toMatchObject(p.settings);
      expect(project).toEqual(before);
      expect(state.getScenario()).toEqual(scenario);
      expect(createSceneTimeline()).toEqual(timeline);
    }
  });

  it('switching themes keeps a selected profile, geometry and phone values while isolating custom colors', () => {
    state.set('settings', {
      ...state.get('settings'), ...getDeviceProfile('one-ui').settings,
      statusBarColor: '#f0f0f0', statusBarTextColor: '#121212',
      headerColor: '#123456', bubbleOutColor: '#234567',
      operatorName: 'DemoNet', statusTimeOverride: '22:00', batteryPercent: 23,
    });
    const before = copy(state.get('settings'));
    setTheme('light');
    expect(state.get('settings')).toMatchObject({
      theme: 'light', wallpaperPreset: 'light-default', deviceProfile: 'one-ui',
      headerColor: '#008069', bubbleOutColor: null, statusBarColor: null, statusBarTextColor: null,
      operatorName: 'DemoNet', statusTimeOverride: '22:00', batteryPercent: 23,
      inactivePalette: { headerColor: '#123456', bubbleOutColor: '#234567' },
    });
    setTheme('dark');
    expect(state.get('settings')).toEqual(before);
  });
});
