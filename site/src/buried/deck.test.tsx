// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import fixture from './2026/fixture.json'
import { CardFace, cardTitle, factionGradient, MEDALS } from './2026/card-face'
import type { Card } from './2026/cards'
import { FATE_SUITS, SUITS } from './2026/fate'
import { ALL_FACTION_COLOURS, cardColour } from './2026/palette'
import { parseCards } from './2026/parse-cards'
import { Deck, indexOfCard } from './deck'

afterEach(cleanup)

/** jsdom has no matchMedia; pretend to be a phone or a desktop. */
function screenIs(kind: 'mobile' | 'desktop', { reducedMotion = false } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') ? kind === 'desktop' : query.includes('reduce') ? reducedMotion : false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}
afterEach(() => vi.unstubAllGlobals())

/** jsdom has no AnimationEvent, so React listens for the webkit-prefixed name instead. */
const land = (el: Element) => fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }))

const cards = parseCards(fixture)

/** Starts on the first card of kind `initial`, if given; shows the face-up card's kind and 1-based place. */
function Harness({ initial }: { initial?: string }) {
  const [index, setIndex] = useState(initial ? cards.findIndex((c) => c.key === initial) : -1)
  return (
    <>
      <output data-testid="key">{cards[index]?.key ?? 'BACK'}</output>
      <output data-testid="place">{index + 1}</output>
      <Deck
        cards={cards}
        year={2026}
        playerName="Alice Example"
        cardBackImageKey={null}
        activeIndex={index}
        onChange={setIndex}
        renderFace={(c, i) => <CardFace card={c} year={2026} index={i} />}
        cardTitle={cardTitle}
      />
    </>
  )
}

const current = () => screen.getByTestId('key').textContent

describe('indexOfCard', () => {
  test('?card=N is the Nth card', () => {
    expect(indexOfCard(cards, 1)).toBe(0)
    expect(indexOfCard(cards, cards.length)).toBe(cards.length - 1)
  })

  test('missing, junk and out-of-range numbers are the card back', () => {
    for (const n of [undefined, 0, -1, 1.5, NaN, cards.length + 1]) expect(indexOfCard(cards, n)).toBe(-1)
  })
})

describe('Deck before the screen size is known (server render)', () => {
  test('renders both layouts and lets CSS pick, so a desktop never flashes the slideshow', () => {
    const host = document.createElement('div')
    host.innerHTML = renderToString(<Harness />)
    const table = host.querySelector('[aria-label="Flip the first card"].group')!.closest('.md\\:block')
    const slideshow = host.querySelector('[aria-label="Previous card"][disabled].w-1\\/2')!.closest('.md\\:hidden')
    expect(table?.classList.contains('hidden')).toBe(true)
    expect(slideshow).not.toBeNull()
  })
})

