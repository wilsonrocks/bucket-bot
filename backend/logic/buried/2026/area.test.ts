import { describe, expect, test } from "vitest";
import { convexHull, hullAreaSqMiles } from "./area";

const DAVENTRY = { lat: 52.2565, lng: -1.1626 };
const CARDIFF = { lat: 51.4816, lng: -3.1791 };
const STOCKPORT = { lat: 53.4106, lng: -2.1575 };
const NORTHAMPTON = { lat: 52.2405, lng: -0.9027 };

describe("convexHull", () => {
  test("drops points inside the hull and duplicates", () => {
    const inside = { lat: 52.5, lng: -2 };
    const hull = convexHull([DAVENTRY, CARDIFF, STOCKPORT, inside, { ...CARDIFF }]);
    expect(hull).toHaveLength(3);
    expect(hull).not.toContainEqual(inside);
  });

  test("collapses collinear points to the two ends", () => {
    expect(convexHull([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 2, lng: 2 }])).toEqual([
      { lat: 0, lng: 0 },
      { lat: 2, lng: 2 },
    ]);
  });
});

describe("hullAreaSqMiles", () => {
  test("is 0 with fewer than three distinct points", () => {
    expect(hullAreaSqMiles([])).toBe(0);
    expect(hullAreaSqMiles([DAVENTRY])).toBe(0);
    expect(hullAreaSqMiles([DAVENTRY, CARDIFF])).toBe(0);
    expect(hullAreaSqMiles([DAVENTRY, DAVENTRY, CARDIFF])).toBe(0);
  });

  test("is 0 for venues in a straight line", () => {
    expect(hullAreaSqMiles([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 2, lng: 2 }])).toBe(0);
  });

  test("a one-degree square at the equator is about 4,775 sq mi", () => {
    // 69.09 mi per degree each way.
    const square = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 1 },
      { lat: 1, lng: 1 },
      { lat: 1, lng: 0 },
    ];
    expect(hullAreaSqMiles(square)).toBeGreaterThan(4_750);
    expect(hullAreaSqMiles(square)).toBeLessThan(4_800);
  });

  test("doesn't depend on point order", () => {
    const pts = [DAVENTRY, CARDIFF, STOCKPORT, NORTHAMPTON];
    expect(hullAreaSqMiles([...pts].reverse())).toBe(hullAreaSqMiles(pts));
  });
});
