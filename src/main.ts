import './style.css';

const query = new URLSearchParams(location.search);
const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;

const mode = query.get('mode');
const launch = mode === 'flight' || mode === 'play'
  ? import('./flight/lab').then(({ startFlightLab }) => startFlightLab(viewport, query))
  : query.has('map') || query.has('route')
    ? import('./observation-page').then(({ startObservation }) => startObservation())
  : import('./game/home').then(({ showHome }) => showHome(query));

launch.catch((error: unknown) => {
  console.error(error);
  status.textContent = '无法加载场景。请通过本地服务打开，并确认浏览器支持 WebGL 2。';
  const retry = document.querySelector<HTMLButtonElement>('#retry');
  if (retry) {
    retry.hidden = false;
    retry.onclick = () => location.reload();
  }
});
