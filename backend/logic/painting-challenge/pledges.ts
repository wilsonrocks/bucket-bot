/** Pledge levels for the UK Malifaux painting challenge: SS to paint each month. */
export const PLEDGES = [
  { ss: 1, name: "Totem" },
  { ss: 6, name: "Minion" },
  { ss: 11, name: "Enforcer" },
  { ss: 16, name: "Henchman" },
  { ss: 21, name: "Master" },
] as const;

export type PledgeSs = (typeof PLEDGES)[number]["ss"];

export const PLEDGE_SS_VALUES = PLEDGES.map((p) => p.ss);

export function pledgeName(ss: number): string {
  return PLEDGES.find((p) => p.ss === ss)?.name ?? `${ss} SS`;
}
