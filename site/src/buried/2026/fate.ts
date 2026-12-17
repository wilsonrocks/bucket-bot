import ramUrl from './suits/ram.png'
import crowUrl from './suits/crow.png'
import maskUrl from './suits/mask.png'
import tomeUrl from './suits/tome.png'
import { cardColour } from './palette'
import type { Card } from './cards'

/**
 * Every card in the deck is a card from the Fate Deck: a suit and a value,
 * or a Joker. The value is the big number on the card itself (3 wins
 * is the 3 of Rams, ranked #42 is the 42), so it can go past 13.
 */

export type FateSuit = 'RAMS' | 'CROWS' | 'MASKS' | 'TOMES'
/** Jokers have no suit of their own: the Red Joker carries all four, the Black Joker none. */
export type Joker = 'RED_JOKER' | 'BLACK_JOKER'
export type Suit = FateSuit | Joker

export const FATE_SUITS: FateSuit[] = ['RAMS', 'CROWS', 'MASKS', 'TOMES']

/** Each Fate suit wears a faction's colour (faction.hex_code): Guild, Ressers, Neverborn, Arcanists. */
export const SUITS: Record<Suit, { name: string; colour: string }> = {
  RAMS: { name: 'Rams', colour: cardColour('#cf1e24') },
  CROWS: { name: 'Crows', colour: cardColour('#469a44') },
  MASKS: { name: 'Masks', colour: cardColour('#8558a5') },
  TOMES: { name: 'Tomes', colour: cardColour('#0089c8') },
  RED_JOKER: { name: 'Red Joker', colour: '#9e1b1b' },
  BLACK_JOKER: { name: 'Black Joker', colour: '#15110e' },
}

export const SUIT_ICONS: Record<FateSuit, string> = { RAMS: ramUrl, CROWS: crowUrl, MASKS: maskUrl, TOMES: tomeUrl }

/** The suit icons shown in a card's corner. */
export const cornerSuits = (suit: Suit): FateSuit[] =>
  suit === 'RED_JOKER' ? FATE_SUITS : suit === 'BLACK_JOKER' ? [] : [suit]

export interface Fate {
  suit: Suit
  /** The card's headline number; absent for a Joker. */
  value?: number
}

const value = (n: number) => Math.max(0, Math.round(n))

/** The big number on a card: 3 wins is a 3, ranked #42 is a 42. */
function valueOf(card: Exclude<Card, { key: 'SUMMARY' }>): number {
  switch (card.key) {
    case 'INTRO': return card.gamesPlayed
    case 'MOST_PLAYED_FACTION': return card.events
    case 'FACTIONS': return card.factions.length
    case 'VENUES': return card.venues.length
    case 'BIGGEST_EVENT': return card.event.players
    case 'PODIUMS': return card.events.length
    case 'EVENTS_WON': return card.events.length
    case 'RANKING': return card.finalRank
    case 'MASTERS_INVITATION': return card.invited
    case 'TEAM': return card.rank ?? card.members
    case 'TEAM_REGIONS': return card.regions.length
    case 'PAINTING_CHALLENGE': return card.paintedSs
    case 'PAINTING': return card.awards.length
    case 'PAINTING_AWARD': return card.award.position
    case 'ORGANISED': return card.events.length
    case 'ACHIEVEMENTS': return card.achievements.length
  }
}

/**
 * Suits rotate through the deck, Rams, Crows, Masks, Tomes, by each card's
 * position, so every deck gets a mix. The summary is the Red Joker.
 */
export function fateOf(card: Card, index: number): Fate {
  if (card.key === 'SUMMARY') return { suit: 'RED_JOKER' }
  const suit = FATE_SUITS[index % FATE_SUITS.length]!
  return { suit, value: value(valueOf(card)) }
}
