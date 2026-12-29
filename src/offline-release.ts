import type { MapReader } from './city-download';

type ArchiveEntry = readonly [offset: number, length: number];
type ArchiveIndex = Readonly<Partial<Record<string, ArchiveEntry>>>;

let archive: string | undefined;
let entries: ArchiveIndex | undefined;

function archiveText(): string {
  return archive ??= document.querySelector('#offline-map-archive')!.textContent!;
}

function decodeRange(text: string, offset: number, size?: number): Uint8Array<ArrayBuffer> {
  const start = offset - offset % 3;
  const end = size === undefined ? undefined : Math.ceil((offset + size) / 3) * 4;
  const decoded = atob(text.slice(start / 3 * 4, end));
  const skip = offset - start;
  const bytes = new Uint8Array(size ?? decoded.length - skip);
  for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(skip + i);
  return bytes;
}

export function offlineMapReader(base: URL): MapReader {
  const map = base.pathname.split('/').at(-2);
  const index: ArchiveIndex = entries ??= JSON.parse(document.querySelector('#offline-map-entries')!.textContent!);
  return async (name, signal) => {
    signal?.throwIfAborted();
    const entry = index[`maps/${map}/${name}`];
    return entry ? new Response(decodeRange(archiveText(), ...entry)) : new Response(null, { status: 404 });
  };
}

export function showOfflineCredits(): void {
  document.title = 'Flyhood · 数据与许可证';
  document.querySelector('#offline-game-style')?.remove();
  const template = document.querySelector<HTMLTemplateElement>('#offline-credits')!;
  document.body.replaceChildren(template.content.cloneNode(true), document.querySelector('#offline-map-archive')!);
  const download = document.querySelector<HTMLButtonElement>('#offline-map-export')!;
  download.addEventListener('click', () => {
    const text = archiveText();
    // Decode in aligned blocks to avoid creating a second full-size binary string.
    const parts: Uint8Array<ArrayBuffer>[] = [];
    const block = 1024 * 1024;
    for (let start = 0; start < text.length; start += block) {
      parts.push(decodeRange(text.slice(start, start + block), 0));
    }
    const url = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'flyhood-shanghai-maps.zip';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });
}
