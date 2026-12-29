type Resource = readonly [name: string, bytes: number, digest: string];
type Manifest = { format: 1; version: string; files: Resource[] };
type Size = { saved: number; total: number; complete: boolean };
export type DownloadProgress = Size;
export type MapReader = (name: string, signal?: AbortSignal) => Promise<Response>;

const cacheName = 'flyhood-shanghai-map-v1';
const writerLock = `${cacheName}-writer`;
const readerLock = `${cacheName}-readers`;
const downloadConcurrency = 8;

export function cityMapBase(): URL {
  return new URL(`${import.meta.env.BASE_URL}maps/shanghai-city-v2/`, location.href);
}

function readManifest(value: unknown): Manifest {
  const data = value as Partial<Manifest> | null;
  if (data?.format !== 1 || typeof data.version !== 'string' || !/^[0-9a-f]{64}$/.test(data.version) ||
      !Array.isArray(data.files) || data.files.length < 3) throw new Error('Unsupported map download manifest.');
  const names = new Set<string>();
  for (const resource of data.files) {
    if (!Array.isArray(resource) || resource.length !== 3) throw new Error('Invalid map download resource.');
    const [name, bytes, digest] = resource;
    if (typeof name !== 'string' || !/^(index\.json|overview\.json|-?\d+_-?\d+\.tile)$/.test(name) || names.has(name) ||
        !Number.isSafeInteger(bytes) || bytes <= 0 || typeof digest !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(digest)) {
      throw new Error('Invalid map download resource.');
    }
    names.add(name);
  }
  if (!names.has('index.json') || !names.has('overview.json')) throw new Error('Incomplete map download manifest.');
  return { format: 1, version: data.version, files: data.files };
}

