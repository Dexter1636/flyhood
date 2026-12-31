import { MapStream } from '../map-stream';
import { creditsHref, homeHref } from '../navigation';
import { CityDownload, cityMapBase } from '../city-download';
import { runwayContains, type RunwayDirection } from '../airport';
import { terrainSurface, TerrainUnavailable } from './terrain-contact';
import { trainer } from './aircraft';
import { readGame, airportDestination, landmarks, mapRegions, modes, shanghaiAirports, type Destination } from '../game/config';
import { createChallenge, type ChallengeResult } from '../game/challenge';
import { impactFeedback } from '../game/impact';
import { createFlightResultDialog } from '../game/result';
import { gameStore } from '../game/storage';
import { createFlightAudio } from './audio';
import type { FlightView } from './camera';
import { FlightClock, fixedStep, type TimeRate } from './clock';
import { flightReadings, interpolateFlight, stepFlight, type Controls, type FlightState, type Touchdown } from './dynamics';
import { createMinimap } from './minimap';
import { createFullMap } from './full-map';
import { airportSpawn, riverSpawn, scenarioNames, spawns, surface as trainingSurface, type Scenario } from './scenarios';
import { createFlightScene } from './scene';
import './lab.css';

const rates: readonly TimeRate[] = [1, 5, 10];
const flightKeys = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyR', 'KeyF', 'Space',
]);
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
  const home = homeHref(measure);
  const game = query.get('mode') === 'play' ? readGame(query) : undefined;
  const airportId = game ? game.airport : query.get('airport');
  const store = game && gameStore();
  const variant = game?.mode === 'takeoff' || game?.mode === 'landing' ? game.mode : undefined;
  const url = cityMapBase();
  const waterTime = { value: 0 };
  const map = game || airportId ? await MapStream.open(url, {
    loadRadius: 2700, waterTime, flightCollision: true, read: await new CityDownload(url).open(),
  }) : undefined;
  const airport = airportId ? map?.airports.get(airportId) : undefined;
  if (airportId && !airport) throw new Error('Airport is unavailable in this city package.');
  const airfields = game && map ? [...map.airports.values()] : airport ? [airport] : [];
  const toDirections = (field: typeof airport) => field?.runways.flatMap(runway => [
    { runway, end: 0 as const }, { runway, end: 1 as const },
  ]) ?? [];
  const directions: RunwayDirection[] = toDirections(airport);
  const challengeRef = variant && game?.airport ? shanghaiAirports[game.airport][variant] : undefined;
  const challengeRunway = directions.find(({ runway, end }) => runway.refs[end] === challengeRef);
  if (variant && !challengeRunway) throw new Error('Challenge runway is unavailable.');
  const apron = airport?.details?.apron;
  const strips = airfields.flatMap(field => field.runways);
  const runwayAt = (x: number, z: number) => strips.find(runway => runwayContains(runway, x, z));
  const pavedAt = (x: number, z: number) => !!runwayAt(x, z) || (map?.surfaceIncludes(x, z, 'airportPavement') ?? false);
  const surface = map ? terrainSurface((x, z) => map.terrainAt({ x, z }), map.terrainStep, {
    roughGround: (x, z) => !pavedAt(x, z),
    water: (x, z) => map.surfaceIncludes(x, z, 'water'),
    obstacleSweep: (from, to) => map.obstacles?.sweep(from, to),
    bridgeSweep: (from, to) => map.bridgeObstacles?.sweep(from, to),
    roadDecks: map.roadDecks,
  }) : trainingSurface;
  const scene = createFlightScene(viewport, measure, surface, map && { map, airports: airfields });
  const audio = createFlightAudio(measure);
  document.body.classList.add('flight-lab');
  viewport.setAttribute('aria-label', airport?.name ?? (game ? '上海三维飞行场景' : '飞行试验场三维场景'));
  const panel = document.createElement('section');
  panel.className = 'flight-panel';
  panel.setAttribute('aria-label', airport?.name ?? (game ? '上海自由飞行' : '飞行试验场'));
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
        ${map ? '<button type="button" class="flight-retry" id="flight-retry" hidden>重试加载地图</button>' : ''}
      </div>
    </div>
    ${game ? `<div id="flight-guidance" class="flight-guidance">
      <strong id="flight-activity"></strong>
      <span id="flight-instruction"></span>
      <button type="button" id="flight-start" disabled>开始飞行</button>
    </div>` : ''}
    <div class="flight-minimap">
      <button type="button" class="flight-map-frame" id="flight-map-open" aria-label="展开全屏飞行地图" aria-haspopup="dialog" aria-controls="flight-full-map">
        <canvas id="flight-minimap" width="352" height="352" role="img" aria-label="北向上的小地图，中央箭头表示飞机与航向"></canvas>
        <span class="flight-map-north" aria-hidden="true">N</span>
        <span class="flight-map-scale${game && !airport ? ' flight-map-scale-wide' : ''}" aria-hidden="true">1 km</span>
        <span class="flight-map-expand" aria-hidden="true">展开地图 ↗</span>
      </button>
      ${airport ? '<div class="flight-map-distance"><strong id="flight-airfield"></strong><span id="flight-surface-label"></span></div>' : ''}
      ${game ? '<label class="flight-map-target" id="flight-target" hidden><span>目的地</span><select id="flight-destination"></select></label>' : ''}
      <div class="flight-map-distance" id="flight-nav-row"><span id="flight-nav-label">距跑道中心</span> <output id="flight-runway-distance" aria-live="off"></output></div>
      ${map ? `<a class="flight-attribution" href="${creditsHref}" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors · 数据来源</a>` : ''}
    </div>
    <div class="flight-dock">
      <section id="flight-menu" class="flight-menu" aria-label="${game ? '飞行菜单' : '试飞菜单'}" hidden>
        ${airport && !variant ? `<label>跑道 <select id="flight-runway">
          ${directions.map(({ runway, end }, index) => `<option value="${index}">${runway.refs[end]}</option>`).join('')}
        </select></label>` : ''}
        <label${variant || (game && !airport) ? ' hidden' : ''}>出生点 <select id="flight-scenario">
          ${Object.entries(airport ? { ...scenarioNames, taxi: '滑行道练习', ...(apron ? { apron: `${apron.ref} 号机位 · 机坪` } : {}) } : scenarioNames).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
        </select></label>
        <div class="flight-menu-actions">
          ${game ? `<button type="button" id="flight-continue">继续飞行</button>
          <button type="button" id="flight-reset">重新开始</button>
          <a href="${home}" id="flight-home">返回主菜单</a>
          <details><summary>设置</summary>
            <button type="button" id="flight-view"></button>
            <button type="button" id="flight-sound" aria-pressed="true">声音</button>
            <label><input type="checkbox" id="flight-hints">操作提示</label>
          </details>` : `<button type="button" id="flight-view"></button>
          <button type="button" id="flight-sound" aria-pressed="true">声音</button>
          <button type="button" id="flight-reset">重置</button>
          <a href="${airport ? '?map=city' : homeHref()}">上海观察</a>`}
        </div>
      </section>
      <div class="flight-controls">
        <span><kbd>W</kbd> <kbd>S</kbd> 或 <kbd>↑</kbd> <kbd>↓</kbd> 俯仰</span>
        <span><kbd>A</kbd> <kbd>D</kbd> 或 <kbd>←</kbd> <kbd>→</kbd> 左右转</span>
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
  const selectedRunway = () => challengeRunway ?? directions[Number(runway?.value ?? 0)]!;
  if (game) scenario.value = variant === 'landing' ? 'approach'
    : variant === 'takeoff' || game.spawn === 'river' || (game.spawn === 'apron' && !apron) ? 'takeoff' : game.spawn;
  const rate = panel.querySelector<HTMLButtonElement>('#flight-rate')!;
  const menu = panel.querySelector<HTMLElement>('#flight-menu')!;
  const menuToggle = panel.querySelector<HTMLButtonElement>('#flight-menu-toggle')!;
  const guide = panel.querySelector<HTMLElement>('#flight-guidance');
  const activity = panel.querySelector<HTMLElement>('#flight-activity');
  const instruction = panel.querySelector<HTMLElement>('#flight-instruction');
  const startButton = panel.querySelector<HTMLButtonElement>('#flight-start');
  const resumeButton = panel.querySelector<HTMLButtonElement>('#flight-continue');
  const hints = panel.querySelector<HTMLInputElement>('#flight-hints');
  const destinationControl = panel.querySelector<HTMLSelectElement>('#flight-destination');
  const destinationRow = panel.querySelector<HTMLElement>('#flight-target');
  const navRow = panel.querySelector<HTMLElement>('#flight-nav-row')!;
  const navLabel = panel.querySelector<HTMLElement>('#flight-nav-label')!;
  const mapAirfields = map ? [...map.airports.values()] : [];
  const airportPlaces = mapAirfields.map(airportDestination);
  const destinations = [...landmarks, ...airportPlaces];
  const mapRunways = mapAirfields.flatMap(toDirections).filter(direction => direction.end === 0);
  let destination: Destination | undefined = game?.spawn === 'river' ? destinations[0] : undefined;
  if (destinationControl) {
    destinationControl.replaceChildren(new Option('无目的地', ''), ...destinations.map(({ name }, index) => new Option(name, String(index))));
    destinationControl.value = destination ? '0' : '';
    destinationControl.addEventListener('change', () => {
      destination = destinationControl.value === '' ? undefined : destinations[Number(destinationControl.value)];
      destinationControl.blur();
    });
  }
  const minimap = createMinimap(
    panel.querySelector<HTMLCanvasElement>('#flight-minimap')!, panel.querySelector<HTMLOutputElement>('#flight-runway-distance')!,
    airport ? selectedRunway : undefined, mapRunways,
    map ? { map, points: [...destinations, ...mapRegions], target: () => destination } : undefined,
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
    return airport ? airportSpawn(airport, selectedRunway(), id) : game ? riverSpawn : spawns[id as Scenario];
  }

  let current = spawn();
  let previous = current;
  let alpha = 0;
  let paused = true;
  let graphicsLost = false;
  let view: FlightView = store?.settings.view ?? 'chase';
  let muted = store?.settings.muted ?? false;
  let starting = !!game;
  let freeContinuation = false;
  function newChallenge() {
    return variant && challengeRunway && airport && !freeContinuation
      ? createChallenge(variant, challengeRunway, airport.elevation) : undefined;
  }
  let challenge = newChallenge();
  audio.setMuted(muted);
  sound.setAttribute('aria-pressed', String(!muted));
  if (hints) hints.checked = store?.settings.hints ?? true;
  const showResult = createFlightResultDialog(panel, home, () => {
    restart();
    (startButton ?? pause).focus();
  }, variant && game?.airport && airport && challengeRef ? {
    context: `${airport.name} · ${challengeRef} · ${modes[variant].title}`,
    href: `?choose=${variant}&airport=${game.airport}${measure ? '&measure=1' : ''}`,
    continueFree: () => {
      freeContinuation = true;
      challenge = undefined;
      togglePause();
    },
  } : undefined);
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
  let resumeAfterMap = false;
  const mapButton = panel.querySelector<HTMLButtonElement>('#flight-map-open')!;
  const fullMap = createFullMap(panel, map?.bounds ?? [-1600, -1900, 1600, 1900], mapRunways,
    map ? [...airportPlaces, ...landmarks, ...mapRegions] : [], map && (() => map.readResource('overview.json')), () => {
      if (resumeAfterMap && !document.hidden && document.hasFocus()) {
        togglePause();
        mapButton.blur();
      }
      resumeAfterMap = false;
    });
  mapButton.addEventListener('click', () => {
    if (fullMap.open) return;
    resumeAfterMap = !paused;
    stopDrag();
    setMenu(false);
    setPaused(true);
    fullMap.show(current, destination);
  });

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
    starting = !!game;
    challenge = newChallenge();
    previous = current;
    snapCamera = true;
    scene.center();
    lastMapFrame = -Infinity;
    clock.reset();
    alpha = 0;
    setPaused(true);
  }

  function readControls(): Controls {
    return {
      pitch: Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp')),
      roll: Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft')),
      throttle: Number(keys.has('KeyR')) - Number(keys.has('KeyF')),
      brake: keys.has('Space'),
    };
  }

  function togglePause(): void {
    if (graphicsLost || current.phase === 'impact' || challenge?.result || !terrainReady()) return;
    if (paused) {
      starting = false;
      unlockAudio();
    }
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
    store?.update({ view });
    scene.center();
    updateViewButton();
    lastReadout = -Infinity;
  }

  function setMenu(open: boolean, restoreFocus = false): void {
    if (open === !menu.hidden) return;
    menu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      if (game) setPaused(true);
      (resumeButton && !resumeButton.disabled ? resumeButton : game ? reset : scenario).focus();
    }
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
    if (event.ctrlKey || event.metaKey || event.altKey || panel.querySelector('dialog[open]')) return;
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      if (menu.hidden) togglePause();
      else setMenu(false, true);
      return;
    }
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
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
    resumeAfterMap = false;
    stopDrag();
    setMenu(false);
    setPaused(true);
  }

  window.addEventListener('blur', pauseInBackground);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseInBackground();
  });
  scene.canvas.addEventListener('webglcontextlost', () => {
    graphicsLost = true;
    pauseInBackground();
    updateReadout();
  });
  scene.canvas.addEventListener('webglcontextrestored', () => {
    graphicsLost = false;
    snapCamera = true;
    updateReadout();
  });
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !menu.contains(event.target) && !menuToggle.contains(event.target)) {
      setMenu(false);
    }
  });
  menuToggle.addEventListener('click', () => setMenu(menu.hidden, true));
  function resume(): void {
    setMenu(false);
    if (paused) togglePause();
  }
  startButton?.addEventListener('click', resume);
  resumeButton?.addEventListener('click', resume);
  hints?.addEventListener('change', () => {
    store?.update({ hints: hints.checked });
    updateReadout();
  });
  if (game) {
    const exit = document.createElement('dialog');
    exit.className = 'flight-dialog';
    exit.setAttribute('aria-labelledby', 'flight-exit-title');
    exit.innerHTML = `<h2 id="flight-exit-title">放弃本次挑战？</h2>
      <div class="flight-dialog-actions"><button type="button" autofocus>留在挑战</button>
      <a href="${home}">返回主菜单</a></div>`;
    panel.append(exit);
    exit.querySelector('button')!.addEventListener('click', () => exit.close());
    panel.querySelector('#flight-home')!.addEventListener('click', event => {
      if (!challenge || challenge.result) return;
      event.preventDefault();
      setMenu(false);
      exit.showModal();
    });
    exit.addEventListener('close', () => menuToggle.focus());
  }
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
    store?.update({ muted });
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
    pause.disabled = graphicsLost || current.phase === 'impact' || !!challenge?.result || !terrainReady();
    if (startButton) startButton.disabled = pause.disabled;
    if (resumeButton) resumeButton.disabled = pause.disabled;

    const selected = `${clock.requested}×`;
    if (rate.textContent !== selected) rate.textContent = selected;
    const reason = !paused && clock.overloaded ? '当前设备未达到目标倍率，' : '';
    rate.title = `当前选择 ${selected}，${reason}点击切换至 ${nextRate()}×`;
    rate.setAttribute('aria-label', rate.title);
    rate.classList.toggle('flight-rate-limited', !!reason);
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
        ? current.onRoadDeck ? '公路桥面' : strip ? '跑道' : pavedAt(x, z) ? '滑行道 / 停机坪' : '跑道外 · 非铺装地面'
        : '';
      if (surfaceLabel.textContent !== groundLabel) surfaceLabel.textContent = groundLabel;
    }
    const stallPrompt = (readings?.angleOfAttack ?? 0) >= 0 ? '降低机头以恢复空速' : '抬高机头以减小负迎角';
    if (guide && activity && instruction && startButton) {
      const controlsTip = current.phase === 'ground' ? 'R 加油 · A / D 或 ← / → 转向 · 空格刹车'
        : 'W / S 或 ↑ / ↓ 调俯仰 · A / D 或 ← / → 转向 · V 切换视角';
      const detail = (store?.settings.hints && (challenge?.prompt(current) ?? (starting ? controlsTip : ''))) || '';
      const activeLabel = challenge && variant ? `${modes[variant].title} · ${challengeRef}` : modes.free.title;
      guide.hidden = (!starting && (!challenge || !detail)) || !!challenge?.result;
      guide.classList.toggle('is-starting', starting);
      if (activity.textContent !== activeLabel) activity.textContent = activeLabel;
      const message = starting && !ready ? '正在准备出生点地表…' : detail;
      if (instruction.textContent !== message) instruction.textContent = message;
      instruction.hidden = !message;
      startButton.hidden = !starting;
      if (destinationRow) destinationRow.hidden = !!challenge;
      navRow.hidden = !!game && !airport && !destination;
      const label = destination ? '' : '距跑道中心';
      if (navLabel.textContent !== label) navLabel.textContent = label;
    }
    const outside = map?.outside || (blocked && (map?.outsideTerrain(blocked) ?? false));
    const failures = map?.failures.length ?? 0;
    if (retry) retry.hidden = graphicsLost || !failures;
    const warning = graphicsLost ? '画面中断 · 等待恢复，或刷新页面'
      : current.phase === 'impact' ? ''
      : outside ? '已到达地图边界 · 可在菜单中重置'
      : !ready && failures ? '地表加载失败 · 重试后继续'
      : !ready ? '正在加载地表…'
      : !paused && readings?.stalled ? `失速 · ${stallPrompt}`
      : current.phase === 'ground' && current.onRoadDeck ? '公路桥面 · 留意前方净空和剩余距离' : '';
    if (alert.textContent !== warning) alert.textContent = warning;
    alert.hidden = !warning;
  }

  function tick(now: number): void {
    const elapsed = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;
    const before = clock.seconds;
    let landed = false;
    let outcome: ChallengeResult | undefined;
    if (map) {
      waterTime.value = now / 1000;
      map.update(atAircraft(), blocked && !map.outsideTerrain(blocked) ? blocked : undefined);
      if (blocked && terrainReady()) blocked = undefined;
    }
    if (!paused) {
      const controls = readControls();
      alpha = clock.advance(elapsed, inputStep => {
        let next: FlightState;
        let touchdown: Touchdown | undefined;
        try {
          next = stepFlight(current, controls, trainer, surface, fixedStep, contact => { touchdown = contact; }, inputStep);
        } catch (error) {
          if (!(error instanceof TerrainUnavailable)) throw error;
          blocked = error.point;
          setPaused(true);
          return 'waiting';
        }
        previous = current;
        current = next;
        landed ||= previous.phase === 'airborne' && current.phase === 'ground';
        outcome = challenge?.step(previous, current, touchdown)
          ?? (current.phase === 'impact' ? impactFeedback(current.impactCause) : undefined);
        return !outcome;
      });
      brakeHint.classList.toggle('is-braking', controls.brake && current.phase === 'ground');
    }

    if (landed) audio.touchdown();
    if (outcome) {
      stopDrag();
      setMenu(false);
      setPaused(true);
      const best = 'score' in outcome && game?.airport && variant
        ? store?.record(game.airport, variant, outcome.score) : false;
      showResult(outcome, best, !!challenge);
    }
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
    if (!fullMap.open) {
      scene.render(displayed, paused ? 0 : elapsed, clock.seconds - before, view, snapCamera, now);
      snapCamera = false;
    }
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
        render: scene.metrics(), map: map?.diagnostics(), view, audio: audio.metrics(),
        terrainReady: terrainReady(), challenge: challenge?.result, mode: challenge ? variant : game ? 'free' : 'lab',
      }),
    });
  }
  updateViewButton();
  updateReadout();
  requestAnimationFrame(tick);
}
