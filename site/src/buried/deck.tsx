import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { useMediaQuery, useMediaQueryOrUnknown } from '#/helpers/use-media-query'

/**
 * A Buried deck. Year-agnostic — each year supplies its own faces.
 *
 * On desktop it's a table: a discard pile on the left and a face-down draw
 * pile on the right, so — like turning a book's pages — the right moves on and the left goes back. Each flip lifts the top card off the draw pile, turns it
 * over in the air and lands it face up on the discard; going back returns it.
 * On mobile there's no room for two piles, so it's a swipeable slideshow.
 *
 * The face-up card is mirrored in the URL (?card=N, its 1-based place in the deck) so any card can be
 * deep-linked.
 */

const ASSETS_URL = import.meta.env.VITE_ASSETS_URL
const SWIPE_PX = 40
/** Card backs drawn under the top of a pile, to give it some depth. */
const MAX_PILE_LAYERS = 4
/** How far each card under a pile's top sits down and to the right, in px. */
const PILE_STEP = { x: 3, y: 4 }

/**
 * Where a pile's top card sits, given how many cards are under it. The bottom card stays put
 * however big the pile is, so a shrinking pile settles down onto it rather than rising off it.
 */
function pileTop(beneath: number) {
  const missing = MAX_PILE_LAYERS - Math.max(0, Math.min(beneath, MAX_PILE_LAYERS))
  return { x: missing * PILE_STEP.x, y: missing * PILE_STEP.y }
}
const translate = ({ x, y }: { x: number; y: number }) => `translate(${x}px, ${y}px)`

export interface DeckCard {
  /** The card's kind, which may repeat within a deck. */
  key: string
}

export interface DeckProps<C extends DeckCard> {
  cards: C[]
  year: number
  playerName: string
  cardBackImageKey: string | null
  /** Index of the face-up card in `cards`; -1 (or anything out of range) is the card back. */
  activeIndex: number
  onChange: (index: number) => void
  /** Draws `card`, the one at `index` in the deck. */
  renderFace: (card: C, index: number) => ReactNode
  cardTitle: (card: C) => string
}

/** ?card=N (1-based) → index into `cards`; missing, junk or out of range (a deck that's since shrunk) is the card back, -1. */
export function indexOfCard(cards: DeckCard[], card: number | undefined): number {
  return card !== undefined && Number.isInteger(card) && card >= 1 && card <= cards.length ? card - 1 : -1
}

/** The flip in progress: `id` restarts the animation when flips come quickly. */
interface Move {
  id: number
  from: number
  to: number
}

