import { cityMapBase } from '../city-download';

export type MapConnection = 'good' | 'fair' | 'weak' | 'unknown';

export async function checkMapConnection(signal: AbortSignal): Promise<MapConnection> {
  // This central Shanghai tile is already hosted with the other tiles and is about 64 KiB.
  const sample = new URL('-2_0.tile?probe=1', cityMapBase());
  const started = performance.now();
  try {
    const response = await fetch(sample, {
      cache: 'no-store', priority: 'high', signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
    });
    const headers = performance.now();
    if (!response.ok) return 'unknown';
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return 'unknown';
    const latency = headers - started;
    const megabitsPerSecond = bytes.length * 8 / Math.max(1, performance.now() - headers) / 1000;
    if (latency >= 700 || megabitsPerSecond < 2) return 'weak';
    if (latency >= 350 || megabitsPerSecond < 4) return 'fair';
    return 'good';
  } catch {
    return 'unknown';
  }
}
