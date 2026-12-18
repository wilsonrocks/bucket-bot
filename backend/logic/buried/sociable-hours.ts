const UK_TIME_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const SOCIABLE_START_HOUR = 8;
export const SOCIABLE_END_HOUR = 22;

/** True every day from 08:00 (inclusive) to 22:00 (exclusive) UK time. */
export function isSociableUkHours(date: Date): boolean {
  const parts = Object.fromEntries(
    UK_TIME_PARTS.formatToParts(date).map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour);
  return hour >= SOCIABLE_START_HOUR && hour < SOCIABLE_END_HOUR;
}