export function Deck<C extends DeckCard>(props: DeckProps<C>) {
  const { cards, activeIndex, onChange } = props
  const index = activeIndex >= 0 && activeIndex < cards.length ? activeIndex : -1

  // Unknown on the server and the first client render: both layouts are rendered then, and CSS picks
  // one (md = 768px), so a desktop doesn't flash the mobile card back before it hydrates.
  const isDesktop = useMediaQueryOrUnknown('(min-width: 768px)')
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [move, setMove] = useState<Move | null>(null)
  const moveId = useRef(0)

  const go = useCallback(
    (to: number) => {
      const clamped = Math.max(-1, Math.min(cards.length - 1, to))
      if (clamped === index) return
      // Only a single step flies; a jump from the progress bar just lands, like starting again.
      setMove(reducedMotion || Math.abs(clamped - index) !== 1 ? null : { id: ++moveId.current, from: index, to: clamped })
      onChange(clamped)
    },
    [cards, index, onChange, reducedMotion],
  )
  const settle = useCallback(() => setMove(null), [])
  // Straight back to the card back: no flight, since the whole discard pile moves at once.
  const restart = useCallback(() => {
    setMove(null)
    onChange(-1)
  }, [onChange])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        go(index + 1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        go(index - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, index])

  return (
    <div
      className="mx-auto flex w-full max-w-[min(100%,calc((100dvh-12rem)*0.8))] flex-col items-center gap-3 md:max-w-[min(100%,calc((100dvh-13rem)*1.6+2rem))]"
    >
      {/* Story-style progress: each segment jumps to its card. */}
      <div className="-my-1.5 flex w-full gap-1">
        {cards.map((card, i) => (
          <button
            key={i}
            type="button"
            onClick={() => go(i)}
            className="group flex-1 cursor-pointer py-1.5"
            aria-label={`Go to card ${cardLabel(cards, i, props.cardTitle)}`}
            aria-current={i === index ? 'step' : undefined}
            title={props.cardTitle(card)}
          >
            <span
              className={`block h-1 rounded-full transition-colors md:h-1.5 ${i <= index ? 'bg-foreground group-hover:bg-foreground/80' : 'bg-muted group-hover:bg-foreground/30'}`}
            />
          </button>
        ))}
      </div>

      {/* Each layout keeps its place in the tree once the query resolves, so it isn't remounted. */}
      {isDesktop !== false && (
        <div className={isDesktop === undefined ? 'hidden w-full md:block' : 'w-full'}>
          <Table {...props} index={index} move={move} go={go} settle={settle} restart={restart} />
        </div>
      )}
      {isDesktop !== true && (
        <div className={isDesktop === undefined ? 'w-full md:hidden' : 'w-full'}>
          <Slideshow {...props} index={index} move={move} go={go} settle={settle} restart={restart} />
        </div>
      )}

      <div className="flex w-full items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === -1}
          className="rounded-full border border-border p-2 hover:bg-muted disabled:opacity-30"
          aria-label="Previous card"
        >
          <ChevronLeft size={18} aria-hidden />
        </button>

        {index === cards.length - 1 ? (
          <button
            type="button"
            onClick={restart}
            className="rounded-full border border-border p-2 hover:bg-muted"
            aria-label="Start again"
          >
            <RotateCcw size={18} aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go(index + 1)}
            className="rounded-full border border-border p-2 hover:bg-muted"
            aria-label="Next card"
          >
            <ChevronRight size={18} aria-hidden />
          </button>
        )}
      </div>
    </div>
  )
}

interface LayoutProps<C extends DeckCard> extends DeckProps<C> {
  index: number
  move: Move | null
  go: (to: number) => void
  settle: () => void
  restart: () => void
}

const cardLabel = <C extends DeckCard>(cards: C[], i: number, cardTitle: (c: C) => string) =>
  `${i + 1} of ${cards.length}: ${cardTitle(cards[i]!)}`

/** A card-shaped box whose contents can size themselves in cqw. */
// A dark shadow vanishes on a dark page, so in dark mode cards get a soft light glow and a faint edge instead.
const DARK_GLOW = 'dark:shadow-[0_0_28px_rgba(255,255,255,0.12)] dark:ring-1 dark:ring-white/15'

function CardShape({ children, className = '', ...rest }: { children?: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`@container absolute inset-0 overflow-hidden rounded-2xl ${className} ${DARK_GLOW}`} {...rest}>
      {children}
    </div>
  )
}

// ── Desktop: draw pile → discard pile ──────────────────────────────────────

