import {
  Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGround } from './map';
import { MapStream } from './map-stream';
import { CityDownload } from './city-download';
import { createObservation, isRouteId, presets, type RouteId } from './observation';
import { createSky } from './sky';

const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const views = document.querySelector<HTMLElement>('#views')!;
const viewButtons = Array.from(views.querySelectorAll<HTMLButtonElement>('button[data-view]'));
const routeButtons = Array.from(views.querySelectorAll<HTMLButtonElement>('button[data-route]'));
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!;
const retryButton = document.querySelector<HTMLButtonElement>('#retry')!;
const landmarkView = document.querySelector<HTMLSelectElement>('#landmark-view')!;
const query = new URLSearchParams(location.search);

type Samples = { name: RouteId; start: number; last: number; times: number[]; calls: number; triangles: number; uncovered: number; peakTiles: number };
type Run = { path: ReturnType<typeof createObservation>; samples?: Samples; started?: number };

function summarize(samples: Samples, ended: number) {
  const times = samples.times.sort((a, b) => a - b);
  const percentile = (ratio: number) => times[Math.max(0, Math.ceil(times.length * ratio) - 1)] ?? 0;
  return {
    route: samples.name,
    startedMs: samples.start,
    endedMs: ended,
    frames: times.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    maxMs: times.at(-1),
    over50Ms: times.filter(time => time > 50).length,
    maxDrawCalls: samples.calls,
    maxTriangles: samples.triangles,
    uncoveredFrames: samples.uncovered,
    peakTiles: samples.peakTiles,
  };
}

