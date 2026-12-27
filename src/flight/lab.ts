import { MapStream } from '../map-stream';
import { runwayContains, type RunwayDirection } from '../airport';
import { terminalSweep } from './terminal-contact';
import { terrainSurface, TerrainUnavailable } from './terrain-contact';
import { trainer } from './aircraft';
import { createFlightAudio } from './audio';
import type { FlightView } from './camera';
import { FlightClock, fixedStep, type TimeRate } from './clock';
import { flightReadings, interpolateFlight, stepFlight, type Controls, type FlightState } from './dynamics';
import { createMinimap } from './minimap';
import { allowsAcceleration, airportSpawn, scenarioNames, spawns, surface as trainingSurface, type Scenario } from './scenarios';
import { createFlightScene } from './scene';
import './lab.css';

const rates: readonly TimeRate[] = [1, 5, 10];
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

export async function startFlightLab(viewport: HTMLDivElement, query: URLSearchParams): Promise<void> {
  const measure = query.has('measure');
  const airportId = query.get('airport');
  const url = new URL(`${import.meta.env.BASE_URL}maps/shanghai-city-v2/`, location.href);
  const waterTime = { value: 0 };
  let city;
  if (airportId) {
    const map = await MapStream.open(url, { loadRadius: 2700, waterTime });
    const airport = map.airports.get(airportId);
    if (!airport) throw new Error('Airport is unavailable in this city package.');
    city = { map, airport };
  }
  const apron = city?.airport.details?.apron;
  const directions: RunwayDirection[] = city?.airport.runways.flatMap(runway => [
    { runway, end: 0 as const }, { runway, end: 1 as const },
  ]) ?? [];
  const map = city?.map;
  const airport = city?.airport;
  const runwayAt = (x: number, z: number) => airport?.runways.find(runway => runwayContains(runway, x, z));
  const pavedAt = (x: number, z: number) => !!runwayAt(x, z) || (map?.surfaceIncludes(x, z, 'airportPavement') ?? false);
  const surface = map && airport ? terrainSurface((x, z) => map.terrainAt({ x, z }), map.terrainStep, {
    roughGround: (x, z) => !pavedAt(x, z),
    water: (x, z) => map.surfaceIncludes(x, z, 'water'),
    obstacleSweep: terminalSweep(airport.terminals),
  }) : trainingSurface;
  const scene = createFlightScene(viewport, measure, surface, city);
  const audio = createFlightAudio(measure);
  document.body.classList.add('flight-lab');
  viewport.setAttribute('aria-label', airport?.name ?? '飞行试验场三维场景');
  const panel = document.createElement('section');
  panel.className = 'flight-panel';
  panel.setAttribute('aria-label', airport?.name ?? '飞行试验场');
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
        <div class="compass-readout">
          <span class="compass-bearing"><span id="flight-direction"></span><output id="flight-heading"></output><span class="compass-degree">°</span></span>
        </div>
      </div>
      <div class="flight-session">
        <div class="flight-session-controls" aria-label="飞行状态">
          <button type="button" id="flight-pause">已暂停</button><span aria-hidden="true">·</span>
          <button type="button" id="flight-rate">1×</button>
        </div>
        <p id="flight-alert" role="status" hidden></p>
        ${airport ? '<button type="button" class="flight-retry" id="flight-retry" hidden>重试加载地图</button>' : ''}
      </div>
    </div>
    <div class="flight-minimap">
      <div class="flight-map-frame">
        <canvas id="flight-minimap" width="352" height="352" role="img" aria-label="北向上的跑道图，中央箭头表示飞机与航向"></canvas>
        <span class="flight-map-north" aria-hidden="true">N</span>
        <span class="flight-map-scale" aria-hidden="true">1 km</span>
      </div>
      ${airport ? '<div class="flight-map-distance"><strong id="flight-airfield"></strong><span id="flight-surface-label"></span></div>' : ''}
      <div class="flight-map-distance">距跑道中心 <output id="flight-runway-distance" aria-live="off"></output></div>
      ${airport ? '<a class="flight-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>' : ''}
    </div>
    <div class="flight-dock">
      <section id="flight-menu" class="flight-menu" aria-label="试飞菜单" hidden>
        ${airport ? `<label>跑道 <select id="flight-runway">
          ${directions.map(({ runway, end }, index) => `<option value="${index}">${runway.refs[end]}</option>`).join('')}
        </select></label>` : ''}
        <label>出生点 <select id="flight-scenario">
          ${Object.entries(airport ? { ...scenarioNames, taxi: '滑行道练习', ...(apron ? { apron: `${apron.ref} 号机位 · 机坪` } : {}) } : scenarioNames).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
        </select></label>
        <div class="flight-menu-actions">
          <button type="button" id="flight-view"></button>
          <button type="button" id="flight-sound" aria-pressed="true">声音</button>
          <button type="button" id="flight-reset">重置</button>
          <a href="${airport ? '?map=city' : './'}">上海观察</a>
        </div>
      </section>
      <div class="flight-controls">
        <span><kbd>W</kbd> <kbd>S</kbd> 俯仰</span>
        <span><kbd>A</kbd> <kbd>D</kbd> 左右转</span>
        <span><kbd>R</kbd> <kbd>F</kbd> 油门</span>
        <span id="flight-brake"><kbd>空格</kbd> 刹车</span>
        <span><kbd>V</kbd> 切视角</span>
        <span><kbd>左键拖动</kbd> 环视</span>
        <span><kbd>Esc</kbd> 暂停</span>
        <button type="button" id="flight-menu-toggle" aria-expanded="false" aria-controls="flight-menu">菜单</button>
      </div>
    </div>`;
  viewport.after(panel);

  const scenario = panel.querySelector<HTMLSelectElement>('#flight-scenario')!;
  const runway = panel.querySelector<HTMLSelectElement>('#flight-runway');
  const airportLabel = panel.querySelector<HTMLElement>('#flight-airfield');
  const surfaceLabel = panel.querySelector<HTMLElement>('#flight-surface-label');
  const retry = panel.querySelector<HTMLButtonElement>('#flight-retry');
  const selectedRunway = () => directions[Number(runway?.value ?? 0)]!;
  const rate = panel.querySelector<HTMLButtonElement>('#flight-rate')!;
  const menu = panel.querySelector<HTMLElement>('#flight-menu')!;
  const menuToggle = panel.querySelector<HTMLButtonElement>('#flight-menu-toggle')!;
  const minimap = createMinimap(
    panel.querySelector<HTMLCanvasElement>('#flight-minimap')!, panel.querySelector<HTMLOutputElement>('#flight-runway-distance')!,
    airport ? selectedRunway : undefined, directions.filter(direction => direction.end === 0),
  );
  const pause = panel.querySelector<HTMLButtonElement>('#flight-pause')!;
  const brakeHint = panel.querySelector<HTMLSpanElement>('#flight-brake')!;
  const reset = panel.querySelector<HTMLButtonElement>('#flight-reset')!;
  const viewButton = panel.querySelector<HTMLButtonElement>('#flight-view')!;
  const sound = panel.querySelector<HTMLButtonElement>('#flight-sound')!;
  const direction = panel.querySelector<HTMLSpanElement>('#flight-direction')!;
  const compassStrip = panel.querySelector<HTMLDivElement>('.compass-strip')!;
  const trend = panel.querySelector<HTMLSpanElement>('#flight-trend')!;
  const power = panel.querySelector<HTMLDivElement>('.flight-power')!;
  const alert = panel.querySelector<HTMLParagraphElement>('#flight-alert')!;
  const speed = panel.querySelector<HTMLOutputElement>('#flight-speed')!;
  const height = panel.querySelector<HTMLOutputElement>('#flight-height')!;
  const heading = panel.querySelector<HTMLOutputElement>('#flight-heading')!;
  const throttle = panel.querySelector<HTMLOutputElement>('#flight-throttle')!;
  const vertical = panel.querySelector<HTMLOutputElement>('#flight-vertical')!;

  const keys = new Set<string>();
  const clock = new FlightClock();
  function spawn(): ReturnType<typeof airportSpawn> {
    const id = scenario.value as Scenario | 'taxi' | 'apron';
    return airport ? airportSpawn(airport, selectedRunway(), id) : spawns[id as Scenario];
  }

  let current = spawn();
  let previous = current;
  let alpha = 0;
  let paused = true;
  let view: FlightView = 'chase';
  let muted = false;
  let snapCamera = true;
  let lastFrame = performance.now();
  let lastReadout = -Infinity;
  let compassDegrees = NaN;
  let shownBearing = NaN;
  let lastMapFrame = -Infinity;
  let blocked: { x: number; z: number } | undefined;
  const atAircraft = () => ({ x: current.position[0], z: current.position[2] });
  const terrainReady = () => !map || map.coversTerrain(atAircraft(), blocked ?? atAircraft());
  let drag: { id: number; x: number; y: number } | undefined;

  function setPaused(value: boolean): void {
    paused = value;
    audio.setActive(!paused);
    keys.clear();
    brakeHint.classList.remove('is-braking');
    lastFrame = performance.now();
    lastReadout = -Infinity;
    updateSessionControls();
  }

  function restart(): void {
    current = spawn();
    blocked = undefined;
    previous = current;
    snapCamera = true;
    scene.center();
    lastMapFrame = -Infinity;
    clock.reset();
    alpha = 0;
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
    if (current.phase === 'impact' || !terrainReady()) return;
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
    viewButton.textContent = label;
    viewButton.setAttribute('aria-label', `切换视角，当前${label}`);
  }

  function toggleView(): void {
    view = view === 'chase' ? 'cockpit' : 'chase';
    scene.center();
    updateViewButton();
    lastReadout = -Infinity;
  }

  function setMenu(open: boolean, restoreFocus = false): void {
    if (open === !menu.hidden) return;
    menu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    if (open) scenario.focus();
    else if (restoreFocus) menuToggle.focus();
    else if (document.activeElement instanceof HTMLElement && menu.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  function stopDrag(): void {
    if (!drag) return;
    const { id } = drag;
    drag = undefined;
    viewport.classList.remove('flight-dragging');
    scene.endLook(performance.now());
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
  }

  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    event.preventDefault();
    scene.beginLook();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('flight-dragging');
  });
  viewport.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    if (!(event.buttons & 1)) {
      stopDrag();
      return;
    }
    scene.pan(event.clientX - drag.x, event.clientY - drag.y, view);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  viewport.addEventListener('pointerup', event => {
    if (event.pointerId === drag?.id && !(event.buttons & 1)) stopDrag();
  });
  viewport.addEventListener('pointercancel', event => {
    if (event.pointerId === drag?.id) stopDrag();
  });
  viewport.addEventListener('lostpointercapture', event => {
    if (event.pointerId === drag?.id) stopDrag();
  });

  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      if (menu.hidden) togglePause();
      else setMenu(false, true);
      return;
    }
    if (event.target instanceof HTMLSelectElement) return;
    if (event.code === 'KeyV' && !event.repeat) {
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
  function pauseInBackground(): void {
    stopDrag();
    setMenu(false);
    setPaused(true);
  }

  window.addEventListener('blur', pauseInBackground);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseInBackground();
  });
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !menu.contains(event.target) && !menuToggle.contains(event.target)) {
      setMenu(false);
    }
  });
  menuToggle.addEventListener('click', () => setMenu(menu.hidden, true));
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
    setMenu(false, true);
  });
  retry?.addEventListener('click', () => map?.retry());
  runway?.addEventListener('change', () => restart());
  scenario.addEventListener('change', () => {
    restart();
    setMenu(false, true);
  });

  function nextRate(): TimeRate {
    return rates[(rates.indexOf(clock.requested) + 1) % rates.length]!;
  }

  rate.addEventListener('click', () => {
    clock.requested = nextRate();
    clock.overloaded = false;
    rate.blur();
    updateSessionControls();
  });

  function updateSessionControls(): void {
    const state = paused ? '已暂停' : current.phase === 'ground' ? '地面' : '飞行中';
    if (pause.textContent !== state) pause.textContent = state;
    pause.title = paused ? '继续飞行' : '暂停飞行';
    pause.setAttribute('aria-label', `${state}，${pause.title}`);
    pause.disabled = current.phase === 'impact' || !terrainReady();

    const selected = `${clock.requested}×`;
    if (rate.textContent !== selected) rate.textContent = selected;
    const limited = clock.requested !== 1 && (!terrainReady() || !allowsAcceleration(current, surface));
    const reason = clock.overloaded ? '因帧预算降回 1×，' : limited ? '地面或进近实际为 1×，' : '';
    rate.title = `当前选择 ${selected}，${reason}点击切换至 ${nextRate()}×`;
    rate.setAttribute('aria-label', rate.title);
    rate.classList.toggle('flight-rate-limited', limited || clock.overloaded);
  }

  function updateReadout(): void {
    const ready = terrainReady();
    const readings = ready ? flightReadings(current, trainer, surface) : undefined;
    const knots = (readings?.airspeed ?? 0) * 1.94384;
    speed.value = knots.toFixed(0);
    height.value = readings?.height.toFixed(0) ?? '—';
    if (!paused && readings) audio.update(current.power, readings.airspeed, view);
    throttle.value = (current.throttle * 100).toFixed(0);
    vertical.value = current.velocity[1].toFixed(1);
    const trendMark = current.velocity[1] > 0.15 ? '↗' : current.velocity[1] < -0.15 ? '↘' : '—';
    if (trend.textContent !== trendMark) trend.textContent = trendMark;
    power.style.setProperty('--flight-throttle', `${(current.throttle * 100).toFixed(1)}%`);

    updateSessionControls();
    if (airport && airportLabel && surfaceLabel) {
      const [x, , z] = current.position;
      const label = `${airport.name} · ${selectedRunway().runway.refs[selectedRunway().end]}`;
      if (airportLabel.textContent !== label) airportLabel.textContent = label;
      const strip = runwayAt(x, z);
      const groundLabel = ready && current.phase === 'ground'
        ? strip ? '跑道' : pavedAt(x, z) ? '滑行道 / 停机坪' : '跑道外 · 非铺装地面'
        : '';
      if (surfaceLabel.textContent !== groundLabel) surfaceLabel.textContent = groundLabel;
    }
    const stallPrompt = (readings?.angleOfAttack ?? 0) >= 0 ? '降低机头以恢复空速' : '抬高机头以减小负迎角';
    const outside = map?.outside || (blocked && (map?.outsideTerrain(blocked) ?? false));
    const failures = map?.failures.length ?? 0;
    if (retry) retry.hidden = !failures;
    const impactLabel = current.impactCause === 'obstacle' ? '撞击航站楼' : current.impactCause === 'water' ? '触水' : '硬着陆';
    const warning = current.phase === 'impact' ? `${impactLabel} · 请在菜单中重置`
      : outside ? '已到达地图边界 · 可在菜单中重置'
      : !ready && failures ? '地表加载失败 · 重试后继续'
      : !ready ? '正在加载地表…'
      : !paused && readings?.stalled ? `失速 · ${stallPrompt}` : '';
    if (alert.textContent !== warning) alert.textContent = warning;
    alert.hidden = !warning;
  }

  function tick(now: number): void {
    const elapsed = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;
    const before = clock.seconds;
    let landed = false;
    if (map) {
      waterTime.value = now / 1000;
      map.update(atAircraft(), blocked && !map.outsideTerrain(blocked) ? blocked : undefined);
      if (blocked && terrainReady()) blocked = undefined;
    }
    if (!paused) {
      const controls = readControls();
      alpha = clock.advance(elapsed, () => allowsAcceleration(current, surface), () => {
        let next: FlightState;
        try {
          next = stepFlight(current, controls, trainer, surface, fixedStep);
        } catch (error) {
          if (!(error instanceof TerrainUnavailable)) throw error;
          blocked = error.point;
          setPaused(true);
          return 'waiting';
        }
        previous = current;
        current = next;
        landed ||= previous.phase === 'airborne' && current.phase === 'ground';
        return current.phase !== 'impact';
      });
      brakeHint.classList.toggle('is-braking', controls.brake && current.phase === 'ground');
      if (current.phase === 'impact') setPaused(true);
    }

    if (landed) audio.touchdown();
    if (now - lastReadout >= 80) {
      updateReadout();
      lastReadout = now;
    }
    const displayed = interpolateFlight(previous, current, alpha);
    if (now - lastMapFrame >= 33) {
      minimap(displayed);
      lastMapFrame = now;
    }
    const degrees = displayed.heading * 180 / Math.PI;
    const bearing = Math.round(degrees) % 360;
    if (bearing !== shownBearing) {
      shownBearing = bearing;
      heading.value = String(bearing).padStart(3, '0');
      direction.textContent = cardinal[Math.round(bearing / 45) % 8]!;
    }
    if (Math.abs(degrees - compassDegrees) >= 0.1 || Number.isNaN(compassDegrees)) {
      compassDegrees = degrees;
      compassStrip.style.transform = `translateX(${(compassStart - degrees) * pixelsPerDegree}px)`;
    }
    scene.render(displayed, paused ? 0 : elapsed, clock.seconds - before, view, snapCamera, now);
    snapCamera = false;
    requestAnimationFrame(tick);
  }

  if (measure) {
    Object.assign(window, {
      flyhoodFlight: () => ({
        state: current, steps: clock.steps, seconds: clock.seconds, rate: clock.rate,
        requested: clock.requested, overloaded: clock.overloaded, paused,
        readings: terrainReady() ? flightReadings(current, trainer, surface) : undefined,
        airport: airport && { ready: terrainReady(), failures: map?.failures, runway: selectedRunway(),
          onRunway: Boolean(runwayAt(current.position[0], current.position[2])),
          paved: pavedAt(current.position[0], current.position[2]), tiles: map?.loadedCount },
        render: scene.metrics(), view, audio: audio.metrics(),
      }),
    });
  }
  updateViewButton();
  updateReadout();
  requestAnimationFrame(tick);
}
