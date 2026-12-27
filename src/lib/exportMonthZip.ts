import type { PostItem } from '../types';

// Standard CRC-32 table for valid ZIP archives (STORE mode — zero re-compression overhead for JPG/PNG/MP4)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function slugify(input: string, max = 36): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, max) || 'pieza'
  );
}

function getExtFromUrl(url: string, contentType?: string | null): string {
  const clean = url.split('?')[0].toLowerCase();
  const match = clean.match(/\.([a-z0-9]{2,5})$/);
  if (match) return `.${match[1]}`;
  if (contentType?.includes('mp4')) return '.mp4';
  if (contentType?.includes('quicktime')) return '.mov';
  if (contentType?.includes('webm')) return '.webm';
  if (contentType?.includes('png')) return '.png';
  if (contentType?.includes('webp')) return '.webp';
  return '.jpg';
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function buildZipBlob(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);
    const size = data.byteLength;

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression: STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.byteLength + size;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: 'application/zip',
  });
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function getPostMediaUrls(post: PostItem): string[] {
  if (post.media_urls && post.media_urls.length > 0) return post.media_urls;
  if (post.image_url) return [post.image_url];
  return [];
}

function buildCopyText(post: PostItem): string {
  const channels = (post.platforms?.length ? post.platforms : [post.platform]).join(', ');
  return [
    `Título: ${post.title}`,
    `Fecha: ${post.scheduled_date} ${post.scheduled_time}`,
    `Redes: ${channels}`,
    `Formato: ${post.format}`,
    `Pilar: ${post.pillar}`,
    '',
    '--- COPY ---',
    post.copy || '(Sin copy)',
    post.hashtags ? `\n${post.hashtags}` : '',
  ]
    .join('\n')
    .trim();
}

export async function downloadMonthAsZip(opts: {
  clientName: string;
  year: number;
  month: number;
  posts: PostItem[];
  onProgress?: (label: string) => void;
}): Promise<number> {
  const sorted = [...opts.posts].sort((a, b) =>
    `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(
      `${b.scheduled_date} ${b.scheduled_time}`
    )
  );
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [];
  let mediaCount = 0;

  for (let i = 0; i < sorted.length; i++) {
    const post = sorted[i];
    const folder = `${post.scheduled_date}_${slugify(post.title, 32)}`;
    opts.onProgress?.(`Empaquetando ${i + 1}/${sorted.length}...`);

    entries.push({
      name: `${folder}/copy.txt`,
      data: encoder.encode(buildCopyText(post)),
    });

    const urls = getPostMediaUrls(post);
    for (let j = 0; j < urls.length; j++) {
      const url = urls[j];
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) continue;
        const buf = new Uint8Array(await res.arrayBuffer());
        const ext = getExtFromUrl(url, res.headers.get('content-type'));
        const slideNum = String(j + 1).padStart(2, '0');
        entries.push({
          name: `${folder}/${slideNum}_pieza${ext}`,
          data: buf,
        });
        mediaCount++;
      } catch {
        // skip unreachable file
      }
    }
  }

  const ym = `${opts.year}-${String(opts.month).padStart(2, '0')}`;
  const zipBlob = buildZipBlob(entries);
  triggerDownload(zipBlob, `${slugify(opts.clientName, 24)}_${ym}.zip`);
  return mediaCount;
}

export async function downloadPostsOneByOne(opts: {
  posts: PostItem[];
  onProgress?: (label: string) => void;
}): Promise<number> {
  const sorted = [...opts.posts].sort((a, b) =>
    `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(
      `${b.scheduled_date} ${b.scheduled_time}`
    )
  );
  let count = 0;
  for (let i = 0; i < sorted.length; i++) {
    const post = sorted[i];
    const urls = getPostMediaUrls(post);
    for (let j = 0; j < urls.length; j++) {
      const url = urls[j];
      opts.onProgress?.(`Descargando ${count + 1}...`);
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) continue;
        const blob = await res.blob();
        const ext = getExtFromUrl(url, res.headers.get('content-type'));
        const suffix = urls.length > 1 ? `_${j + 1}` : '';
        triggerDownload(blob, `${post.scheduled_date}_${slugify(post.title, 28)}${suffix}${ext}`);
        count++;
        await new Promise((r) => setTimeout(r, 220));
      } catch {
        // skip unreachable file
      }
    }
  }
  return count;
}
