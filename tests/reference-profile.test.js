import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REFERENCE_REGIONS, suggestReferenceColors, estimateReferenceMeasure,
  sanitizeReferencePatch, decodeReferenceImage,
} from '../js/features/reference-profile.js';

function pixels(...runs) {
  return new Uint8ClampedArray(runs.flatMap(([count, ...rgba]) => Array.from({ length: count }, () => rgba).flat()));
}

function png(width = 400, height = 800) {
  const bytes = new Uint8Array(24);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new File([bytes], 'test.png', { type: 'image/png' });
}

function jpeg(width = 400, height = 800) {
  // header-only synthetic fixtures: decoder APIs are stubbed, not JPEG decoding.
  const bytes = Uint8Array.from([0xff,0xd8,0xff,0xe0,0,2,0xff,0xc2,0,8,8,0,0,0,0,1]);
  const view = new DataView(bytes.buffer);
  view.setUint16(11, height);
  view.setUint16(13, width);
  return new File([bytes], 'source.jpg', { type: 'image/jpeg' });
}

function webp(tag, width = 400, height = 800) {
  const bytes = new Uint8Array(30);
  const view = new DataView(bytes.buffer);
  const write = (at, str) => bytes.set([...str].map(c => c.charCodeAt(0)), at);
  write(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); write(8, 'WEBP'); write(12, tag);
  view.setUint32(16, 10, true);
  if (tag === 'VP8X') {
    bytes[24] = (width - 1) & 255; bytes[25] = (width - 1) >> 8;
    bytes[27] = (height - 1) & 255; bytes[28] = (height - 1) >> 8;
  } else if (tag === 'VP8L') {
    bytes[20] = 0x2f; view.setUint32(21, ((height - 1) << 14) | (width - 1), true);
  } else {
    bytes.set([0x9d,0x01,0x2a], 23); view.setUint16(26, width, true); view.setUint16(28, height, true);
  }
  return new File([bytes], 'source.webp', { type: 'image/webp' });
}

