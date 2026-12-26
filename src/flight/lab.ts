import { trainer } from './aircraft';
import { createFlightAudio } from './audio';
import type { FlightView } from './camera';
import { FlightClock, fixedStep } from './clock';
import { flightReadings, interpolateFlight, stepFlight, type Controls } from './dynamics';
import { allowsAcceleration, scenarioNames, spawns, surface, type Scenario } from './scenarios';
import { createFlightScene } from './scene';
import './lab.css';

const flightKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF', 'Space']);
const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const compassStart = -60;
const pixelsPerDegree = 3;

function compassMarks(): string {
  let marks = '';
  for (let angle = compassStart; angle <= 420; angle += 5) {
    const bearing = (angle + 360) % 360;
    const label = bearing % 90 === 0 ? cardinal[bearing / 45]
      : bearing % 30 === 0 ? String(bearing).padStart(3, '0') : undefined;
    marks += `<span class="compass-mark${label === undefined ? '' : ' compass-major'}"
      style="left:${(angle - compassStart) * pixelsPerDegree}px">${label ?? ''}</span>`;
  }
  return marks;
}

export function startFlightLab(viewport: HTMLDivElement, query: URLSearchParams): void {
  const measure = query.has('measure');
  const scene = createFlightScene(viewport, measure);
  const audio = createFlightAudio(measure);
  document.body.classList.add('flight-lab');
  viewport.setAttribute('aria-label', '飞行试验场三维场景');
  const panel = document.createElement('section');
  panel.className = 'flight-panel';
  panel.setAttribute('aria-label', '飞行试验场');
  panel.innerHTML = `
    <div class="flight-hud">
      <div class="flight-telemetry" aria-label="飞行读数" aria-live="off">
        <div><span class="flight-label">空速</span><output id="flight-speed"></output> <span class="flight-unit">kt</span></div>
        <div><span class="flight-label">离地</span><output id="flight-height"></output> <span class="flight-unit">m</span></div>
        <div><span class="flight-label">升降率 <span id="flight-trend" aria-hidden="true"></span></span><output id="flight-vertical"></output> <span class="flight-unit">m/s</span></div>
        <div class="flight-power"><span class="flight-label">油门</span><output id="flight-throttle"></output> <span class="flight-unit">%</span>
          <span class="flight-power-track" aria-hidden="true"></span>
        </div>
      </div>
      <div class="flight-compass" aria-label="航向" aria-live="off">
        <div class="compass-tape" aria-hidden="true"><div class="compass-strip">${compassMarks()}</div></div>
        <div class="compass-readout"><span id="flight-direction"></span><output id="flight-heading"></output>°</div>
      </div>
      <p id="flight-status" role="status"></p>
    </div>
    <div class="flight-dock">
      <div class="flight-toolbar">
        <label>出生点 <select id="flight-scenario">
          ${Object.entries(scenarioNames).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
        </select></label>
        <label>时间 <select id="flight-rate">
          <option value="1">1×</option><option value="5">5×</option>
          ${query.has('stress') ? '<option value="10">10×（诊断）</option>' : ''}
        </select></label>
        <button type="button" id="flight-view"></button>
        <button type="button" id="flight-sound" aria-pressed="true">声音</button>
        <button type="button" id="flight-reset">重置</button>
        <button type="button" id="flight-pause">继续</button>
        <a href="./">上海观察</a>
      </div>
      <div class="flight-controls">
        <span><kbd>W</kbd> <kbd>S</kbd> 低头 · 抬头</span>
        <span><kbd>A</kbd> <kbd>D</kbd> 左右转</span>
        <span><kbd>R</kbd> <kbd>F</kbd> 油门</span>
        <span><kbd>空格</kbd> 刹车</span>
        <span><kbd>C</kbd> 切视角</span>
        <span><kbd>Esc</kbd> 暂停</span>
      </div>
    </div>`;
  viewport.after(panel);

  const scenario = panel.querySelector<HTMLSelectElement>('#flight-scenario')!;
  const rate = panel.querySelector<HTMLSelectElement>('#flight-rate')!;
  const pause = panel.querySelector<HTMLButtonElement>('#flight-pause')!;
  const reset = panel.querySelector<HTMLButtonElement>('#flight-reset')!;
  const viewButton = panel.querySelector<HTMLButtonElement>('#flight-view')!;
  const sound = panel.querySelector<HTMLButtonElement>('#flight-sound')!;
  const direction = panel.querySelector<HTMLSpanElement>('#flight-direction')!;
  const compassStrip = panel.querySelector<HTMLDivElement>('.compass-strip')!;
  const trend = panel.querySelector<HTMLSpanElement>('#flight-trend')!;
  const power = panel.querySelector<HTMLDivElement>('.flight-power')!;
  const status = panel.querySelector<HTMLParagraphElement>('#flight-status')!;
  const speed = panel.querySelector<HTMLOutputElement>('#flight-speed')!;
  const height = panel.querySelector<HTMLOutputElement>('#flight-height')!;
  const heading = panel.querySelector<HTMLOutputElement>('#flight-heading')!;
  const throttle = panel.querySelector<HTMLOutputElement>('#flight-throttle')!;
  const vertical = panel.querySelector<HTMLOutputElement>('#flight-vertical')!;

  const keys = new Set<string>();
  const clock = new FlightClock();
  let current = spawns.takeoff;
  let previous = current;
  let alpha = 0;
  let paused = true;
  let view: FlightView = 'chase';
  let muted = false;
  let snapCamera = true;
  let lastFrame = performance.now();
  let lastReadout = -Infinity;
  let compassDegrees = NaN;

  function setPaused(value: boolean): void {
    paused = value;
    audio.setActive(!paused);
    keys.clear();
    lastFrame = performance.now();
    lastReadout = -Infinity;
    pause.textContent = paused ? '继续' : '暂停';
  }

  function restart(): void {
    current = spawns[scenario.value as Scenario];
    previous = current;
    snapCamera = true;
    clock.reset();
    alpha = 0;
    rate.value = '1';
    setPaused(true);
  }

  function readControls(): Controls {
    const pressed = (key: string) => Number(keys.has(key));
    return {
      pitch: pressed('KeyS') - pressed('KeyW'),
      roll: pressed('KeyD') - pressed('KeyA'),
      throttle: pressed('KeyR') - pressed('KeyF'),
      brake: keys.has('Space'),
    };
  }

  function togglePause(): void {
    if (current.phase === 'impact') return;
    if (paused) unlockAudio();
    setPaused(!paused);
  }

  function unlockAudio(): void {
    if (sound.disabled || audio.unlock()) return;
    sound.disabled = true;
    sound.textContent = '声音不可用';
  }

  function updateViewButton(): void {
    const label = view === 'chase' ? '外部视角' : '驾驶舱';
    panel.dataset.view = view;
    viewButton.textContent = label;
    viewButton.setAttribute('aria-label', `切换视角，当前${label}`);
  }

  function toggleView(): void {
    view = view === 'chase' ? 'cockpit' : 'chase';
    updateViewButton();
    lastReadout = -Infinity;
  }

  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      togglePause();
      return;
    }
    if (event.code === 'KeyC' && !event.repeat) {
      event.preventDefault();
      toggleView();
      return;
    }
    if (!flightKeys.has(event.code) || paused
      || (event.code === 'Space' && (event.target instanceof HTMLButtonElement || event.target instanceof HTMLSelectElement))) return;
    event.preventDefault();
    if (!event.repeat) unlockAudio();
    keys.add(event.code);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => setPaused(true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPaused(true);
  });
  pause.addEventListener('click', () => {
    togglePause();
    pause.blur();
  });
  viewButton.addEventListener('click', () => {
    toggleView();
    viewButton.blur();
  });
  sound.addEventListener('click', () => {
    muted = !muted;
    audio.setMuted(muted);
    if (!muted) unlockAudio();
    sound.setAttribute('aria-pressed', String(!muted));
    sound.blur();
  });
  reset.addEventListener('click', () => {
    restart();
    reset.blur();
  });
  scenario.addEventListener('change', () => {
    restart();
    scenario.blur();
  });
  rate.addEventListener('change', () => {
    clock.requested = rate.value === '5' ? 5 : rate.value === '10' ? 10 : 1;
    clock.overloaded = false;
    rate.blur();
    lastReadout = -Infinity;
  });

  function updateReadout(): void {
    const readings = flightReadings(current, trainer, surface);
    const knots = readings.airspeed * 1.94384;
    speed.value = knots.toFixed(0);
    height.value = readings.height.toFixed(0);
    const bearing = (Math.round(current.heading * 180 / Math.PI) + 360) % 360;
    heading.value = String(bearing).padStart(3, '0');
    direction.textContent = cardinal[Math.round(bearing / 45) % 8]!;
    if (!paused) audio.update(current.power, readings.airspeed, view);
    throttle.value = (current.throttle * 100).toFixed(0);
    vertical.value = current.velocity[1].toFixed(1);
    const trendMark = current.velocity[1] > 0.15 ? '↗' : current.velocity[1] < -0.15 ? '↘' : '—';
    if (trend.textContent !== trendMark) trend.textContent = trendMark;
    power.style.setProperty('--flight-throttle', `${(current.throttle * 100).toFixed(1)}%`);

    pause.disabled = current.phase === 'impact';
    const stallPrompt = readings.angleOfAttack >= 0 ? '降低机头以恢复空速' : '抬高机头以减小负迎角';
    const state = current.phase === 'impact' ? '硬着陆 · 请重置'
      : paused ? '已暂停' : readings.stalled ? `失速 · ${stallPrompt}`
      : current.phase === 'ground' ? '地面' : '飞行中';
    const time = clock.overloaded ? '1× · 已因帧预算降档'
      : clock.requested !== 1 && !allowsAcceleration(current) ? '1× · 地面或进近限速'
      : `${clock.requested}×`;
    const message = `${state}　·　${time}`;
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle('flight-alert', readings.stalled || current.phase === 'impact');
  }

  function tick(now: number): void {
    const elapsed = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;
    const before = clock.seconds;
    let landed = false;
    if (!paused) {
      const controls = readControls();
      alpha = clock.advance(elapsed, () => allowsAcceleration(current), () => {
        previous = current;
        current = stepFlight(current, controls, trainer, surface, fixedStep);
        landed ||= previous.phase === 'airborne' && current.phase === 'ground';
        return current.phase !== 'impact';
      });
      if (current.phase === 'impact') setPaused(true);
    }

    if (landed) audio.touchdown();
    if (clock.overloaded) rate.value = '1';
    if (now - lastReadout >= 80) {
      updateReadout();
      lastReadout = now;
    }
    const displayed = interpolateFlight(previous, current, alpha);
    const degrees = displayed.heading * 180 / Math.PI;
    if (Math.abs(degrees - compassDegrees) >= 0.1 || Number.isNaN(compassDegrees)) {
      compassDegrees = degrees;
      compassStrip.style.transform = `translateX(${(compassStart - degrees) * pixelsPerDegree}px)`;
    }
    scene.render(displayed, paused ? 0 : elapsed, clock.seconds - before, view, snapCamera);
    snapCamera = false;
    requestAnimationFrame(tick);
  }

  if (measure) {
    Object.assign(window, {
      flyhoodFlight: () => ({
        state: current, steps: clock.steps, seconds: clock.seconds, rate: clock.rate,
        requested: clock.requested, overloaded: clock.overloaded, paused,
        readings: flightReadings(current, trainer, surface),
        render: scene.metrics(), view, audio: audio.metrics(),
      }),
    });
  }
  updateViewButton();
  updateReadout();
  requestAnimationFrame(tick);
}
