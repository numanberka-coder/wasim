// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createImageZip, crc32 } from '../js/features/export-zip.js';

describe('store-only image ZIP', () => {
  it('writes valid local headers, CRCs and central directory offsets for numbered files', async () => {
    const zip = createImageZip();
    const one = 'page-01.png', two = 'page-02.png';
    const bytesOne = new TextEncoder().encode('123456789');
    const bytesTwo = new Uint8Array([1, 2, 3]);
    await zip.add(one, new Blob([bytesOne]));
    await zip.add(two, new Blob([bytesTwo]));
    const blob = zip.finish();
    expect(blob.type).toBe('application/zip');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const d = new DataView(bytes.buffer);
    expect(d.getUint32(0, true)).toBe(0x04034b50);
    expect(d.getUint32(14, true)).toBe(0xcbf43926);
    const second = 30 + one.length + bytesOne.length;
    expect(d.getUint32(second, true)).toBe(0x04034b50);
    expect(d.getUint32(second + 14, true)).toBe(crc32(bytesTwo));
    const eocd = bytes.length - 22;
    expect(d.getUint32(eocd, true)).toBe(0x06054b50);
    expect(d.getUint16(eocd + 10, true)).toBe(2);
    const central = d.getUint32(eocd + 16, true);
    expect(d.getUint32(central, true)).toBe(0x02014b50);
    expect(d.getUint32(central + 42, true)).toBe(0);
    const centralTwo = central + 46 + one.length;
    expect(d.getUint32(centralTwo, true)).toBe(0x02014b50);
    expect(d.getUint32(centralTwo + 42, true)).toBe(second);
    expect(d.getUint32(eocd + 12, true)).toBe(eocd - central);
  });
  it('does not allocate an excessive archive or continue on abort', async () => {
    const tiny = createImageZip({ maxBytes: 100 });
    await expect(tiny.add('page-01.png', new Blob(['page']))).rejects.toThrow(/fazla büyük/);
    const controller = new AbortController();
    const zip = createImageZip({ signal: controller.signal });
    controller.abort();
    await expect(zip.add('page-01.png', new Blob(['page']))).rejects.toMatchObject({ name: 'AbortError' });
    expect(() => zip.finish()).toThrow();
  });
});
