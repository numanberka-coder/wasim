import { describe, expect, it } from 'vitest';
import { StateManager } from '../js/state.js';
import { switchPhoneTheme } from '../js/phone/theme.js';

describe('Phone palette isolation', () => {
  it('restores both palettes after reload, including wallpaper and all color overrides', () => {
    const state = new StateManager();
    const dark = { ...state.get('settings'), headerColor: '#222222', headerIconColor: '#cccccc',
      headerTextColor: '#eeeeee', statusBarColor: '#333333', statusBarTextColor: '#dddddd',
      bubbleInColor: '#111111', bubbleOutColor: '#005544', wallpaperPreset: 'custom-image',
      wallpaperImageDataUrl: 'data:image/png;base64,AA==' };
    const light = switchPhoneTheme(dark, 'light');
    expect(light).toMatchObject({ headerColor: '#008069', headerTextColor: null, headerIconColor: null,
      statusBarColor: null, statusBarTextColor: null, bubbleInColor: null, bubbleOutColor: null,
      wallpaperPreset: 'light-default', wallpaperImageDataUrl: null });
    state.set('settings', { ...light, headerColor: '#ffffff', headerTextColor: '#000000',
      wallpaperPreset: 'custom-color', wallpaperColor: '#fafafa' }, true);
    const restored = new StateManager();
    restored.import(JSON.parse(JSON.stringify(state.export())));
    const back = switchPhoneTheme(restored.get('settings'), 'dark');
    expect({ ...back, inactivePalette: null }).toEqual(dark);
    expect(switchPhoneTheme(back, 'light')).toEqual(state.get('settings'));
    expect(switchPhoneTheme(back, 'dark')).toBe(back);
  });
  it('does not inherit another project’s colors or allow unrelated settings in a saved palette', () => {
    const state = new StateManager();
    state.set('settings.inactivePalette', { theme: 'light', operatorName: 'X', headerColor: 'oops' }, true);
    const next = switchPhoneTheme(state.get('settings'), 'light');
    expect(next.headerColor).toBe('#008069');
    expect(next.operatorName).not.toBe('X');
    state.import({ settings: { theme: 'dark' } });
    expect(state.get('settings.inactivePalette')).toBeNull();
  });
});
