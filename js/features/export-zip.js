// PNG files are already compressed. A store-only ZIP avoids recompressing
// each page and only reads one page into a temporary buffer for its CRC.
const TABLE = new Uint32Array(256).map((_, i) => {
  let n = i;
  for (let j = 0; j < 8; j++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n >>> 0;
});

export const MAX_IMAGE_ARCHIVE_BYTES = 96 * 1024 * 1024;

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ TABLE[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function abortIfNeeded(signal) {
  if (signal?.aborted) throw new DOMException('İşlem iptal edildi.', 'AbortError');
}

// ZIP 2.0 local file headers, central directory and EOCD. UTF-8 file names.
export function createImageZip({ maxBytes = MAX_IMAGE_ARCHIVE_BYTES, signal } = {}) {
  const chunks = [], directory = [];
  let offset = 0, centralSize = 0, count = 0;
  return {
    async add(name, blob) {
      abortIfNeeded(signal);
      const filename = new TextEncoder().encode(name);
      const nextSize = offset + 30 + filename.length + blob.size;
      const nextCentral = centralSize + 46 + filename.length;
      if (!filename.length || filename.length > 65535 || count >= 65535 ||
          nextSize + nextCentral + 22 > Math.min(maxBytes, 0xffffffff)) {
        throw new Error('Seri ZIP için fazla büyük. Sayfaları tek tek indirebilirsiniz.');
      }
      const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
      abortIfNeeded(signal);
      const local = new Uint8Array(30 + filename.length);
      const l = new DataView(local.buffer);
      l.setUint32(0, 0x04034b50, true);
      l.setUint16(4, 20, true);
      l.setUint16(6, 0x800, true);
      l.setUint16(12, 33, true); // 1980-01-01
      l.setUint32(14, crc, true);
      l.setUint32(18, blob.size, true);
      l.setUint32(22, blob.size, true);
      l.setUint16(26, filename.length, true);
      local.set(filename, 30);

      const central = new Uint8Array(46 + filename.length);
      const c = new DataView(central.buffer);
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x800, true);
      c.setUint16(14, 33, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, blob.size, true);
      c.setUint32(24, blob.size, true);
      c.setUint16(28, filename.length, true);
      c.setUint32(42, offset, true);
      central.set(filename, 46);

      chunks.push(local, blob);
      directory.push(central);
      offset = nextSize;
      centralSize = nextCentral;
      count++;
    },
    finish() {
      abortIfNeeded(signal);
      const eocd = new Uint8Array(22);
      const e = new DataView(eocd.buffer);
      e.setUint32(0, 0x06054b50, true);
      e.setUint16(8, count, true);
      e.setUint16(10, count, true);
      e.setUint32(12, centralSize, true);
      e.setUint32(16, offset, true);
      return new Blob([...chunks, ...directory, eocd], { type: 'application/zip' });
    },
  };
}
