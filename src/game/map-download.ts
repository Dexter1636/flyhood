import { CityDownload, cityMapBase, type DownloadProgress } from '../city-download';

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

export function showMapDownload(host: HTMLElement): void {
  host.innerHTML = `
    <div class="home-map-actions">
      <button type="button" id="home-map-download" disabled>下载上海地图</button>
      <button type="button" id="home-map-pause" hidden>暂停下载</button>
      <button type="button" id="home-map-delete" hidden>删除本地地图</button>
    </div>
    <p id="home-map-status" role="status"></p>
    <div class="home-map-progress" hidden>
      <progress aria-label="上海地图下载进度" max="100" value="0"></progress>
      <span aria-hidden="true"></span>
    </div>`;
  const downloadButton = host.querySelector<HTMLButtonElement>('#home-map-download')!;
  const pause = host.querySelector<HTMLButtonElement>('#home-map-pause')!;
  const remove = host.querySelector<HTMLButtonElement>('#home-map-delete')!;
  const status = host.querySelector<HTMLElement>('#home-map-status')!;
  const meter = host.querySelector<HTMLElement>('.home-map-progress')!;
  const progress = meter.querySelector('progress')!;
  const progressLabel = meter.querySelector('span')!;
  if (!CityDownload.available) {
    status.textContent = '当前浏览器无法保存地图，仍可直接飞行。';
    return;
  }

  const maps = new CityDownload(cityMapBase());
  let transfer: AbortController | undefined;
  let available: Awaited<ReturnType<CityDownload['status']>> = { hasFiles: false };
  let notice = '';

  function render(): void {
    const { active, pending, hasFiles } = available;
    const ready = active?.complete ?? false;
    const partial = pending ?? (ready ? undefined : active);
    downloadButton.disabled = !!transfer;
    downloadButton.hidden = !!transfer || (ready && !partial && !notice);
    downloadButton.textContent = ready ? '继续更新地图' : partial?.saved ? '继续下载地图' : '下载上海地图';
    pause.hidden = !transfer;
    remove.hidden = !hasFiles || !!transfer;
    if (transfer) return;
    meter.hidden = true;
    const local = active?.complete ? `本机地图可用 · ${megabytes(active.total)}` : '';
    const waiting = partial ? `已准备 ${megabytes(partial.saved)} / ${megabytes(partial.total)}` : '';
    status.textContent = [local, waiting, notice].filter(Boolean).join(' · ') || '提前下载地图，减少弱网时的飞行中断。';
  }

  function showProgress(size: DownloadProgress): void {
    if (transfer?.signal.aborted) return;
    meter.hidden = false;
    const percent = size.complete ? 100 : Math.min(99, Math.floor(size.saved / size.total * 100));
    if (progress.value !== percent) progress.value = percent;
    const label = `${percent}% · ${megabytes(size.saved)} / ${megabytes(size.total)}`;
    if (progressLabel.textContent !== label) progressLabel.textContent = label;
  }

  async function refresh(checkUpdate = false): Promise<void> {
    try {
      available = await maps.status();
      render();
      if (checkUpdate && available.active?.complete) void download();
    } catch {
      status.textContent = '浏览器未开放地图存储，仍可直接飞行。';
      downloadButton.disabled = true;
    }
  }

  async function download(): Promise<void> {
    if (transfer) return;
    const request = new AbortController();
    transfer = request;
    notice = '';
    render();
    status.textContent = available.active?.complete ? '正在检查地图更新 · 本机地图仍可使用' : '正在准备下载上海地图…';
    let started = false;
    try {
      await maps.download(size => {
        if (!started) {
          status.textContent = available.active?.complete ? '正在更新地图 · 本机地图仍可使用' : '正在下载上海地图…';
          started = true;
        }
        showProgress(size);
      }, request.signal);
    } catch (error) {
      notice = request.signal.aborted ? '下载已暂停'
        : error instanceof DOMException && error.name === 'QuotaExceededError' ? '浏览器存储空间不足'
          : '下载未完成 · 可重试';
    } finally {
      transfer = undefined;
      await refresh();
    }
  }

  downloadButton.addEventListener('click', () => void download());
  pause.addEventListener('click', () => transfer?.abort());
  window.addEventListener('pagehide', () => transfer?.abort());
  remove.addEventListener('click', async () => {
    if (transfer) return;
    remove.disabled = true;
    try {
      notice = await maps.remove() ? '已删除本地地图' : '地图正被其他标签页使用，请关闭该页面后再删除。';
    } catch {
      notice = '暂时无法删除地图';
    } finally {
      await refresh();
      remove.disabled = false;
    }
  });
  void refresh(true);
}