export async function startObservation(): Promise<void> {
  const selectedMap = query.get('map');
  const city = selectedMap === 'city';
  const packageName = city ? 'shanghai-city-v2'
    : selectedMap === 'pipeline' ? 'shanghai-pipeline-v2' : 'shanghai-sample';
  const mapUrl = new URL(`${import.meta.env.BASE_URL}maps/${packageName}/`, location.href);
  const waterTime = city ? { value: 0 } : undefined;
  const map = await MapStream.open(mapUrl, {
    loadRadius: city ? 2600 : undefined, waterTime, read: city ? await new CityDownload(mapUrl).open() : undefined,
  });
  const scene = new Scene();
  const horizon = new Color(city ? 0xb7ced5 : 0xc0d3d6);
  scene.background = horizon;
  scene.fog = new Fog(horizon, city ? 1150 : 1500, city ? 3300 : 4900);
  const camera = new PerspectiveCamera(49, 1, 5, 9500);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(query.has('measure') ? 1 : Math.min(window.devicePixelRatio, 1.75));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minDistance = 210;
  controls.maxDistance = 3900;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.enablePan = false;

  const ambient = new HemisphereLight(0xe8f2ff, 0xa69376, city ? 1.83 : 2.05);
  const sun = new DirectionalLight(0xffe3c5, city ? 1.65 : 2.0);
  if (city) sun.position.set(550, 720, 260);
  else sun.position.set(-600, 920, -580);
  const sky = city ? createSky(horizon, sun.position.clone().normalize()) : undefined;
  const ground = createGround(map.backdropHeight);
  scene.add(ambient, sun, ground, map.group);
  if (sky) scene.add(sky);

  let active: Run | undefined;
  let fixedView = true;
  let lastRun: ReturnType<typeof summarize> | undefined;
  let firstFrame: number | undefined;
  let usableFrame: number | undefined;

  function showSelection(view?: number, route?: RouteId): void {
    viewButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === view)));
    routeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.route === route)));
    landmarkView.value = route ?? (view === undefined ? '' : String(view));
    if (landmarkView.selectedIndex < 0) landmarkView.selectedIndex = 0;
  }

  function setView(index: number): void {
    const preset = presets[index];
    if (!preset) return;
    active = undefined;
    fixedView = true;
    controls.enabled = true;
    const closeUp = 'closeUp' in preset && preset.closeUp;
    controls.minDistance = closeUp ? 8 : 210;
    controls.maxPolarAngle = Math.PI * (closeUp ? 0.62 : 0.47);
    camera.near = closeUp ? 0.65 : 5;
    camera.updateProjectionMatrix();
    camera.position.set(preset.eye[0], preset.eye[1], preset.eye[2]);
    controls.target.set(preset.focus[0], preset.focus[1], preset.focus[2]);
    controls.update();
    showSelection(index);
  }

  function startRoute(id: RouteId): void {
    lastRun = undefined;
    const path = createObservation(id);
    active = { path };
    fixedView = false;
    controls.enabled = false;
    controls.minDistance = 210;
    controls.maxPolarAngle = Math.PI * 0.47;
    camera.near = 5;
    camera.updateProjectionMatrix();
    path.move(camera.position, 0);
    path.aim(controls.target, camera.position, 0);
    controls.update();
    showSelection(undefined, id);
  }

  function resize(): void {
    camera.aspect = viewport.clientWidth / viewport.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
  }

  function tick(now: number): void {
    const run = active;
    if (run && (!city || run.started !== undefined || map.terrainAt(camera.position) !== undefined)) {
      if (run.started === undefined) {
        run.started = now;
        if (query.has('measure')) {
          run.samples = { name: run.path.id, start: now, last: now, times: [], calls: 0, triangles: 0, uncovered: 0, peakTiles: 0 };
        }
      }
      run.path.move(camera.position, now - run.started);
      run.path.aim(controls.target, camera.position, now - run.started);
      controls.update();
    }

    if (city) ground.position.set(camera.position.x, ground.position.y, camera.position.z);
    if (sky) sky.position.copy(camera.position);
    if (waterTime) waterTime.value = now / 1000;
    map.update(camera.position, fixedView ? controls.target : undefined);
    const failures = map.failures.length;
    const message = failures ? `${failures} 个地图分块加载失败。`
      : map.outside ? '已离开地图范围。'
      : !map.ready ? '正在加载场景…'
      : map.missing ? '正在加载周边地图…' : '';
    if (status.textContent !== message) status.textContent = message;
    retryButton.hidden = failures === 0;

    renderer.render(scene, camera);
    firstFrame ??= performance.now();
    if (map.ready) usableFrame ??= performance.now();

    if (run?.samples) {
      const samples = run.samples;
      const interval = now - samples.last;
      if (interval > 0) samples.times.push(interval);
      samples.last = now;
      if (!map.ready) samples.uncovered++;
      samples.peakTiles = Math.max(samples.peakTiles, map.loadedCount);
      samples.calls = Math.max(samples.calls, renderer.info.render.calls);
      samples.triangles = Math.max(samples.triangles, renderer.info.render.triangles);
    }
    if (run?.started !== undefined && now - run.started >= run.path.duration) {
      if (run.samples) lastRun = summarize(run.samples, now);
      active = undefined;
      controls.enabled = true;
    }
    requestAnimationFrame(tick);
  }

  viewport.append(renderer.domElement);
  const route = query.get('route');
  if (isRouteId(route) && (city || route === 'skyline' || route === 'river')) startRoute(route);
  else setView(0);
  resize();
  window.addEventListener('resize', resize);
  for (const button of viewButtons) {
    button.addEventListener('click', () => setView(Number(button.dataset.view)));
  }
  for (const button of routeButtons) {
    button.addEventListener('click', () => {
      const id = button.dataset.route;
      if (isRouteId(id)) startRoute(id);
    });
  }
  landmarkView.addEventListener('change', () => {
    const selection = landmarkView.value;
    if (isRouteId(selection)) startRoute(selection);
    else if (selection) setView(Number(selection));
    else setView(0);
  });
  resetButton.addEventListener('click', () => {
    map.reset();
    setView(0);
  });
  retryButton.addEventListener('click', () => map.retry());
  if (query.has('measure')) {
    Object.assign(window, {
      flyhoodMeasure: () => ({
        firstFrameMs: firstFrame,
        usableFrameMs: usableFrame,
        ready: map.ready,
        missing: map.missing,
        map: map.diagnostics(),
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        canvas: [renderer.domElement.width, renderer.domElement.height],
        run: lastRun,
      }),
      flyhoodTerrain: (from: { x: number; z: number }, to = from) => ({
        heights: [map.terrainAt(from), map.terrainAt(to)],
        covered: map.coversTerrain(from, to),
      }),
    });
  }
  if (city) {
    views.querySelectorAll<HTMLElement>('[data-city]').forEach(control => { control.hidden = false; });
    document.querySelector<HTMLElement>('#city-link')!.hidden = true;
  }
  views.hidden = false;
  requestAnimationFrame(tick);
}
