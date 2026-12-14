export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const SQ_METRES_PER_SQ_MILE = 2_589_988.110336;
const rad = (deg: number) => (deg * Math.PI) / 180;

const cross = (o: LatLng, a: LatLng, b: LatLng) =>
  (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);

/**
 * Convex hull by Andrew's monotone chain, treating lng/lat as a flat plane —
 * close enough at the scale of one country. Counter-clockwise, no repeated
 * closing point, collinear points dropped.
 */
export function convexHull(points: LatLng[]): LatLng[] {
  const unique = [...new Map(points.map((p) => [`${p.lng},${p.lat}`, p])).values()];
  const sorted = unique.sort((a, b) => a.lng - b.lng || a.lat - b.lat);
  if (sorted.length < 3) return sorted;

  const half = (pts: LatLng[]) => {
    const out: LatLng[] = [];
    for (const p of pts) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Area of a polygon on the sphere, in square metres (the same formula Turf uses). */
function sphericalArea(ring: LatLng[]): number {
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i]!;
    const p2 = ring[(i + 1) % ring.length]!;
    total += rad(p2.lng - p1.lng) * (2 + Math.sin(rad(p1.lat)) + Math.sin(rad(p2.lat)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

/**
 * Square miles inside the convex hull of the points, rounded to the nearest
 * whole mile. 0 when there's no area to speak of: fewer than three distinct
 * points, or all of them in a line.
 */
export function hullAreaSqMiles(points: LatLng[]): number {
  const hull = convexHull(points);
  if (hull.length < 3) return 0;
  return Math.round(sphericalArea(hull) / SQ_METRES_PER_SQ_MILE);
}