describe('Deck on mobile (slideshow)', () => {
  beforeEach(() => screenIs('mobile'))

  test('starts face down, and flipping deals the cards in order', () => {
    render(<Harness />)
    expect(screen.getByRole('group', { name: 'Card back' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Flip the first card' }))
    expect(current()).toBe('INTRO')
    expect(screen.getByRole('group', { name: new RegExp(`^1 of ${cards.length}: My year in games`) })).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Next card' })[0]!)
    expect(current()).toBe('MOST_PLAYED_FACTION')
  })

  test('arrow keys move both ways and stop at the ends', () => {
    render(<Harness />)
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(current()).toBe('BACK')
    for (let i = 0; i < 20; i++) fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(current()).toBe('SUMMARY')
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(current()).toBe('ACHIEVEMENTS')
  })

  test('a swipe moves one card and swallows the click it ends with', () => {
    render(<Harness initial="TEAM_REGIONS" />)
    const card = screen.getByRole('group', { name: /topped 2 regions/ }).parentElement!
    fireEvent.pointerDown(card, { clientX: 300 })
    fireEvent.pointerUp(card, { clientX: 100 })
    fireEvent.click(screen.getAllByRole('button', { name: 'Next card' })[0]!)
    expect(current()).toBe('PAINTING_CHALLENGE')
    fireEvent.click(screen.getAllByRole('button', { name: 'Next card' })[0]!)
    expect(current()).toBe('PAINTING')
    const place = Number(screen.getByTestId('place').textContent)
    fireEvent.click(screen.getAllByRole('button', { name: 'Next card' })[0]!)
    expect(current()).toBe('PAINTING_AWARD')
    expect(Number(screen.getByTestId('place').textContent)).toBe(place + 1)
  })

  test('the last card offers a restart', () => {
    render(<Harness initial="SUMMARY" />)
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(current()).toBe('BACK')
  })

  test('deep links open on that card', () => {
    render(<Harness initial="EVENTS_WON" />)
    expect(screen.getByText('event won.')).toBeTruthy()
  })
})

describe('Deck on desktop (draw and discard piles)', () => {
  beforeEach(() => screenIs('desktop'))

  test('flipping the draw pile deals its top card onto the discard pile', () => {
    const { container } = render(<Harness />)
    expect(screen.getByText('Flip a card to begin.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Flip the first card' }))
    expect(current()).toBe('INTRO')
    // Mid-flight: the card is in the air, not yet on the discard pile.
    const flying = container.querySelector('.buried-deal')!
    expect(flying).toBeTruthy()
    expect(screen.getByText('Flip a card to begin.')).toBeTruthy()

    land(flying)
    expect(container.querySelector('.buried-deal')).toBeNull()
    expect(screen.getByRole('group', { name: new RegExp(`^1 of ${cards.length}: My year in games`) })).toBeTruthy()
  })

  test("the writing's fades finishing don't count as the card landing", () => {
    const { container } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Flip the first card' }))
    const flying = container.querySelector('.buried-deal')!
    land(flying.querySelector('.buried-fade')!)
    expect(container.querySelector('.buried-deal')).toBeTruthy()
  })

  test('going back returns the top card to the draw pile', () => {
    const { container } = render(<Harness initial="RANKING" />)
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(current()).toBe('EVENTS_WON')
    const flying = container.querySelector('.buried-return')!
    expect(flying).toBeTruthy()
    land(flying)
    expect(screen.getByRole('group', { name: /won/ })).toBeTruthy()
  })

  test('the last card empties the draw pile, which then starts again', () => {
    render(<Harness initial="SUMMARY" />)
    const [pile] = screen.getAllByRole('button', { name: 'Start again' })
    fireEvent.click(pile!)
    expect(current()).toBe('BACK')
    expect(screen.getByText('Flip a card to begin.')).toBeTruthy()
  })

  test('clicking the discard pile puts its top card back', () => {
    const { container } = render(<Harness initial="RANKING" />)
    fireEvent.click(screen.getByRole('button', { name: 'Put the card back' }))
    expect(current()).toBe('EVENTS_WON')
    expect(container.querySelector('.buried-return')).toBeTruthy()
  })

  test('like a book, the left goes back and the right moves on', () => {
    render(<Harness initial="RANKING" />)
    const back = screen.getByRole('button', { name: 'Put the card back' })
    const next = screen.getByRole('button', { name: 'Flip the next card' })
    expect(back.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test("the draw pile's bottom card stays put as the pile shrinks", () => {
    const px = (el: Element) => {
      const m = /translate\((-?\d+)px, (-?\d+)px\)/.exec((el as HTMLElement).style.transform)
      return m ? [Number(m[1]), Number(m[2])] : [0, 0]
    }
    // The pile's offset, plus its bottom layer's (if it has any layers under the top card).
    const bottomOfDrawPile = () => {
      const pile = screen.getByRole('button', { name: /Flip the/ }).parentElement!
      const bottom = pile.firstElementChild!
      const [x, y] = px(pile)
      const [lx, ly] = bottom.tagName === 'BUTTON' ? [0, 0] : px(bottom)
      return [x + lx, y + ly]
    }

    render(<Harness />)
    const full = bottomOfDrawPile()
    cleanup()
    render(<Harness initial={cards[cards.length - 3]!.key} />)
    expect(bottomOfDrawPile()).toEqual(full)
    cleanup()
    render(<Harness initial={cards[cards.length - 2]!.key} />)
    expect(bottomOfDrawPile()).toEqual(full)
  })

  test('reduced motion skips the flight', () => {
    screenIs('desktop', { reducedMotion: true })
    const { container } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Flip the first card' }))
    expect(container.querySelector('.buried-deal')).toBeNull()
    expect(screen.getByRole('group', { name: new RegExp(`^1 of ${cards.length}`) })).toBeTruthy()
  })
})

describe('CardFace', () => {
  test.each(cards.map((c, i) => [`${i + 1} ${c.key}`, c, i] as const))('%s renders', (_, card, i) => {
    const { container } = render(<CardFace card={card as Card} year={2026} index={i} />)
    expect(container.textContent!.length).toBeGreaterThan(5)
  })

  test('faction cards use the faction colour, darkened', () => {
    const card = cards.find((c) => c.key === 'MOST_PLAYED_FACTION') as Card
    const { container } = render(<CardFace card={card} year={2026} index={0} />)
    const panels = [...container.querySelectorAll<HTMLElement>('[style]')].map((el) => el.style.backgroundColor)
    expect(panels).toContain(toRgb(cardColour('#0089c8')))
  })

  test.each(FATE_SUITS.map((suit, i) => [i, suit] as const))('the card at position %i wears its suit colour, %s', (i, suit) => {
    const card = cards.find((c) => c.key === 'RANKING') as Card
    const { container, getAllByRole } = render(<CardFace card={card} year={2026} index={i} />)
    const panels = [...container.querySelectorAll<HTMLElement>('[style]')].map((el) => el.style.backgroundColor)
    expect(panels).toContain(toRgb(SUITS[suit].colour))
    expect(getAllByRole('img', { name: `${(card as { finalRank: number }).finalRank} of ${SUITS[suit].name}` })).toHaveLength(2)
  })

  test("team cards ignore the team's brand colour", () => {
    for (const key of ['TEAM', 'TEAM_REGIONS']) {
      const card = cards.find((c) => c.key === key) as Card
      const { container } = render(<CardFace card={card} year={2026} index={2} />)
      const panels = [...container.querySelectorAll<HTMLElement>('[style]')].map((el) => el.style.backgroundColor)
      expect(panels).toContain(toRgb(SUITS.MASKS.colour))
      expect(panels).not.toContain(toRgb('#2c1091'))
      cleanup()
    }
  })

  test('the summary, a Joker, runs through every faction', () => {
    const card = cards.find((c) => c.key === 'SUMMARY') as Card
    const { container } = render(<CardFace card={card} year={2026} index={0} />)
    const panels = [...container.querySelectorAll<HTMLElement>('[style]')].map((el) => el.style.background)
    const gradient = panels.find((b) => b.includes('linear-gradient(160deg'))
    expect(gradient).toBeDefined()
    for (const colour of ALL_FACTION_COLOURS) expect(gradient).toContain(toRgb(colour))
  })

  test('every card is a Fate Deck card, with matching indices in two corners', () => {
    const { getAllByRole } = render(<CardFace card={cards.find((c) => c.key === 'EVENTS_WON') as Card} year={2026} index={0} />)
    expect(getAllByRole('img', { name: '1 of Rams' })).toHaveLength(2)
  })

  test('the number fades in first, then after a pause the words one at a time', () => {
    const { container } = render(<CardFace card={cards.find((c) => c.key === 'EVENTS_WON') as Card} year={2026} index={0} />)
    const pieces = [...container.querySelectorAll<HTMLElement>('.buried-fade')]
    const delayOf = (el: HTMLElement) => parseFloat(el.style.animationDelay)
    const number = pieces.find((el) => el.textContent === '1')!
    const words = pieces.filter((el) => el !== number).map(delayOf)
    expect(words).toEqual([...words].sort((x, y) => x - y))
    expect(Math.min(...words) - delayOf(number)).toBeGreaterThan(words[1]! - words[0]!)
  })

  test('the factions card blends every faction played, equally, under a tint', () => {
    expect(factionGradient(['#0089c8', '#c8102e', '#3a7d44'])).toBe(
      'linear-gradient(rgb(0 0 0 / 0.5), rgb(0 0 0 / 0.5)), linear-gradient(160deg, #0089c8, #c8102e, #3a7d44)',
    )
    // A gradient needs two stops, so one faction is repeated.
    expect(factionGradient(['#0089c8'])).toContain('linear-gradient(160deg, #0089c8, #0089c8)')
  })

  test('podium places are gold, silver and bronze', () => {
    const podiums: Card = {
      key: 'PODIUMS',
      events: [1, 2, 3].map((place) => ({ id: place, name: `E${place}`, date: '2026-01-01', players: 10, place })),
    }
    render(<CardFace card={podiums} year={2026} index={0} />)
    for (const [place, label] of [[1, '1st'], [2, '2nd'], [3, '3rd']] as const) {
      // A medal badge, with ink on it, so it reads on any card colour.
      expect(screen.getByText(label).style.background).toBe(toRgb(MEDALS[place]!))
    }
  })

  test.each([
    [3, 'recruit at least 2 more'],
    [5, null],
  ])('a team card with %i members suggests recruiting: %s', (members, expected) => {
    const team: Card = { key: 'TEAM', team: { id: 1, name: 'T' }, isCaptain: false, members }
    const { container } = render(<CardFace card={team} year={2026} index={0} />)
    if (expected) expect(container.textContent).toContain(expected)
    else expect(container.textContent).not.toContain('recruit')
  })

  test('the summary is the Red Joker', () => {
    const { getAllByRole } = render(<CardFace card={cards.find((c) => c.key === 'SUMMARY') as Card} year={2026} index={0} />)
    const corners = getAllByRole('img', { name: 'Red Joker' })
    expect(corners).toHaveLength(2)
    expect(corners[0]!.textContent).toBe('J')
    const suits = [...corners[0]!.querySelectorAll<HTMLElement>('[data-suit]')].map((el) => el.dataset.suit)
    expect(suits).toEqual(['RAMS', 'CROWS', 'MASKS', 'TOMES'])
  })
})

/** jsdom reports colours as rgb(). */
function toRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
