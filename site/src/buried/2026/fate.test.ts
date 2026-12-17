import { describe, expect, it } from 'vitest'
import fixture from './fixture.json'
import { cornerSuits, FATE_SUITS, fateOf } from './fate'
import { parseCards } from './parse-cards'

const cards = parseCards(fixture)
const card = (key: string) => cards.find((c) => c.key === key)!

describe('fateOf', () => {
  it('the value is the big number on the card', () => {
    cards.forEach((c, i) => {
      const fate = fateOf(c, i)
      if (fate.suit === 'RED_JOKER') expect(fate.value).toBeUndefined()
      else expect(fate.value).toBeGreaterThanOrEqual(0)
    })
    const intro = card('INTRO') as Extract<(typeof cards)[number], { key: 'INTRO' }>
    expect(fateOf(intro, 0).value).toBe(intro.gamesPlayed)
    expect(fateOf(card('PAINTING'), 0).value).toBe(2)
    expect(fateOf(card('PAINTING_CHALLENGE'), 0).value).toBe(324)
    expect(fateOf(card('MASTERS_INVITATION'), 0).value).toBe(16)
  })

  it('suits rotate Rams, Crows, Masks, Tomes through the deck, whatever the card', () => {
    const suits = cards.filter((c) => c.key !== 'SUMMARY').map((c, i) => fateOf(c, i).suit)
    expect(suits.slice(0, 6)).toEqual(['RAMS', 'CROWS', 'MASKS', 'TOMES', 'RAMS', 'CROWS'])
    expect(fateOf(card('INTRO'), 2).suit).toBe('MASKS')
  })

  it('a rank is its own number', () => {
    const ranking = card('RANKING') as Extract<(typeof cards)[number], { key: 'RANKING' }>
    expect(fateOf({ ...ranking, finalRank: 1 }, 0).value).toBe(1)
    expect(fateOf({ ...ranking, finalRank: 42 }, 0).value).toBe(42)
  })

  it('does not cap big numbers', () => {
    const big = card('BIGGEST_EVENT') as Extract<(typeof cards)[number], { key: 'BIGGEST_EVENT' }>
    expect(fateOf(big, 0).value).toBe(big.event.players)
  })

  it('the Red Joker carries every suit, the Black Joker none', () => {
    expect(cornerSuits('RED_JOKER')).toEqual(FATE_SUITS)
    expect(cornerSuits('BLACK_JOKER')).toEqual([])
    expect(cornerSuits('TOMES')).toEqual(['TOMES'])
  })

  it('the summary is the Red Joker', () => {
    expect(fateOf(card('SUMMARY'), 3)).toEqual({ suit: 'RED_JOKER' })
  })
})
