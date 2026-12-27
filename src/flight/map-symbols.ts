import type { MapPlace } from '../game/config';
import type { Rings } from '../map-shape';

export function paintWater(paint: CanvasRenderingContext2D, polygons: readonly Rings[],
  left: number, top: number, scale: number): void {
  paint.fillStyle = '#517f91';
  for (const rings of polygons) {
    paint.beginPath();
    for (const ring of rings) {
      const [firstX, firstZ] = ring[0]!;
      paint.moveTo(left + firstX * scale, top + firstZ * scale);
      for (const [x, z] of ring) paint.lineTo(left + x * scale, top + z * scale);
      paint.closePath();
    }
    paint.fill('evenodd');
  }
}

type LabelBox = { left: number; right: number; top: number; bottom: number };

export function paintPlaces(paint: CanvasRenderingContext2D, points: readonly MapPlace[], target: MapPlace | undefined,
  left: number, top: number, scale: number, width: number, height: number, font: number, planeX: number, planeY: number): number {
  const labels: LabelBox[] = [{ left: planeX - 10, right: planeX + 10, top: planeY - 12, bottom: planeY + 12 }];
  for (const place of target ? [target, ...points.filter(point => point !== target)] : points) {
    const x = left + place.point[0] * scale, y = top + place.point[1] * scale;
    if (x < 0 || x > width || y < 0 || y > height) continue;
    const active = place === target;
    paint.fillStyle = active ? '#ffde9c' : place.kind === 'water' ? '#b9deeb' :
      place.kind === 'district' ? '#b9cbb7' : '#dfebe2';
    if (!place.kind) paint.fillRect(x - 2, y - 2, 4, 4);
    paint.font = (active ? '600 ' : '') + font + 'px system-ui';
    const textWidth = paint.measureText(place.name).width;
    for (const baseline of [y - 6, y + font + 5]) {
      const lx = Math.max(4, Math.min(width - textWidth - 4, x - textWidth / 2));
      const box = { left: lx - 3, right: lx + textWidth + 3, top: baseline - font, bottom: baseline + 3 };
      if (box.top < 0 || box.bottom > height ||
        labels.some(label => box.left < label.right && box.right > label.left && box.top < label.bottom && box.bottom > label.top)) continue;
      labels.push(box);
      paint.textAlign = 'left';
      paint.strokeStyle = '#192f2b';
      paint.lineWidth = 3;
      paint.lineJoin = 'round';
      paint.strokeText(place.name, lx, baseline);
      paint.fillText(place.name, lx, baseline);
      break;
    }
  }
  return labels.length - 1;
}

export function paintAircraft(paint: CanvasRenderingContext2D, x: number, y: number, heading: number): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(heading);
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
}
