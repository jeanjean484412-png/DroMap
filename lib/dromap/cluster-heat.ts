// One transparent density surface shared by Leaflet and static exports.
export type HeatField = {
  points: [number, number][];
  radius: number;
  zoom: number;
  colors: [string, string, string];
};

const cache = new WeakMap<HeatField, ReturnType<typeof render>>();
export function heatImage(field: HeatField) {
  let image = cache.get(field);
  if (!image) {
    image = render(field);
    cache.set(field, image);
  }
  return image;
}

export function density(field: HeatField) {
  const scale = 256 * 2 ** field.zoom / 360;
  const rad = Math.PI / 180;
  const lat = (y: number) => Math.atan(Math.sinh(-y * rad / scale)) / rad;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  const points = field.points.map(([lng, latitude]) => {
    const x = lng * scale;
    const y = -Math.asinh(Math.tan(Math.max(-85.05112878, Math.min(85.05112878, latitude)) * rad)) * scale / rad;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    return { x, y };
  });
  const r = field.radius;
  left -= r; right += r; top -= r; bottom += r;
  // Bound both the raster memory and the work per sample, even for large radii.
  const step = Math.max(1, r / 32, (right - left) / 2048, (bottom - top) / 2048);
  const width = Math.ceil((right - left) / step), height = Math.ceil((bottom - top) / step);
  const values = new Float32Array(width * height);
  const radius = Math.max(1.5, r / step);
  let peak = 0;
  for (const point of points) {
    const x = (point.x - left) / step - .5, y = (point.y - top) / step - .5;
    for (let j = Math.max(0, Math.ceil(y - radius)); j <= Math.min(height - 1, y + radius); j++) {
      for (let i = Math.max(0, Math.ceil(x - radius)); i <= Math.min(width - 1, x + radius); i++) {
        const d = ((i - x) ** 2 + (j - y) ** 2) / (radius * radius);
        if (d >= 1) continue;
        const index = j * width + i;
        values[index] += (1 - d) ** 3;
        peak = Math.max(peak, values[index]);
      }
    }
  }
  return {
    values, peak, width, height, north: lat(top), south: lat(top + height * step),
    west: left / scale, east: (left + width * step) / scale
  };
}

function render(field: HeatField) {
  const { values, peak, width, height, north, south, west, east } = density(field);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(width, height);
  const colors = field.colors.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
  for (let i = 0; i < values.length; i++) {
    if (!values[i]) continue;
    const intensity = values[i] / peak;
    const stop = intensity < .5 ? 0 : 1;
    const t = 2 * intensity - stop;
    for (let c = 0; c < 3; c++) {
      pixels.data[4 * i + c] = colors[stop][c] * (1 - t) + colors[stop + 1][c] * t;
    }
    pixels.data[4 * i + 3] = 255 * Math.min(1, Math.sqrt(intensity) * 2);
  }
  ctx.putImageData(pixels, 0, 0);
  return { canvas, north, south, west, east };
}