function Table<C extends DeckCard>({ cards, index, move, go, settle, restart, renderFace, cardTitle, year, playerName, cardBackImageKey }: LayoutProps<C>) {
  const dealing = move && move.to > move.from ? move : null
  const returning = move && move.to < move.from ? move : null

  // The flying card isn't on either pile until it lands.
  const drawCount = cards.length - 1 - index - (returning ? 1 : 0)
  const discardTop = dealing ? dealing.from : index
  const flyingIndex = dealing ? dealing.to : returning ? returning.from : undefined
  const flying = flyingIndex !== undefined ? cards[flyingIndex] : undefined
  // The flight runs between where the card sits on top of each pile.
  const flightFrom = pileTop(cards.length - 1 - (flyingIndex ?? 0))
  const flightTo = pileTop(flyingIndex ?? 0)

  const back = <CardBack year={year} playerName={playerName} imageKey={cardBackImageKey} />

  return (
    <div className="relative grid w-full grid-cols-2 gap-8 select-none [perspective:2000px]">
      {/* Discard pile */}
      <div className="relative aspect-[4/5]">
        {discardTop >= 0 ? (
          <div className="absolute inset-0" style={{ transform: translate(pileTop(discardTop)) }}>
            <PileLayers count={discardTop} back={<div className="h-full w-full border border-black/10 bg-[#f4ecd8]" />} />
            <CardShape
              key={discardTop}
              className="shadow-xl"
              role="group"
              aria-roledescription="card"
              aria-label={cardLabel(cards, discardTop, cardTitle)}
            >
              {renderFace(cards[discardTop]!, discardTop)}
            </CardShape>
            {/* Clicking the discard pile puts its top card back on the draw pile. */}
            {!move && (
              <button
                type="button"
                onClick={() => go(index - 1)}
                aria-label="Put the card back"
                className="absolute inset-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4"
              />
            )}
          </div>
        ) : (
          <EmptySlot>Flip a card to begin.</EmptySlot>
        )}
      </div>

      {/* Draw pile */}
      <div className="relative aspect-[4/5]">
        {drawCount > 0 ? (
          <div className="absolute inset-0" style={{ transform: translate(pileTop(drawCount - 1)) }}>
            <PileLayers count={drawCount - 1} back={back} />
            <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label={index === -1 ? 'Flip the first card' : 'Flip the next card'}
            className="group absolute inset-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4"
          >
              <CardShape className="shadow-xl transition-transform duration-200 group-hover:-translate-y-1 group-hover:rotate-[1deg]">
                {back}
              </CardShape>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={restart}
            style={{ transform: translate(pileTop(0)) }}
            className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border p-6 text-center text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            <RotateCcw size={28} aria-hidden />
            Start again
          </button>
        )}
      </div>

      {/* The card in the air, from the draw pile's slot across to the discard's (or back). */}
      {flying && move && (
        <div
          key={move.id}
          aria-hidden
          onAnimationEnd={(e) => e.target === e.currentTarget && settle()}
          style={
            {
              '--flight-from-x': `${flightFrom.x}px`,
              '--flight-from-y': `${flightFrom.y}px`,
              '--flight-to-x': `${flightTo.x}px`,
              '--flight-to-y': `${flightTo.y}px`,
            } as React.CSSProperties
          }
          className={`pointer-events-none absolute top-0 right-0 aspect-[4/5] w-[calc(50%-1rem)] [transform-style:preserve-3d] ${
            dealing ? 'buried-deal' : 'buried-return'
          }`}
        >
          <CardShape className="shadow-2xl [backface-visibility:hidden]">{back}</CardShape>
          <CardShape className="shadow-2xl [backface-visibility:hidden] [transform:rotateY(180deg)]">
            {renderFace(flying, flyingIndex!)}
          </CardShape>
        </div>
      )}
    </div>
  )
}

/** Offset cards under a pile's top card, so a big pile looks thick. */
function PileLayers({ count, back }: { count: number; back: ReactNode }) {
  const layers = Math.max(0, Math.min(count, MAX_PILE_LAYERS))
  return (
    <>
      {Array.from({ length: layers }, (_, i) => {
        const depth = layers - i
        return (
          <CardShape
            key={i}
            aria-hidden
            className="shadow-md brightness-75"
            style={{ transform: `translate(${depth * 3}px, ${depth * 4}px)` }}
          >
            {back}
          </CardShape>
        )
      })}
    </>
  )
}

