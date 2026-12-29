import { runwayAxis, type RunwayDirection } from '../airport';
import type { Destination, MapPlace } from '../game/config';
import { validPolygon, type Rings } from '../map-shape';
import { creditsHref } from '../navigation';
import type { FlightState } from './dynamics';
import { paintAircraft, paintPlaces, paintWater } from './map-symbols';

type Bounds = readonly [west: number, north: number, east: number, south: number];

export function createFullMap(panel: HTMLElement, bounds: Bounds, runways: readonly RunwayDirection[],
  places: readonly MapPlace[], readWater: (() => Promise<Response>) | undefined, onClose: () => void) {
  const dialog = document.createElement('dialog');
  dialog.id = 'flight-full-map';
  dialog.className = 'flight-full-map';
  dialog.setAttribute('aria-labelledby', 'flight-full-map-title');
  dialog.innerHTML = `
    <div class="flight-full-map-bar">
      <div><h2 id="flight-full-map-title">${readWater ? '上海飞行地图' : '飞行试验场地图'}</h2>
        <output id="flight-map-location"></output>
      </div>
      <button type="button" id="flight-map-close" autofocus>关闭地图 <kbd>Esc</kbd></button>
    </div>
    <div class="flight-full-map-body">
      <canvas role="img" aria-label="北向上的飞行地图，包含飞机、跑道和地标"></canvas>
      <div class="flight-full-map-tools">
        <button type="button" id="flight-map-zoom-in" aria-label="放大地图">+</button>
        <button type="button" id="flight-map-zoom-out" aria-label="缩小地图">−</button>
        <button type="button" id="flight-map-center">定位飞机</button>
        <button type="button" id="flight-map-overview">全图</button>
      </div>
      <div class="flight-full-map-scale"><span>N ↑</span><output></output></div>
    </div>
    <div class="flight-full-map-bar flight-full-map-footer">
      <span><span class="flight-map-arrow" aria-hidden="true">▲</span> 本机 · 游戏已暂停</span>
      <span id="flight-map-water" role="status"></span>
      ${readWater ? `<a href="${creditsHref}" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors · 数据来源</a>` : ''}
    </div>`;
  panel.append(dialog);
  const canvas = dialog.querySelector('canvas')!;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the full flight map.');
  const paint = context;
  const status = dialog.querySelector<HTMLElement>('#flight-map-water')!;
  const location = dialog.querySelector<HTMLOutputElement>('#flight-map-location')!;
  const scaleMark = dialog.querySelector<HTMLOutputElement>('.flight-full-map-scale output')!;
  const zoomIn = dialog.querySelector<HTMLButtonElement>('#flight-map-zoom-in')!;
  const zoomOut = dialog.querySelector<HTMLButtonElement>('#flight-map-zoom-out')!;
  const [west, north, east, south] = bounds;
  const mapX = (west + east) / 2, mapZ = (north + south) / 2;
  let centerX = mapX, centerZ = mapZ, zoom = 1, scale = 1;
  let snapshot: FlightState | undefined;
  let selected: Destination | undefined;
  let water: readonly Rings[] | undefined;
  let loading = false;
  let drag: { id: number; x: number; y: number } | undefined;

  function draw(): void {
    if (!dialog.open || !snapshot) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    paint.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(Math.max(1, width - 36) / (east - west), Math.max(1, height - 36) / (south - north)) * zoom;
    const clampCenter = (center: number, low: number, high: number, span: number) =>
      Math.min(high, Math.max(low, span >= (high - low) * scale ? (low + high) / 2 : center));
    centerX = clampCenter(centerX, west, east, width);
    centerZ = clampCenter(centerZ, north, south, height);
    const left = width / 2 - centerX * scale, top = height / 2 - centerZ * scale;
    const x = (value: number) => left + value * scale, y = (value: number) => top + value * scale;
    paint.fillStyle = '#182b2b';
    paint.fillRect(0, 0, width, height);
    paint.fillStyle = '#324f46';
    paint.fillRect(x(west), y(north), (east - west) * scale, (south - north) * scale);
    if (water) paintWater(paint, water, left, top, scale);
    paint.strokeStyle = '#cbe1ce23';
    paint.lineWidth = 1;
    paint.beginPath();
    const interval = scale > 0.04 ? 1_000 : 5_000;
    for (let col = Math.ceil(west / interval) * interval; col < east; col += interval) {
      paint.moveTo(x(col), y(north));
      paint.lineTo(x(col), y(south));
    }
    for (let row = Math.ceil(north / interval) * interval; row < south; row += interval) {
      paint.moveTo(x(west), y(row));
      paint.lineTo(x(east), y(row));
    }
    paint.stroke();

    paint.strokeStyle = '#d1dfd6';
    for (const runway of runways) {
      const axis = runwayAxis(runway);
      paint.lineWidth = Math.max(2, runway.runway.width * scale);
      paint.beginPath();
      paint.moveTo(x(axis.x), y(axis.z));
      paint.lineTo(x(axis.x + axis.dx * axis.length), y(axis.z + axis.dz * axis.length));
      paint.stroke();
    }
    if (!readWater) {
      paint.beginPath();
      paint.moveTo(x(0), y(-900));
      paint.lineTo(x(0), y(900));
      paint.stroke();
    }

    const [planeX, , planeZ] = snapshot.position;
    const visiblePlaces = paintPlaces(paint, places, selected, left, top, scale, width, height, 13, x(planeX), y(planeZ));
    canvas.dataset.labels = String(visiblePlaces);
    paintAircraft(paint, x(planeX), y(planeZ), snapshot.heading);
    const length = scale > 0.09 ? 500 : scale > 0.035 ? 1_000 : 5_000;
    scaleMark.value = length === 500 ? '500 m' : length / 1000 + ' km';
    scaleMark.style.width = length * scale + 'px';
    zoomIn.disabled = zoom >= 12;
    zoomOut.disabled = zoom <= 1;
  }

  function changeZoom(factor: number, anchorX = canvas.clientWidth / 2, anchorY = canvas.clientHeight / 2): void {
    const next = Math.min(12, Math.max(1, zoom * factor));
    centerX += (anchorX - canvas.clientWidth / 2) * (1 - zoom / next) / scale;
    centerZ += (anchorY - canvas.clientHeight / 2) * (1 - zoom / next) / scale;
    zoom = next;
    draw();
  }

  zoomIn.addEventListener('click', () => changeZoom(1.6));
  zoomOut.addEventListener('click', () => changeZoom(1 / 1.6));
  dialog.querySelector('#flight-map-center')!.addEventListener('click', () => {
    if (!snapshot) return;
    [centerX, , centerZ] = snapshot.position;
    zoom = 5;
    draw();
  });
  dialog.querySelector('#flight-map-overview')!.addEventListener('click', () => {
    centerX = mapX;
    centerZ = mapZ;
    zoom = 1;
    draw();
  });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    changeZoom(event.deltaY < 0 ? 1.25 : 0.8, event.offsetX, event.offsetY);
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || zoom === 1) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    centerX -= (event.clientX - drag.x) / scale;
    centerZ -= (event.clientY - drag.y) / scale;
    drag.x = event.clientX;
    drag.y = event.clientY;
    draw();
  });
  canvas.addEventListener('lostpointercapture', () => { drag = undefined; });
  new ResizeObserver(draw).observe(canvas);

  dialog.querySelector('#flight-map-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    drag = undefined;
    onClose();
  });

  async function loadWater(read: () => Promise<Response>): Promise<void> {
    loading = true;
    status.textContent = '正在加载水系…';
    try {
      const response = await read();
      if (!response.ok) throw new Error('Map overview unavailable.');
      const data: { water?: unknown } | null = await response.json();
      if (!Array.isArray(data?.water) || !data.water.every(validPolygon)) throw new Error('Invalid map overview.');
      water = data.water;
      status.textContent = '';
      draw();
    } catch {
      status.textContent = '水系暂不可用 · 重新打开地图可重试';
    } finally {
      loading = false;
    }
  }

  return {
    get open() { return dialog.open; },
    show(state: FlightState, target: Destination | undefined) {
      snapshot = state;
      selected = target;
      centerX = mapX;
      centerZ = mapZ;
      zoom = 1;
      let nearest: Destination | undefined;
      let distance = Infinity;
      for (const place of places) {
        if (place.kind) continue;
        const gap = Math.hypot(place.point[0] - state.position[0], place.point[1] - state.position[2]);
        if (gap < distance) {
          distance = gap;
          nearest = place;
        }
      }
      const bearing = String(Math.round(state.heading * 180 / Math.PI) % 360).padStart(3, '0');
      location.value = nearest ? '航向 ' + bearing + '° · 距' + nearest.name + ' ' + (distance / 1000).toFixed(1) + ' km'
        : '航向 ' + bearing + '°';
      dialog.showModal();
      draw();
      if (readWater && !water && !loading) void loadWater(readWater);
    },
  };
}
