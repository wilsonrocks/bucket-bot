// Mirrors backend/logic/buried/sociable-hours.ts: the drip only sends
// 08:00–22:00 UK time.
const START_HOUR = 8
const END_HOUR = 22
const MINUTE = 60_000

const UK_HOUR = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  hourCycle: 'h23',
})

const UK_DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function isSociableUkHours(date: Date): boolean {
  const hour = Number(UK_HOUR.format(date))
  return hour >= START_HOUR && hour < END_HOUR
}

/** e.g. "Sat 19 Dec, 14:30" in UK time. */
export const formatUk = (date: Date) => UK_DATE_TIME.format(date)

/**
 * The first whole minute at or after `date` within sending hours: the
 * backend ticks on the minute and only sends 08:00–22:00.
 */
export function nextSendable(date: Date): Date {
  let t = Math.ceil(date.getTime() / MINUTE) * MINUTE
  while (!isSociableUkHours(new Date(t))) t += MINUTE
  return new Date(t)
}

/**
 * When the last of `pending` DMs should go out, if the first is due at
 * `firstAt` and one goes every `intervalMinutes`, pausing overnight.
 * Null when nobody's pending.
 */
export function estimateDripFinish(
  pending: number,
  intervalMinutes: number,
  firstAt: Date,
): Date | null {
  if (pending <= 0 || intervalMinutes < 1) return null
  let t = firstAt
  let last = firstAt
  for (let i = 0; i < pending; i++) {
    last = nextSendable(t)
    t = new Date(last.getTime() + intervalMinutes * MINUTE)
  }
  return last
}

/** "3 hours 20 minutes"-style rough span between two times. */
export function describeSpan(from: Date, to: Date): string {
  const minutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / MINUTE))
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const h = `${hours} hour${hours === 1 ? '' : 's'}`
  return rest === 0 ? h : `${h} ${rest} minute${rest === 1 ? '' : 's'}`
}

/** One-line status for a running drip, or null when none is running. */
export function dripStatus(drip: {
  dm_interval_minutes: number | null
  dm_next_at: string | null
  dm_pending_count: number
}): string | null {
  if (drip.dm_interval_minutes === null) return null
  const every = `One DM every ${drip.dm_interval_minutes} minute${drip.dm_interval_minutes === 1 ? '' : 's'}`
  if (!drip.dm_next_at) return `${every}.`
  const due = new Date(drip.dm_next_at)
  const next = nextSendable(due)
  const finish = estimateDripFinish(drip.dm_pending_count, drip.dm_interval_minutes, due)
  return [
    `${every}, 08:00–22:00 UK.`,
    `Next: ${formatUk(next)}.`,
    finish ? `Last one around ${formatUk(finish)}.` : 'Nobody left — it stops on the next tick.',
  ].join(' ')
}
