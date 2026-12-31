import { freeSpawns, modes, readAirport, readMode, shanghaiAirports } from './config';
import { showFlightLaunch } from './map-download';
import { gameStore } from './storage';
import shanghaiCover from './shanghai-cover-1920.webp';
import shanghaiCover4k from './shanghai-cover-3840.webp';
import { creditsHref } from '../navigation';
import './home.css';

export function showHome(query: URLSearchParams): void {
  const main = document.querySelector('main')!;
  document.body.classList.add('game-home');
  main.innerHTML = `
    <div class="home-layout">
      <div class="home-scenery" aria-hidden="true">
        <img src="${shanghaiCover}" srcset="${shanghaiCover} 1920w, ${shanghaiCover4k} 3840w"
          sizes="max(100vw, 100vh * 16 / 9)" width="1920" height="1080" fetchpriority="high" alt="">
      </div>
      <div class="home-content">
        <div class="home-brand">
          <h1>Flyhood</h1>
          <p>Your city. Your sky.</p>
        </div>
        <form class="home-flight" method="get">
          <input type="hidden" name="mode" value="play">
          <fieldset class="home-modes" aria-describedby="home-mode-description">
            <legend class="home-visually-hidden">选择玩法</legend>
            <div class="home-mode-list">
              ${Object.entries(modes).map(([id, { title }]) => `
                <label data-mode="${id}">
                  <input type="radio" name="activity" value="${id}">
                  <span class="home-mode-icon" aria-hidden="true"></span>
                  <strong>${title}</strong>
                </label>`).join('')}
            </div>
          </fieldset>
          <p class="home-visually-hidden" id="home-mode-description"></p>
          <div class="home-options">
            <label for="home-airport">出发地</label>
            <select id="home-airport" name="airport">
              <option value="">黄浦江观景</option>
              ${Object.entries(shanghaiAirports).map(([id, { name }]) => `<option value="${id}">${name}</option>`).join('')}
            </select>
            <label id="home-spawn-label" for="home-spawn">出生点</label>
            <select id="home-spawn" name="spawn">
              ${Object.entries(freeSpawns).filter(([id]) => id !== 'river').map(([id, label]) => `
                <option value="${id}">${label}</option>`).join('')}
            </select>
          </div>
          <p class="home-runway" id="home-runway" aria-live="polite" hidden></p>
          ${query.has('measure') ? '<input type="hidden" name="measure" value="1">' : ''}
          <section class="home-launch" aria-label="起飞准备"></section>
        </form>
      </div>
      <footer class="home-footer">
        <a href="?map=city">上海全图</a>
        <a href="${creditsHref}">© OpenStreetMap contributors · 数据来源</a>
      </footer>
    </div>`;

  const form = main.querySelector('form')!;
  const airport = form.querySelector<HTMLSelectElement>('#home-airport')!;
  const spawn = form.querySelector<HTMLSelectElement>('#home-spawn')!;
  const spawnLabel = form.querySelector<HTMLElement>('#home-spawn-label')!;
  const runway = form.querySelector<HTMLElement>('#home-runway')!;
  const description = form.querySelector<HTMLElement>('#home-mode-description')!;
  const river = airport.options[0]!;
  const store = gameStore();
  const initialMode = readMode(query.get('choose'));
  form.querySelector<HTMLInputElement>(`input[value="${initialMode}"]`)!.checked = true;
  airport.value = readAirport(query.get('airport')) ?? '';
  let freeAirport = airport.value;
  let challengeAirport = readAirport(query.get('airport')) ?? 'ZSSS';
  let previousMode = initialMode;
  if (initialMode !== 'free') airport.value = challengeAirport;

  function update(): void {
    const mode = readMode(new FormData(form).get('activity')?.toString());
    description.textContent = modes[mode].description;
    if (mode !== previousMode) {
      if (previousMode === 'free') freeAirport = airport.value;
      else challengeAirport = readAirport(airport.value) ?? challengeAirport;
      airport.value = mode === 'free' ? freeAirport : challengeAirport;
      previousMode = mode;
    }
    river.hidden = river.disabled = mode !== 'free';
    const selected = readAirport(airport.value);
    spawn.hidden = spawn.disabled = mode !== 'free' || !selected;
    spawnLabel.hidden = spawn.hidden;
    runway.hidden = mode === 'free' || !selected;
    if (mode !== 'free' && selected) {
      const best = store.best(selected, mode);
      runway.textContent = `跑道 ${shanghaiAirports[selected][mode]}${best === undefined ? '' : ` · 个人最佳 ${best} 分`}`;
    }
  }
  form.addEventListener('change', update);
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  update();
  showFlightLaunch(form, form.querySelector<HTMLElement>('.home-launch')!);
}
