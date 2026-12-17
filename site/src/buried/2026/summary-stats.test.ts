import { describe, expect, it } from 'vitest'
import { summaryStats } from './card-face'
import type { SummaryCard } from './cards'

const base: SummaryCard = {
  key: 'SUMMARY',
  playerName: 'A',
  eventsPlayed: 3,
  gamesPlayed: 15,
  wins: 0,
  podiums: 0,
  paintingAwards: 0,
  eventsOrganised: 0,
  venues: 0,
}

const labels = (card: SummaryCard) => summaryStats(card).map(([label]) => label)

describe('summaryStats', () => {
  it('always shows events and games, and leaves out zeroes', () => {
    expect(summaryStats(base)).toEqual([
      ['events', '3'],
      ['games', '15'],
    ])
  })

  it('shows SS painted in the painting challenge, after painting awards', () => {
    expect(summaryStats({ ...base, paintingAwards: 2, paintedSs: 324 })).toEqual([
      ['events', '3'],
      ['games', '15'],
      ['painting awards', '2'],
      ['SS painted', '324'],
    ])
  })

  it('leaves out SS painted when nothing was painted', () => {
    expect(labels({ ...base, paintedSs: 0 })).not.toContain('SS painted')
  })

  it('keeps at most eight stats', () => {
    const full = { ...base, finalRank: 7, wins: 1, podiums: 2, paintingAwards: 2, paintedSs: 324, eventsOrganised: 1, venues: 2 }
    expect(labels(full)).toEqual([
      'events',
      'games',
      'ranking',
      'wins',
      'podiums',
      'painting awards',
      'SS painted',
      'events organised',
    ])
  })
})
