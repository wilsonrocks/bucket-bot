import { describe, expect, it } from 'vitest'
import {
  describeSpan,
  dripStatus,
  estimateDripFinish,
  isSociableUkHours,
  nextSendable,
} from './buried-drip'

// December is GMT, so UK = UTC.
const at = (time: string, day = 19) => new Date(`2026-12-${day}T${time}:00Z`)

describe('isSociableUkHours', () => {
  it.each([
    ['2026-12-19T07:59:00Z', false],
    ['2026-12-19T08:00:00Z', true],
    ['2026-12-19T21:59:00Z', true],
    ['2026-12-19T22:00:00Z', false],
    ['2026-06-20T07:00:00Z', true], // 08:00 BST
    ['2026-06-20T21:00:00Z', false], // 22:00 BST
  ])('%s → %s', (iso, expected) => {
    expect(isSociableUkHours(new Date(iso))).toBe(expected)
  })
})

describe('nextSendable', () => {
  it('rounds up to the whole minute', () => {
    expect(nextSendable(new Date('2026-12-19T12:00:20Z'))).toEqual(at('12:01'))
    expect(nextSendable(at('12:00'))).toEqual(at('12:00'))
  })

  it('waits for 08:00 overnight', () => {
    expect(nextSendable(at('22:00'))).toEqual(at('08:00', 20))
    expect(nextSendable(at('03:10'))).toEqual(at('08:00'))
  })

  it('waits for 08:00 BST in summer', () => {
    expect(nextSendable(new Date('2026-06-20T05:00:00Z'))).toEqual(
      new Date('2026-06-20T07:00:00Z'),
    )
  })
})

describe('estimateDripFinish', () => {
  it('is null with nobody pending', () => {
    expect(estimateDripFinish(0, 10, at('12:00'))).toBeNull()
  })

  it('first DM goes at the start; then one per interval', () => {
    expect(estimateDripFinish(1, 10, at('12:00'))).toEqual(at('12:00'))
    expect(estimateDripFinish(5, 30, at('08:00'))).toEqual(at('10:00'))
  })

  it('pauses overnight', () => {
    // 21:00, 21:30, then 08:00, 08:30 next day.
    expect(estimateDripFinish(4, 30, at('21:00'))).toEqual(at('08:30', 20))
  })

  it('starting at night begins at 08:00', () => {
    expect(estimateDripFinish(2, 15, at('23:30'))).toEqual(at('08:15', 20))
  })

  it('matches the backend whole-day simulation', () => {
    // backend/logic/tests/buried.test.ts: 5 players, 30 min, from 07:00.
    expect(estimateDripFinish(5, 30, at('07:00'))).toEqual(at('10:00'))
  })
})

describe('describeSpan', () => {
  it.each([
    [0, '0 minutes'],
    [1, '1 minute'],
    [59, '59 minutes'],
    [60, '1 hour'],
    [200, '3 hours 20 minutes'],
    [121, '2 hours 1 minute'],
  ])('%i minutes → %s', (minutes, expected) => {
    expect(describeSpan(at('12:00'), new Date(at('12:00').getTime() + minutes * 60_000))).toBe(
      expected,
    )
  })
})

describe('dripStatus', () => {
  it('is null when no drip is running', () => {
    expect(
      dripStatus({ dm_interval_minutes: null, dm_next_at: null, dm_pending_count: 4 }),
    ).toBeNull()
  })

  it('shows the interval, next send and last send in UK time', () => {
    expect(
      dripStatus({
        dm_interval_minutes: 30,
        dm_next_at: at('21:30').toISOString(),
        dm_pending_count: 3,
      }),
    ).toBe(
      'One DM every 30 minutes, 08:00–22:00 UK. Next: Sat 19 Dec, 21:30. Last one around Sun 20 Dec, 08:30.',
    )
  })

  it('shows the overnight wait as the next send', () => {
    expect(
      dripStatus({
        dm_interval_minutes: 1,
        dm_next_at: at('23:00').toISOString(),
        dm_pending_count: 1,
      }),
    ).toBe(
      'One DM every 1 minute, 08:00–22:00 UK. Next: Sun 20 Dec, 08:00. Last one around Sun 20 Dec, 08:00.',
    )
  })

  it('says it is about to stop when nobody is left', () => {
    expect(
      dripStatus({
        dm_interval_minutes: 10,
        dm_next_at: at('12:00').toISOString(),
        dm_pending_count: 0,
      }),
    ).toContain('Nobody left')
  })
})
