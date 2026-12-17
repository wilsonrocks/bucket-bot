// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import { contrast, lighten } from '#/helpers/text-on'
import { CardFace, STOCK, STOCK_SHADE } from './card-face'
import type { Card } from './cards'
import fixture from './fixture.json'
import { FATE_SUITS } from './fate'
import { MIN_CONTRAST, SHEEN_HIGHLIGHT } from './palette'
import { parseCards } from './parse-cards'

afterEach(cleanup)

const cards = parseCards(fixture)

/** Every faction's colour (faction.hex_code), for the main-faction card. */
const FACTIONS = [
  ['ARCANISTS', '#0089c8'],
  ['BAYOU', '#996431'],
  ['EXPLORER', '#009797'],
  ['GUILD', '#cf1e24'],
  ['NEVERBORN', '#8558a5'],
  ['OUTCASTS', '#cdae1c'],
  ['RESSERS', '#469a44'],
  ['THUNDERS', '#ee6626'],
] as const

/** Corner indices are large text, which WCAG lets go down to 3:1. */
const LARGE_TEXT_CONTRAST = 3

const toHex = (rgb: string) => {
  const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(rgb)
  if (!m) return null
  return `#${m.slice(1).map((c) => Number(c).toString(16).padStart(2, '0')).join('')}`
}

function closest(el: HTMLElement | null, pick: (el: HTMLElement) => string): string | null {
  for (; el; el = el.parentElement) {
    const v = pick(el)
    if (v) return v
  }
  return null
}

/** Every piece of text on the card that reads too faintly, as "text: ratio". */
function faintText(card: Card, index: number, { corners = true } = {}): string[] {
  const { container } = render(<CardFace card={card} year={2026} index={index} />)
  const faint: string[] = []
  for (const el of container.querySelectorAll<HTMLElement>('*')) {
    const text = [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent!.trim())
      .join('')
    if (!text) continue
    const inCorner = el.closest('[role=img]') !== null
    if (inCorner && !corners) continue
    const fg = toHex(closest(el, (e) => e.style.color) ?? '')
    // A gradient (the factions card) has no single colour to measure against.
    const bg = closest(el, (e) => e.style.backgroundColor || e.style.background)
    const solid = bg && toHex(bg)
    if (!fg || !solid) continue
    // The sheen lightens the top left, and the stock shades to the bottom right.
    const backgrounds = [solid, lighten(solid, SHEEN_HIGHLIGHT)]
    if (solid === STOCK) backgrounds.push(STOCK_SHADE)
    const min = inCorner ? LARGE_TEXT_CONTRAST : MIN_CONTRAST
    const worst = Math.min(...backgrounds.map((b) => contrast(fg, b)!))
    if (worst < min) faint.push(`${text}: ${worst.toFixed(2)}`)
  }
  cleanup()
  return faint
}

describe('every card is readable', () => {
  // Every card in every suit, since a card's suit depends on where it falls in the deck.
  test.each(cards.map((c, i) => [`${i + 1} ${c.key}`, c] as const))('%s', (_, card) => {
    for (const i of FATE_SUITS.keys()) expect(faintText(card, i), FATE_SUITS[i]).toEqual([])
  })

  const mainFaction = cards.find((c) => c.key === 'MOST_PLAYED_FACTION')!
  test.each(FACTIONS)('main faction card for %s', (code, hexCode) => {
    const card = { ...mainFaction, faction: { code, name: code, hexCode } } as Card
    // Corners on the main-faction card take the faction's own colour, which
    // light factions can't match on cream stock; only the picture is checked here.
    expect(faintText(card, 0, { corners: false })).toEqual([])
  })
})