function EmptySlot({ children }: { children: ReactNode }) {
  return (
    <div
      style={{ transform: translate(pileTop(0)) }}
      className="absolute inset-0 flex items-center justify-center rounded-2xl border-2 border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  )
}

// ── Mobile: slideshow ──────────────────────────────────────────────────────

function Slideshow<C extends DeckCard>({ cards, index, move, go, settle, renderFace, cardTitle, year, playerName, cardBackImageKey }: LayoutProps<C>) {
  const card = index >= 0 ? cards[index] : undefined
  const swipeStart = useRef<number | null>(null)
  // A swipe ends with a click on whichever tap zone it finished over; swallow it.
  const swiped = useRef(false)
  const tap = (to: number) => {
    if (swiped.current) {
      swiped.current = false
      return
    }
    go(to)
  }

  return (
    <div
      // overflow-hidden (for the slide) would clip the card's own glow, so the frame carries it.
      className={`relative aspect-[4/5] w-full touch-pan-y overflow-hidden rounded-2xl select-none ${DARK_GLOW}`}
      onPointerDown={(e) => {
        swipeStart.current = e.clientX
      }}
      onPointerUp={(e) => {
        const start = swipeStart.current
        swipeStart.current = null
        if (start === null) return
        const dx = e.clientX - start
        swiped.current = Math.abs(dx) >= SWIPE_PX
        if (swiped.current) go(dx < 0 ? index + 1 : index - 1)
      }}
    >
      <CardShape
        key={index}
        onAnimationEnd={(e) => e.target === e.currentTarget && settle()}
        className={`shadow-2xl ${move ? (move.to > move.from ? 'buried-slide-next' : 'buried-slide-prev') : ''}`}
        role="group"
        aria-roledescription="card"
        aria-label={card ? cardLabel(cards, index, cardTitle) : 'Card back'}
      >
        {card ? renderFace(card, index) : <CardBack year={year} playerName={playerName} imageKey={cardBackImageKey} />}
      </CardShape>

      {/* Tap zones: left half goes back, right half goes forward. */}
      <button
        type="button"
        aria-label="Previous card"
        disabled={index === -1}
        onClick={() => tap(index - 1)}
        className="absolute inset-y-0 left-0 w-1/2 focus-visible:outline-2 disabled:cursor-default"
      />
      <button
        type="button"
        aria-label={index === -1 ? 'Flip the first card' : 'Next card'}
        disabled={index === cards.length - 1}
        onClick={() => tap(index + 1)}
        className="absolute inset-y-0 right-0 w-1/2 focus-visible:outline-2 disabled:cursor-default"
      />
    </div>
  )
}

function CardBack({ year, playerName, imageKey }: { year: number; playerName: string; imageKey: string | null }) {
  return (
    // Card stock rim round the printed back, like the faces.
    <div className="flex h-full w-full p-[3cqw]" style={{ background: '#f4ecd8' }}>
      <div
        className="flex flex-1 flex-col items-center justify-center gap-[4cqw] rounded-[3cqw] border-[0.4cqw] text-center"
        style={{
          borderColor: '#c9a227',
          backgroundColor: '#0f1c33',
          color: '#f1e9d8',
          backgroundImage:
            'repeating-linear-gradient(45deg, #c9a22714 0 2px, transparent 2px 22px), repeating-linear-gradient(-45deg, #c9a22714 0 2px, transparent 2px 22px)',
        }}
      >
        {imageKey ? (
          <img src={`${ASSETS_URL}/${imageKey}-w400.webp`} alt="" className="w-[45cqw] object-contain" />
        ) : (
          <span className="text-[30cqw] leading-none" aria-hidden>
            🪦
          </span>
        )}
        <p
          className="px-[6cqw] font-serif text-[7cqw] font-bold tracking-[0.12em] text-balance break-words uppercase"
          style={{ color: '#c9a227' }}
        >
          {playerName}
        </p>
        <p className="text-[5cqw] font-bold">{year}</p>
        <p className="flex flex-col items-center text-[6.5cqw] leading-tight">
          <s className="buried-strike opacity-80">Wrapped</s>
          <span className="buried-reveal font-bold" style={{ color: '#c9a227' }}>
            Buried
          </span>
        </p>
      </div>
    </div>
  )
}
