import { trainer } from './aircraft';
import { FlightClock, fixedStep } from './clock';
import { flightReadings, interpolateFlight, stepFlight, type Controls } from './dynamics';
import { allowsAcceleration, scenarioNames, spawns, surface, type Scenario } from './scenarios';
import { createFlightScene } from './scene';
import './lab.css';

const flightKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF', 'Space']);

export function startFlightLab(viewport: HTMLDivElement, query: URLSearchParams): void {
  const scene = createFlightScene(viewport, query.has('measure'));
  document.body.classList.add('flight-lab');
  viewport.setAttribute('aria-label', '飞行试验场三维场景');
  const panel = document.createElement('section');
  panel.className = 'flight-panel';
  panel.setAttribute('aria-label', '飞行试验场');
  panel.innerHTML = `
    <div class="flight-telemetry" aria-label="飞行读数" aria-live="off">
      <span>空速 <output id="flight-speed"></output> kt</span>
      <span>离地 <output id="flight-height"></output> m</span>
      <span>航向 <output id="flight-heading"></output>°</span>
      <span>油门 <output id="flight-throttle"></output>%</span>
      <span>垂直速度 <output id="flight-vertical"></output> m/s</span>
    </div>
    <p id="flight-status" role="status"></p>
    <div class="flight-toolbar">
      <label>出生点 <select id="flight-scenario">
        ${Object.entries(scenarioNames).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
      </select></label>
      <label>时间 <select id="flight-rate">
        <option value="1">1×</option><option value="5">5×</option>
        ${query.has('stress') ? '<option value="10">10×（诊断）</option>' : ''}
      </select></label>
      <button type="button" id="flight-pause">继续</button>
      <button type="button" id="flight-reset">重置</button>
      <a href="./">上海观察</a>
    </div>
    <p class="flight-controls">W / S 低头 · 抬头　 A / D 左右转　 R / F 油门　 空格刹车　 Esc 暂停</p>`;
  viewport.after(panel);

  const scenario = panel.querySelector<HTMLSelectElement>('#flight-scenario')!;
  const rate = panel.querySelector<HTMLSelectElement>('#flight-rate')!;
  const pause = panel.querySelector<HTMLButtonElement>('#flight-pause')!;
  const reset = panel.querySelector<HTMLButtonElement>('#flight-reset')!;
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
  let snapCamera = true;
  let lastFrame = performance.now();
  let lastReadout = -Infinity;

  function setPaused(value: boolean): void {
    paused = value;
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
    if (current.phase !== 'impact') setPaused(!paused);
  }

  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      togglePause();
    }
    if (!flightKeys.has(event.code) || paused
      || (event.code === 'Space' && (event.target instanceof HTMLButtonElement || event.target instanceof HTMLSelectElement))) return;
    event.preventDefault();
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
    speed.value = (readings.airspeed * 1.94384).toFixed(0);
    height.value = readings.height.toFixed(0);
    heading.value = String(Math.round(current.heading * 180 / Math.PI) % 360).padStart(3, '0');
    throttle.value = (current.throttle * 100).toFixed(0);
    vertical.value = current.velocity[1].toFixed(1);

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
  }

  function tick(now: number): void {
    const elapsed = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;
    const before = clock.seconds;
    if (!paused) {
      const controls = readControls();
      alpha = clock.advance(elapsed, () => allowsAcceleration(current), () => {
        previous = current;
        current = stepFlight(current, controls, trainer, surface, fixedStep);
        return current.phase !== 'impact';
      });
      if (current.phase === 'impact') setPaused(true);
    }

    if (clock.overloaded) rate.value = '1';
    scene.render(interpolateFlight(previous, current, alpha), Math.min(elapsed, 0.1), clock.seconds - before, snapCamera);
    snapCamera = false;
    if (now - lastReadout >= 80) {
      updateReadout();
      lastReadout = now;
    }
    requestAnimationFrame(tick);
  }

  if (query.has('measure')) {
    Object.assign(window, {
      flyhoodFlight: () => ({
        state: current, steps: clock.steps, seconds: clock.seconds, rate: clock.rate,
        requested: clock.requested, overloaded: clock.overloaded, paused,
        readings: flightReadings(current, trainer, surface),
        render: scene.metrics(),
      }),
    });
  }
  updateReadout();
  requestAnimationFrame(tick);
}
