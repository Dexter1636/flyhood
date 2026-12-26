import type { FlightState } from './dynamics';
import { runway } from './scenarios';

const size = 176;
const center = size / 2;
const pixelsPerMeter = size / 3200;
const cell = 500 * pixelsPerMeter;

export function createMinimap(canvas: HTMLCanvasElement, distanceLabel: HTMLOutputElement) {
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

  function paintRunway(x: number, y: number): void {
    const halfLength = runway.length * pixelsPerMeter / 2;
    const width = Math.max(6, runway.width * pixelsPerMeter);
    paint.fillStyle = '#172321';
    paint.strokeStyle = '#b8ccc1';
    paint.lineWidth = 1;
    paint.fillRect(x - width / 2, y - halfLength, width, halfLength * 2);
    paint.strokeRect(x - width / 2, y - halfLength, width, halfLength * 2);
    paint.fillStyle = '#c7d5cb';
    for (let offset = -halfLength + 6; offset < halfLength - 5; offset += 8) {
      paint.fillRect(x - 0.45, y + offset, 0.9, 4);
    }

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
    if (x === lastX && z === lastZ && state.heading === lastHeading) return;
    lastX = x;
    lastZ = z;
    lastHeading = state.heading;

    const runwayX = center - x * pixelsPerMeter;
    const runwayZ = center - z * pixelsPerMeter;
    const meters = Math.hypot(x, z);
    const distance = meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
    if (distanceLabel.value !== distance) distanceLabel.value = distance;

    paint.fillStyle = field;
    paint.fillRect(0, 0, size, size);
    grid(runwayX, runwayZ);
    paintRunway(runwayX, runwayZ);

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
