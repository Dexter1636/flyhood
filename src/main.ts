import './style.css';

const query = new URLSearchParams(location.search);
const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

const mode = query.get('mode');
const launch = import.meta.env.MODE === 'offline' && query.has('credits')
  ? import('./offline-release').then(({ showOfflineCredits }) => showOfflineCredits())
  : mode === 'flight' || mode === 'play'
  ? import('./flight/lab').then(({ startFlightLab }) => startFlightLab(viewport, query))
  : query.has('map') || query.has('route')
    ? import('./observation-page').then(({ startObservation }) => startObservation())
  : import('./game/home').then(({ showHome }) => showHome(query));

launch.catch((error: unknown) => {
  console.error(error);
  status.textContent = import.meta.env.MODE === 'offline'
    ? '无法加载场景。请确认文件下载完整，并使用支持 WebGL 2 的桌面浏览器打开。'
    : '无法加载场景。请通过本地服务打开，并确认浏览器支持 WebGL 2。';
  const retry = document.querySelector<HTMLButtonElement>('#retry');
  if (retry) {
    retry.hidden = false;
    retry.onclick = () => location.reload();
  }
});
