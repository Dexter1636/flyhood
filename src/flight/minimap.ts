import type { FlightState } from './dynamics';
import { runwayAxis, type RunwayDirection } from '../airport';
import type { Destination } from '../game/config';
import type { MapStream } from '../map-stream';
import { runway } from './scenarios';

const size = 176;
const center = size / 2;

type CityNavigation = {
  map: MapStream;
  points: readonly Destination[];
  target: () => Destination | undefined;
};

export function createMinimap(canvas: HTMLCanvasElement, distanceLabel: HTMLOutputElement,
  activeRunway?: () => RunwayDirection | undefined, airportRunways: readonly RunwayDirection[] = [],
  navigation?: CityNavigation) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the flight minimap');
  const paint = context;
  paint.scale(canvas.width / size, canvas.height / size);
  const field = paint.createLinearGradient(0, 0, 0, size);
  field.addColorStop(0, '#365249');
  field.addColorStop(1, '#203a33');
  const pixelsPerMeter = size / (navigation && !activeRunway ? 5200 : 3200);
  const cell = 500 * pixelsPerMeter;
  let lastX = NaN;
  let lastZ = NaN;
  let lastHeading = NaN;
  let lastRunway: RunwayDirection | undefined;
  let lastTarget: Destination | undefined;
  let lastTileCount: number | undefined;

  function grid(originX: number, originZ: number): void {
    paint.strokeStyle = '#ccded223';
    paint.lineWidth = 1;
    paint.beginPath();
    for (let x = originX % cell; x < size; x += cell) {
      paint.moveTo(x, 0);
      paint.lineTo(x, size);
    }
    for (let y = originZ % cell; y < size; y += cell) {
      paint.moveTo(0, y);
      paint.lineTo(size, y);
    }
    paint.stroke();
  }

  function edgeMarker(deltaX: number, deltaY: number, color: string): void {
    const edgeFactor = (center - 12) / Math.max(Math.abs(deltaX), Math.abs(deltaY));
    if (edgeFactor >= 1) return;
    paint.save();
    paint.translate(center + deltaX * edgeFactor, center + deltaY * edgeFactor);
    paint.rotate(Math.atan2(deltaY, deltaX));
    paint.fillStyle = color;
    paint.beginPath();
    paint.moveTo(6, 0);
    paint.lineTo(-4, 5);
    paint.lineTo(-4, -5);
    paint.closePath();
    paint.fill();
    paint.restore();
  }

  function paintRunway(x: number, y: number, length: number, metresWide: number, heading: number, selected: boolean): void {
    const halfLength = length * pixelsPerMeter / 2;
    const width = Math.max(4, metresWide * pixelsPerMeter);
    if (Math.abs(x - center) < halfLength + center + width && Math.abs(y - center) < halfLength + center + width) {
      paint.save();
      paint.translate(x, y);
      paint.rotate(heading);
      paint.fillStyle = '#172321';
      paint.strokeStyle = selected ? '#f4cd7f' : '#b8ccc1';
      paint.lineWidth = 1;
      paint.fillRect(-width / 2, -halfLength, width, halfLength * 2);
      paint.strokeRect(-width / 2, -halfLength, width, halfLength * 2);
      paint.fillStyle = '#c7d5cb';
      for (let offset = -halfLength + 6; offset <= halfLength - 5; offset += 8) {
        paint.fillRect(-0.45, offset, 0.9, 4);
      }
      paint.restore();
    }
    if (selected && !navigation?.target()) edgeMarker(x - center, y - center, '#b8ccc1');
  }

  function paintWater(originX: number, originZ: number, x: number, z: number): void {
    navigation?.map.visitWater({ x, z }, Math.SQRT2 * center / pixelsPerMeter, (west, north, polygons) => {
      const left = originX + west * pixelsPerMeter;
      const top = originZ + north * pixelsPerMeter;
      paint.fillStyle = '#517f91';
      for (const rings of polygons) {
        paint.beginPath();
        for (const ring of rings) {
          const [firstX, firstZ] = ring[0]!;
          paint.moveTo(left + firstX * pixelsPerMeter, top + firstZ * pixelsPerMeter);
          for (const [x, z] of ring) paint.lineTo(left + x * pixelsPerMeter, top + z * pixelsPerMeter);
          paint.closePath();
        }
        paint.fill('evenodd');
      }
    });
  }

  return (state: FlightState) => {
    const [x, , z] = state.position;
    const selected = activeRunway?.();
    const target = navigation?.target();
    const tileCount = navigation?.map.loadedCount;
    if (x === lastX && z === lastZ && state.heading === lastHeading && selected === lastRunway
      && target === lastTarget && tileCount === lastTileCount) return;
    lastRunway = selected;
    lastTarget = target;
    lastTileCount = tileCount;
    lastX = x;
    lastZ = z;
    lastHeading = state.heading;

    const runwayX = center - x * pixelsPerMeter;
    const runwayZ = center - z * pixelsPerMeter;
    const axis = selected && runwayAxis(selected);
    const destination = target?.point ?? (axis ? [axis.x + axis.dx * axis.length / 2, axis.z + axis.dz * axis.length / 2] : [0, 0]);
    const dx = destination[0]! - x, dz = destination[1]! - z;
    const meters = Math.hypot(dx, dz);
    const distance = meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
    const bearing = (Math.round(Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
    const readout = target ? `${String(bearing).padStart(3, '0')}° · ${distance}` : distance;
    if (distanceLabel.value !== readout) distanceLabel.value = readout;

    paint.fillStyle = field;
    paint.fillRect(0, 0, size, size);
    paintWater(runwayX, runwayZ, x, z);
    grid(runwayX, runwayZ);
    if (!selected && !navigation) paintRunway(runwayX, runwayZ, runway.length, runway.width, 0, true);
    for (const direction of airportRunways) {
      const { x, z, dx, dz, length, heading } = runwayAxis(direction);
      paintRunway(runwayX + (x + dx * length / 2) * pixelsPerMeter,
        runwayZ + (z + dz * length / 2) * pixelsPerMeter, length, direction.runway.width, heading, selected?.runway === direction.runway);
    }
    const points = navigation?.points ?? [];
    const visibleLabels: { left: number; right: number; y: number }[] = [];
    for (const point of target ? [target, ...points.filter(point => point !== target)] : points) {
      const px = runwayX + point.point[0] * pixelsPerMeter, py = runwayZ + point.point[1] * pixelsPerMeter;
      if (px < 0 || px > size || py < 0 || py > size) continue;
      const active = point === target;
      paint.fillStyle = active ? '#ffde9c' : '#c1d5be';
      paint.fillRect(px - 2, py - 2, 4, 4);
      paint.font = active ? '600 10px system-ui' : '9px system-ui';
      const width = paint.measureText(point.name).width;
      const left = Math.max(3, Math.min(size - width - 3, px - width / 2));
      const right = left + width;
      const y = py < 17 ? py + 13 : py - 5;
      if (visibleLabels.some(label => Math.abs(label.y - y) < 12 && right + 3 > label.left && left < label.right + 3)) continue;
      visibleLabels.push({ left, right, y });
      paint.textAlign = 'left';
      paint.strokeStyle = '#233a31';
      paint.lineWidth = 2.7;
      paint.strokeText(point.name, left, y);
      paint.fillText(point.name, left, y);
    }
    if (target) edgeMarker(dx * pixelsPerMeter, dz * pixelsPerMeter, '#ffde9c');

    paint.save();
    paint.translate(center, center);
    paint.rotate(state.heading);
    paint.fillStyle = '#f4cd7f';
    paint.strokeStyle = '#132521';
    paint.lineWidth = 2.4;
    paint.lineJoin = 'round';
    paint.beginPath();
    paint.moveTo(0, -10);
    paint.lineTo(6, 7);
    paint.lineTo(0, 4);
    paint.lineTo(-6, 7);
    paint.closePath();
    paint.stroke();
    paint.fill();
    paint.restore();
  };
}
