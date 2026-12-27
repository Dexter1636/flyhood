import type { FlightState } from './dynamics';
import { runwayAxis, type RunwayDirection } from '../airport';
import { runway } from './scenarios';

const size = 176;
const center = size / 2;
const pixelsPerMeter = size / 3200;
const cell = 500 * pixelsPerMeter;

export function createMinimap(canvas: HTMLCanvasElement, distanceLabel: HTMLOutputElement, activeRunway?: () => RunwayDirection,
  airportRunways: readonly RunwayDirection[] = []) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the flight minimap');
  const paint = context;
  paint.scale(canvas.width / size, canvas.height / size);
  const field = paint.createLinearGradient(0, 0, 0, size);
  field.addColorStop(0, '#2b4339');
  field.addColorStop(1, '#1e332e');
  let lastX = NaN;
  let lastZ = NaN;
  let lastHeading = NaN;
  let lastRunway: RunwayDirection | undefined;

  function grid(originX: number, originZ: number): void {
    paint.strokeStyle = '#bfd2b623';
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

  function paintRunway(x: number, y: number, length: number, metresWide: number, heading: number, selected: boolean): void {
    const halfLength = length * pixelsPerMeter / 2;
    const width = Math.max(4, metresWide * pixelsPerMeter);
    paint.save();
    paint.translate(x, y);
    paint.rotate(heading);
    paint.fillStyle = '#172321';
    paint.strokeStyle = selected ? '#f4cd7f' : '#b8ccc1';
    paint.lineWidth = 1;
    paint.fillRect(-width / 2, -halfLength, width, halfLength * 2);
    paint.strokeRect(-width / 2, -halfLength, width, halfLength * 2);
    paint.fillStyle = '#c7d5cb';
    for (let offset = -halfLength + 6; offset < halfLength - 5; offset += 8) {
      paint.fillRect(-0.45, offset, 0.9, 4);
    }

    paint.restore();
    if (!selected) return;
    const deltaX = x - center;
    const deltaY = y - center;
    const edgeFactor = (center - 12) / Math.max(Math.abs(deltaX), Math.abs(deltaY));
    if (edgeFactor >= 1) return;
    paint.save();
    paint.translate(center + deltaX * edgeFactor, center + deltaY * edgeFactor);
    paint.rotate(Math.atan2(deltaY, deltaX));
    paint.fillStyle = '#b8ccc1';
    paint.beginPath();
    paint.moveTo(5, 0);
    paint.lineTo(-3, -4);
    paint.lineTo(-3, 4);
    paint.fill();
    paint.restore();
  }

  return (state: FlightState) => {
    const [x, , z] = state.position;
    const selected = activeRunway?.();
    if (x === lastX && z === lastZ && state.heading === lastHeading && selected === lastRunway) return;
    lastRunway = selected;
    lastX = x;
    lastZ = z;
    lastHeading = state.heading;

    const runwayX = center - x * pixelsPerMeter;
    const runwayZ = center - z * pixelsPerMeter;
    const axis = selected && runwayAxis(selected);
    const meters = axis
      ? Math.hypot(x - axis.x - axis.dx * axis.length / 2, z - axis.z - axis.dz * axis.length / 2)
      : Math.hypot(x, z);
    const distance = meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
    if (distanceLabel.value !== distance) distanceLabel.value = distance;

    paint.fillStyle = field;
    paint.fillRect(0, 0, size, size);
    grid(runwayX, runwayZ);
    if (!selected) paintRunway(runwayX, runwayZ, runway.length, runway.width, 0, true);
    for (const direction of airportRunways) {
      const { x, z, dx, dz, length, heading } = runwayAxis(direction);
      paintRunway(runwayX + (x + dx * length / 2) * pixelsPerMeter,
        runwayZ + (z + dz * length / 2) * pixelsPerMeter, length, direction.runway.width, heading,
        selected?.runway === direction.runway);
    }

    // North stays at the top. The aircraft symbol rotates with the simulated heading.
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