describe('referans renk ve ölçü modeli', () => {
  it('sahne değerlerini değil, işaretlenebilir görünüm alanlarını tanımlar', () => {
    expect(REFERENCE_REGIONS.filter(r => r.kind === 'color').map(r => r.id)).toEqual([
      'statusBarColor','statusBarTextColor','headerColor','headerTextColor',
      'headerIconColor','bubbleInColor','bubbleOutColor','wallpaperColor',
    ]);
    expect(REFERENCE_REGIONS.filter(r => r.kind === 'measure').map(r => r.id))
      .toEqual(['statusBarHeight','chatFontSize','statusBarFontSize']);
    expect(REFERENCE_REGIONS.every(r => !!r.label && !!r.hint)).toBe(true);
  });

  it('açık ve koyu bölgelerde mevcut palet çıkarımını kullanır', () => {
    expect(suggestReferenceColors(pixels([64,255,255,255,255])))
      .toEqual({ colors: ['#ffffff'], ambiguous: false });
    expect(suggestReferenceColors(pixels([64,31,44,51,255])))
      .toEqual({ colors: ['#1f2c33'], ambiguous: false });
    expect(suggestReferenceColors(pixels([10,220,0,0,255], [10,222,0,0,255], [2,0,0,255,255])))
      .toEqual({ colors: ['#dd0000','#0000ff'], ambiguous: false });
  });

  it('belirsiz, çok renkli, az pikselli veya saydam örnekleri güvenilir göstermez', () => {
    expect(suggestReferenceColors(pixels([30,255,255,255,255],[30,0,0,0,255])))
      .toEqual({ colors: ['#ffffff','#000000'], ambiguous: true });
    expect(suggestReferenceColors(pixels([3,255,255,255,255])).ambiguous).toBe(true);
    expect(suggestReferenceColors(pixels([100,10,20,30,160])).ambiguous).toBe(true);
    expect(suggestReferenceColors(pixels([20,255,255,255,255],[20,0,0,0,0])).ambiguous).toBe(true);
    expect(suggestReferenceColors(pixels([100,10,20,30,0]))).toEqual({ colors: [], ambiguous: true });
    for (const invalid of [null, undefined, [], [1,2], {}]) {
      expect(suggestReferenceColors(invalid)).toEqual({ colors: [], ambiguous: true });
    }
  });

  it('büyük bir örneği sınırlı örnekleme ile işler', () => {
    const data = new Uint8ClampedArray(100000 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([193,210,34,255], i);
    expect(suggestReferenceColors(data)).toEqual({ colors: ['#c1d222'], ambiguous: false });
  });

  it('ölçek verildiyse çubuk yüksekliğini ve yaklaşık yazı boyutunu önerir', () => {
    expect(estimateReferenceMeasure('statusBarHeight', 84, 3)).toBe(28);
    expect(estimateReferenceMeasure('chatFontSize', 21, 2)).toBe(14);
    expect(estimateReferenceMeasure('statusBarFontSize', 18, 2)).toBe(12);
    expect(estimateReferenceMeasure('statusBarFontSize', 17, 2)).toBe(11.5);
    for (const scale of [null,undefined,0,-1,Infinity,NaN,'2']) {
      expect(estimateReferenceMeasure('statusBarHeight', 60, scale)).toBeNull();
    }
    for (const h of [null,0,-1,Infinity,'60']) expect(estimateReferenceMeasure('statusBarHeight', h, 2)).toBeNull();
    expect(estimateReferenceMeasure('headerColor', 60, 2)).toBeNull();
    expect(estimateReferenceMeasure('statusBarHeight', 500, 2)).toBeNull();
    expect(estimateReferenceMeasure('chatFontSize', 2, 2)).toBeNull();
  });

  it('yalnızca açıkça sağlanmış geçerli renk, tema ve ölçüleri kaydeder', () => {
    expect(sanitizeReferencePatch({
      statusBarColor:'#ABCDEF', headerColor:'#987654', wallpaperColor:'#0099Aa', theme:'light', statusBarHeight:32,
      chatFontSize:16, statusBarFontSize:12.5, wallpaperPreset:'custom-image', wallpaperImageDataUrl:'data:image/png;base64,test',
      deviceProfile:'ios', operatorName:'Test', name:'Test', coords:[0,1], source:'raw', script:'Ada: x', batteryPercent:47,
    })).toEqual({
      statusBarColor:'#abcdef', headerColor:'#987654', wallpaperColor:'#0099aa', theme:'light',
      statusBarHeight:32, chatFontSize:16, statusBarFontSize:12.5, wallpaperPreset:'custom-color',
    });
    expect(sanitizeReferencePatch({
      statusBarColor:null, headerColor:'#fda', headerTextColor:'ffffff', headerIconColor:'url(test)',
      bubbleInColor:'#ffffffff', bubbleOutColor:123456, wallpaperPreset:'custom-color', wallpaperColor:'#!',
      theme:'auto', statusBarHeight:48.1, chatFontSize:'14', statusBarFontSize:11.1,
    })).toEqual({});
    expect(sanitizeReferencePatch({ headerColor:'#123456' })).toEqual({ headerColor:'#123456' });
    expect(sanitizeReferencePatch({ __proto__: { theme:'light', statusBarColor:'#ffffff' } })).toEqual({});
    for (const v of [null,undefined,[],42,'profile']) expect(sanitizeReferencePatch(v)).toEqual({});
  });
});

describe('yerel referans görselini güvenli boyutlarda açma', () => {
  let create, revoke, decode, draw, remove, sourceWidth, sourceHeight, store, fetch;
  beforeEach(() => {
    create = vi.fn(() => 'blob:local-reference');
    revoke = vi.fn();
    decode = vi.fn(async () => {});
    draw = vi.fn();
    remove = vi.fn();
    sourceWidth = 400; sourceHeight = 800;
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL(blob) { return create(blob); }
      static revokeObjectURL(url) { revoke(url); }
    });
    vi.stubGlobal('Image', class {
      constructor() { this.naturalWidth = sourceWidth; this.naturalHeight = sourceHeight; }
      decode() { return decode(); }
      removeAttribute(attr) { remove(attr); }
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: draw });
    store = vi.spyOn(Storage.prototype, 'setItem');
    fetch = vi.fn(() => { throw Error('network'); });
    vi.stubGlobal('fetch', fetch);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it.each([
    ['PNG', () => png()], ['JPEG', () => jpeg()], ['WebP (extended)', () => webp('VP8X')],
    ['WebP (lossless)', () => webp('VP8L')], ['WebP (lossy)', () => webp('VP8 ')],
  ])('reads %s dimensions before local decode, releases its URL and stores nothing', async (_, fixture) => {
    const file = fixture();
    const result = await decodeReferenceImage(file);
    expect(result).toMatchObject({ sourceWidth:400, sourceHeight:800 });
    expect(result.canvas).toBeInstanceOf(HTMLCanvasElement);
    expect([result.canvas.width,result.canvas.height]).toEqual([400,800]);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(file);
    expect(decode).toHaveBeenCalledOnce();
    expect(draw.mock.calls[0].slice(1)).toEqual([0,0,400,800]);
    expect(remove).toHaveBeenCalledWith('src');
    expect(revoke).toHaveBeenCalledWith('blob:local-reference');
    expect(store).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('decodes a bounded preview while keeping the source size for measurements', async () => {
    sourceWidth = 3000; sourceHeight = 6000;
    const result = await decodeReferenceImage(png(3000,6000));
    expect(result.sourceWidth).toBe(3000);
    expect(result.sourceHeight).toBe(6000);
    expect([result.canvas.width,result.canvas.height]).toEqual([800,1600]);
  });

  it('allows an orientation axis swap but not silently resampled source dimensions', async () => {
    sourceWidth = 800; sourceHeight = 400;
    const rotated = await decodeReferenceImage(jpeg());
    expect([rotated.sourceWidth, rotated.sourceHeight]).toEqual([800,400]);
    sourceWidth = 200; sourceHeight = 400;
    await expect(decodeReferenceImage(png())).rejects.toThrow('Görsel açılamadı');
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('rejects oversized, invalid or non-raster sources before decoder invocation', async () => {
    const disguised = new File(['<svg/>'], 'fake.png', { type:'image/png' });
    const mismatched = new File([await png().arrayBuffer()], 'fake.jpg', { type:'image/jpeg' });
    const wrongType = new File([await png().arrayBuffer()], 'source.gif', { type:'image/gif' });
    const empty = new File([], 'empty.png', { type:'image/png' });
    const huge = new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'huge.png', { type:'image/png' });
    for (const file of [null,'https://example.com/profile.png',disguised,mismatched,wrongType,empty,huge,
      png(1,20000),png(0,800),png(8000,8000),jpeg(8000,8000),webp('VP8L',8000,8000)]) {
      await expect(decodeReferenceImage(file)).rejects.toBeInstanceOf(Error);
    }
    expect(create).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
    expect(draw).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('releases local URL when decoder rejects, actual dimensions exceed limits or canvas fails', async () => {
    decode.mockRejectedValueOnce(Error('corrupt'));
    await expect(decodeReferenceImage(png())).rejects.toThrow('Görsel açılamadı');
    sourceWidth = 9000; sourceHeight = 9000;
    await expect(decodeReferenceImage(png())).rejects.toThrow('Görsel açılamadı');
    sourceWidth = 400; sourceHeight = 800;
    draw.mockImplementationOnce(() => { throw Error('canvas'); });
    await expect(decodeReferenceImage(png())).rejects.toThrow('Görsel açılamadı');
    expect(revoke).toHaveBeenCalledTimes(3);
    expect(remove).toHaveBeenCalledTimes(3);
    expect(store).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('cancels a pending decode immediately, clears the source and revokes the object URL', async () => {
    decode.mockImplementationOnce(() => new Promise(() => {}));
    const controller = new AbortController();
    const pending = decodeReferenceImage(png(), { signal: controller.signal });
    // Catch before abort so the test never produces an unhandled rejection.
    const rejected = expect(pending).rejects.toThrow('iptal');
    await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce());
    controller.abort();
    await rejected;
    expect(revoke).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith('src');
    expect(draw).not.toHaveBeenCalled();
    await expect(decodeReferenceImage(png(), { signal: controller.signal })).rejects.toThrow('iptal');
    expect(create).toHaveBeenCalledOnce();
  });

  it('does not create a URL for a file cancelled during header reading', async () => {
    const pendingFile = png();
    const bytes = await pendingFile.arrayBuffer();
    const controller = new AbortController();
    let finish;
    vi.spyOn(pendingFile, 'arrayBuffer').mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = decodeReferenceImage(pendingFile, { signal: controller.signal });
    controller.abort();
    finish(bytes);
    await expect(pending).rejects.toThrow('iptal');
    expect(create).not.toHaveBeenCalled();
  });

});
