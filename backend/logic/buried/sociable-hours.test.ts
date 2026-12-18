import { describe, expect, test } from "vitest";
import { isSociableUkHours } from "./sociable-hours";

describe("isSociableUkHours", () => {
  test.each([
    // December: GMT, UK = UTC.
    ["2026-12-19T07:59:59Z", false],
    ["2026-12-19T08:00:00Z", true],
    ["2026-12-19T21:59:59Z", true],
    ["2026-12-19T22:00:00Z", false],
    ["2026-12-19T00:00:00Z", false],
    // June: BST, UK = UTC+1.
    ["2026-06-20T06:59:59Z", false],
    ["2026-06-20T07:00:00Z", true],
    ["2026-06-20T20:59:59Z", true],
    ["2026-06-20T21:00:00Z", false],
    // Clock change days: 29 Mar 2026 (to BST), 25 Oct 2026 (to GMT).
    ["2026-03-29T07:00:00Z", true],
    ["2026-03-29T06:59:00Z", false],
    ["2026-10-25T08:00:00Z", true],
    ["2026-10-25T07:59:00Z", false],
  ])("%s → %s", (iso, expected) => {
    expect(isSociableUkHours(new Date(iso))).toBe(expected);
  });
});
