import { CityDownload, cityMapBase, type DownloadProgress } from '../city-download';
import { checkMapConnection, type MapConnection } from './map-connection';

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;
const connectionLabels = {
  checking: '检测中', good: '良好', fair: '一般', weak: '弱网', unknown: '未确认',
};
const startButton = (disabled = false) => `
  <button type="submit" class="home-start" id="home-start"${disabled ? ' disabled' : ''}>
    <span id="home-start-label">开始飞行</span><span aria-hidden="true">→</span>
  </button>`;

export function showFlightLaunch(form: HTMLFormElement, host: HTMLElement): void {
  if (import.meta.env.MODE === 'offline') {
    host.innerHTML = `
      <p class="home-offline-status"><span aria-hidden="true">✓</span> 离线包 · 地图已就绪</p>
      <div class="home-launch-actions">${startButton()}</div>`;
    return;
  }
  host.innerHTML = `
    <div class="home-connection" data-quality="checking">
      <span id="home-connection-state" role="status">
        <span class="home-signal" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="home-visually-hidden">地图连接</span>
        <span id="home-connection-label">检测中</span>
      </span>
      <p class="home-connection-note" id="home-connection-note" hidden>飞行中可能因地图加载而暂停。</p>
      <button type="button" id="home-connection-retry" hidden>重测</button>
    </div>
    <p id="home-map-status" role="status"></p>
    <div class="home-launch-actions">
      ${startButton(true)}
      <button type="button" id="home-map-quick" hidden></button>
    </div>
    <div class="home-map-progress" hidden>
      <progress aria-label="上海地图下载进度" max="100" value="0"></progress>
      <span aria-hidden="true"></span>
    </div>
    <button type="button" id="home-map-pause" hidden>暂停下载</button>
    <details class="home-map">
      <summary>离线地图 <span id="home-map-size">约 34.7 MB</span></summary>
      <div class="home-map-actions">
        <button type="button" id="home-map-download" disabled>下载上海地图</button>
        <button type="button" id="home-map-delete" hidden>删除本地地图</button>
      </div>
    </details>`;
  const connection = host.querySelector<HTMLElement>('.home-connection')!;
  const connectionLabel = host.querySelector<HTMLElement>('#home-connection-label')!;
  const connectionNote = host.querySelector<HTMLElement>('#home-connection-note')!;
  const retry = host.querySelector<HTMLButtonElement>('#home-connection-retry')!;
  const start = host.querySelector<HTMLButtonElement>('#home-start')!;
  const startLabel = host.querySelector<HTMLElement>('#home-start-label')!;
  const quickDownload = host.querySelector<HTMLButtonElement>('#home-map-quick')!;
  const downloadButton = host.querySelector<HTMLButtonElement>('#home-map-download')!;
  const pause = host.querySelector<HTMLButtonElement>('#home-map-pause')!;
  const remove = host.querySelector<HTMLButtonElement>('#home-map-delete')!;
  const status = host.querySelector<HTMLElement>('#home-map-status')!;
  const management = host.querySelector<HTMLDetailsElement>('.home-map')!;
  const mapSize = host.querySelector<HTMLElement>('#home-map-size')!;
  const meter = host.querySelector<HTMLElement>('.home-map-progress')!;
  const progress = meter.querySelector('progress')!;
  const progressLabel = meter.querySelector('span')!;

  const maps = new CityDownload(cityMapBase());
  let canStore = CityDownload.available;
  let transfer: AbortController | undefined;
  let transferStatus = '';
  let available: Awaited<ReturnType<CityDownload['status']>> = { hasFiles: false };
  let quality: MapConnection | 'checking' = 'checking';
  let notice = '';
  const lifecycle = new AbortController();

  function render(): void {
    const { active, pending, hasFiles } = available;
    const ready = active?.complete ?? false;
    const partial = pending ?? (ready ? undefined : active);
    const weak = !ready && quality === 'weak';
    const recommend = canStore && !ready && (quality === 'fair' || weak);
    const showQuick = recommend && !transfer;

    connection.hidden = ready;
    connection.dataset.quality = quality;
    if (connectionLabel.textContent !== connectionLabels[quality]) connectionLabel.textContent = connectionLabels[quality];
    retry.hidden = quality !== 'unknown';
    connectionNote.hidden = !weak;
    start.disabled = quality === 'checking' && !ready;
    startLabel.textContent = weak ? '仍然起飞' : quality === 'unknown' && !ready ? '尝试起飞' : '开始飞行';
    if (weak) start.setAttribute('aria-describedby', connectionNote.id);
    else start.removeAttribute('aria-describedby');
    host.classList.toggle('home-launch-weak', weak && showQuick);

    quickDownload.hidden = !showQuick;
    quickDownload.textContent = partial?.saved ? '继续下载地图' : weak ? '下载地图' : '预下载地图';
    downloadButton.disabled = !!transfer;
    downloadButton.hidden = !canStore || !!transfer || (ready && !partial && !notice);
    downloadButton.textContent = ready ? '继续更新地图' : partial?.saved ? '继续下载地图' : '下载上海地图';
    const showTransfer = !!transfer && !!transferStatus;
    pause.hidden = !showTransfer;
    remove.hidden = !hasFiles || !!transfer;
    management.hidden = !canStore;
    const total = (active ?? partial)?.total;
    mapSize.textContent = total === undefined ? '约 34.7 MB' : megabytes(total);
    if (!showTransfer) meter.hidden = true;
    const local = ready ? '✓ 本机地图可用' : '';
    const waiting = !showTransfer && partial ? `已准备 ${megabytes(partial.saved)} / ${megabytes(partial.total)}` : '';
    const message = canStore ? [local, waiting, transferStatus || notice].filter(Boolean).join(' · ') : '浏览器无法保存离线地图';
    if (status.textContent !== message) status.textContent = message;
  }

  function showProgress(size: DownloadProgress): void {
    if (transfer?.signal.aborted) return;
    meter.hidden = false;
    const percent = size.complete ? 100 : Math.min(99, Math.floor(size.saved / size.total * 100));
    if (progress.value !== percent) progress.value = percent;
    const label = `${percent}% · ${megabytes(size.saved)} / ${megabytes(size.total)}`;
    if (progressLabel.textContent !== label) progressLabel.textContent = label;
  }

  async function refresh(): Promise<void> {
    if (!canStore) return;
    try {
      available = await maps.status();
    } catch {
      canStore = false;
    }
    render();
  }

  async function download(automatic = false): Promise<void> {
    if (transfer) return;
    const request = new AbortController();
    const focus = document.activeElement;
    transfer = request;
    transferStatus = automatic ? '' : '正在准备下载';
    notice = '';
    render();
    if (focus === downloadButton || focus === quickDownload) pause.focus();
    let started = false;
    try {
      await maps.download(size => {
        if (request.signal.aborted) return;
        if (!started) {
          transferStatus = available.active?.complete ? '正在更新地图' : '正在下载上海地图';
          started = true;
          render();
        }
        showProgress(size);
      }, request.signal, automatic);
    } catch (error) {
      notice = request.signal.aborted ? '下载已暂停'
        : error instanceof DOMException && error.name === 'QuotaExceededError' ? '浏览器存储空间不足'
          : '下载未完成 · 可重试';
    } finally {
      const restoreFocus = document.activeElement === pause;
      transfer = undefined;
      transferStatus = '';
      await refresh();
      if (restoreFocus) {
        const target = !quickDownload.hidden ? quickDownload : !downloadButton.hidden && management.open ? downloadButton : start;
        target.focus();
      }
    }
  }

  async function checkConnection(): Promise<void> {
    quality = 'checking';
    render();
    quality = await checkMapConnection(lifecycle.signal);
    if (!lifecycle.signal.aborted) render();
  }

  form.addEventListener('submit', event => {
    if (start.disabled) event.preventDefault();
  });
  retry.addEventListener('click', () => void checkConnection());
  quickDownload.addEventListener('click', () => void download());
  downloadButton.addEventListener('click', () => void download());
  pause.addEventListener('click', () => transfer?.abort());
  window.addEventListener('pagehide', () => {
    lifecycle.abort();
    transfer?.abort();
  });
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
  void Promise.all([checkConnection(), refresh()]).then(() => {
    if (!lifecycle.signal.aborted && canStore && available.active?.complete) void download(true);
  });
}
