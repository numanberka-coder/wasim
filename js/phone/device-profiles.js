import { DEFAULT_STATE } from '../config.js';

// Cihaz profili yalnızca görsel ölçüler ve biçim ailesinden oluşur. Temaya,
// özel renklere, durum barındaki gerçek değerlere ve senaryoya dokunmaz.
const {
  chatFontSize, chatLineHeight, bubbleSize, bubblePaddingY,
  statusBarHeight, statusBarFontSize, statusBarIconScale,
} = DEFAULT_STATE;
const classicMetrics = {
  chatFontSize, chatLineHeight, bubbleSize, bubblePaddingY,
  statusBarHeight, statusBarFontSize, statusBarIconScale,
};

function profile(id, name, description, width, height, bubbleRadius, metrics = {}) {
  return Object.freeze({
    id, name, description,
    layout: Object.freeze({ width, height, bubbleRadius }),
    settings: Object.freeze({ deviceProfile: id, ...classicMetrics, ...metrics }),
  });
}

export const DEVICE_PROFILES = Object.freeze([
  profile('classic', 'Klasik', 'Mevcut telefon görünümü ve dengeli ölçüler.', 400, 820, 7.5),
  profile('hyperos', 'HyperOS esintili', 'Yoğun üst çubuk ve geniş mesaj balonları.', 400, 860, 12, {
    chatFontSize: 15, chatLineHeight: 1.35, bubbleSize: 82, bubblePaddingY: 9,
    statusBarHeight: 30, statusBarFontSize: 12, statusBarIconScale: 1.1,
  }),
  profile('ios', 'iOS esintili', 'Ferahlık hissi veren yüksek üst çubuk ve yuvarlak balonlar.', 398, 850, 17, {
    chatFontSize: 16, chatLineHeight: 1.3, bubbleSize: 81, bubblePaddingY: 11,
    statusBarHeight: 40, statusBarFontSize: 13, statusBarIconScale: 1.1,
  }),
  profile('one-ui', 'One UI esintili', 'Büyük yazılar, rahat satır aralığı ve iç boşluk.', 410, 840, 15, {
    chatFontSize: 15, chatLineHeight: 1.5, bubbleSize: 84, bubblePaddingY: 12,
    statusBarHeight: 34, statusBarFontSize: 12, statusBarIconScale: 1.15,
  }),
  profile('pixel', 'Pixel esintili', 'Sade ölçüler ve kompakt mesaj alanı.', 390, 820, 10, {
    chatFontSize: 14, chatLineHeight: 1.45, bubbleSize: 76, bubblePaddingY: 9,
    statusBarHeight: 32, statusBarFontSize: 12, statusBarIconScale: 1,
  }),
  profile('web', 'Masaüstü', 'Geniş sohbet sahnesi, masaüstüne uygun düzen.', 880, 550, 9, {
    chatFontSize: 15, chatLineHeight: 1.45, bubbleSize: 72, bubblePaddingY: 10,
    statusBarHeight: 28, statusBarFontSize: 12, statusBarIconScale: 1,
  }),
]);

export function getDeviceProfile(id) {
  return DEVICE_PROFILES.find(entry => entry.id === id) ?? DEVICE_PROFILES[0];
}

export function normalizeDeviceProfile(id) {
  return getDeviceProfile(id).id;
}