async function fetchResource(url: string, digest: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(120_000);
  const response = await fetch(url, {
    integrity: `sha256-${digest}`,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`Map download failed (${response.status}).`);
  return response;
}

export class CityDownload {
  constructor(private readonly base: URL) {}

  static get available(): boolean {
    return import.meta.env.MODE !== 'offline' && isSecureContext && 'caches' in window && 'locks' in navigator;
  }

  private resourceUrl([name, , digest]: Resource): string {
    const url = new URL(name, this.base);
    url.searchParams.set('map', digest);
    return url.href;
  }

  private marker(kind: 'active' | 'pending'): string {
    return new URL(`.download-${kind}`, this.base).href;
  }

  private async localManifest(cache: Cache, kind: 'active' | 'pending'): Promise<Manifest | undefined> {
    try {
      const response = await cache.match(this.marker(kind));
      return response && readManifest(await response.json());
    } catch {
      return undefined;
    }
  }

  private async saveManifest(cache: Cache, kind: 'active' | 'pending', manifest: Manifest): Promise<void> {
    await cache.put(this.marker(kind), new Response(JSON.stringify(manifest)));
  }

  private async storedUrls(cache: Cache): Promise<Set<string>> {
    return new Set((await cache.keys()).map(request => request.url));
  }

  private size(manifest: Manifest, stored: Set<string>): Size {
    let total = 0;
    let saved = 0;
    for (const file of manifest.files) {
      total += file[1];
      if (stored.has(this.resourceUrl(file))) saved += file[1];
    }
    return { saved, total, complete: saved === total };
  }

  async status(): Promise<{ active?: Size; pending?: Size; hasFiles: boolean }> {
    const cache = await caches.open(cacheName);
    const [active, pending, stored] = await Promise.all([
      this.localManifest(cache, 'active'), this.localManifest(cache, 'pending'), this.storedUrls(cache),
    ]);
    return {
      active: active && this.size(active, stored),
      pending: pending && this.size(pending, stored),
      hasFiles: stored.size > 0,
    };
  }

  async download(progress: (size: DownloadProgress) => void, signal: AbortSignal, updateOnly = false): Promise<void> {
    await navigator.locks.request(writerLock, { signal }, async () => {
      const cache = await caches.open(cacheName);
      const active = await this.localManifest(cache, 'active');
      const stored = await this.storedUrls(cache);
      if (updateOnly && (!active || !this.size(active, stored).complete)) return;
      const response = await fetch(new URL('download.json', this.base), {
        cache: 'no-cache', signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
      });
      if (!response.ok) throw new Error(`Map manifest failed (${response.status}).`);
      const manifest = readManifest(await response.json());
      const missing = manifest.files.filter(file => !stored.has(this.resourceUrl(file)));
      const size = this.size(manifest, stored);
      const { total } = size;
      let { saved } = size;

      if (!missing.length && active?.version === manifest.version && !await this.localManifest(cache, 'pending')) {
        if (stored.size > manifest.files.length + 1) await this.prune(cache, manifest);
        return;
      }

      await this.saveManifest(cache, 'pending', manifest);
      await this.prune(cache, active, manifest);
      progress({ saved, total, complete: false });

      const failure = new AbortController();
      const transfer = AbortSignal.any([signal, failure.signal]);
      let next = 0;
      async function worker(manager: CityDownload): Promise<void> {
        try {
          while (next < missing.length) {
            transfer.throwIfAborted();
            const file = missing[next++]!;
            const url = manager.resourceUrl(file);
            const body = await fetchResource(url, file[2], transfer);
            transfer.throwIfAborted();
            await cache.put(url, body);
            saved += file[1];
            progress({ saved, total, complete: false });
          }
        } catch (error) {
          failure.abort(error);
          throw error;
        }
      }
      await Promise.allSettled(Array.from({ length: Math.min(downloadConcurrency, missing.length) }, () => worker(this)));
      transfer.throwIfAborted();
      await this.saveManifest(cache, 'active', manifest);
      await cache.delete(this.marker('pending'));
      await this.prune(cache, manifest);
      progress({ saved, total, complete: true });
    });
  }

  // A flight can keep using its original revision while another tab installs an update.
  private async prune(cache: Cache, ...manifests: (Manifest | undefined)[]): Promise<void> {
    await navigator.locks.request(readerLock, { ifAvailable: true }, async lock => {
      if (!lock) return;
      const kept = new Set([this.marker('active'), this.marker('pending')]);
      for (const manifest of manifests) {
        for (const file of manifest?.files ?? []) kept.add(this.resourceUrl(file));
      }
      const obsolete = (await cache.keys()).filter(request => !kept.has(request.url));
      await Promise.all(obsolete.map(request => cache.delete(request)));
    });
  }

  async remove(): Promise<boolean> {
    return navigator.locks.request(writerLock, { ifAvailable: true }, writer => {
      if (!writer) return false;
      return navigator.locks.request(readerLock, { ifAvailable: true }, async reader => {
        if (!reader) return false;
        await caches.delete(cacheName);
        return true;
      });
    });
  }

  async open(): Promise<MapReader | undefined> {
    if (!CityDownload.available) return undefined;
    return new Promise(resolve => {
      void navigator.locks.request(readerLock, { mode: 'shared' }, async () => {
        const cache = await caches.open(cacheName);
        const manifest = await this.localManifest(cache, 'active');
        if (!manifest || !this.size(manifest, await this.storedUrls(cache)).complete) {
          resolve(undefined);
          return;
        }
        const files = new Map(manifest.files.map(file => [file[0], file]));
        const untilPageHide = new Promise<void>(release => window.addEventListener('pagehide', () => release(), { once: true }));
        window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
        resolve(async (name, signal) => {
          const file = files.get(name);
          if (!file) throw new Error(`Resource missing from saved map: ${name}`);
          const url = this.resourceUrl(file);
          const cached = await cache.match(url);
          signal?.throwIfAborted();
          return cached ?? fetchResource(url, file[2], signal);
        });
        await untilPageHide;
      }).catch(() => resolve(undefined));
    });
  }
}
