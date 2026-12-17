import { createFileRoute, notFound } from '@tanstack/react-router'
import { useCallback } from 'react'
import { fetchBuried } from '#/queries'
import { optionalNumber } from '#/helpers/search-params'
import { SITE_NAME, seo } from '#/helpers/seo'
import { Link } from '#/components/link'
import { Deck, indexOfCard } from '#/buried/deck'
import { buriedEdition } from '#/buried'

const ASSETS_URL = import.meta.env.VITE_ASSETS_URL

// player_ (trailing underscore) keeps this out of the /player/$id layout.
export const Route = createFileRoute('/player_/$id/buried/$year')({
  params: {
    parse: (raw: Record<string, string>) => ({ id: Number(raw.id), year: Number(raw.year) }),
    stringify: (p: { id: number; year: number }) => ({ id: String(p.id), year: String(p.year) }),
  },
  // ?card=N is the card's 1-based place in the deck.
  validateSearch: (search: Record<string, unknown>): { card?: number } => {
    const card = optionalNumber(search.card)
    return card !== undefined && Number.isInteger(card) && card >= 1 ? { card } : {}
  },
  // `card` is client state (which card is face-up), not a loader dep.
  loader: async ({ params }) => {
    if (!buriedEdition(params.year)) throw notFound()
    const buried = await fetchBuried({ data: { playerId: params.id, year: params.year } })
    if (!buried) throw notFound()
    return buried
  },
  head: ({ loaderData, params, match }) => {
    if (!loaderData) return {}
    const { playerName, cards, cardBackImageKey, published } = loaderData
    const edition = buriedEdition(params.year)
    const path = `/player/${params.id}/buried/${params.year}`
    const shared = cards[indexOfCard(cards, match.search.card)]

    const title = `${playerName}'s Malifaux Buried ${params.year} — ${SITE_NAME}`

    const tags = seo({
      title: shared && edition ? `${edition.cardTitle(shared)} — ${title}` : title,
      description: `${playerName}'s ${params.year} in UK Malifaux: events, factions, podiums and painting, shuffled into a deck of cards.`,
      path,
      // Every upload gets a 1200x630 -ogp.jpg crop; without a card back it's the site logo.
      image: cardBackImageKey ? `${ASSETS_URL}/${cardBackImageKey}-ogp.jpg` : undefined,
      type: 'profile',
      ...(shared ? { sharePath: `${path}?card=${match.search.card}` } : {}),
    })
    // Reachable by URL before publishing, but kept out of search until then.
    return published ? tags : { ...tags, meta: [...tags.meta, { name: 'robots', content: 'noindex' }] }
  },
  component: RouteComponent,
})

function RouteComponent() {
  const { playerName, cards, cardBackImageKey } = Route.useLoaderData()
  const { id, year } = Route.useParams()
  const { card } = Route.useSearch()
  const navigate = Route.useNavigate()
  const edition = buriedEdition(year)!

  const onChange = useCallback(
    (index: number) =>
      navigate({ search: index >= 0 ? { card: index + 1 } : {}, replace: true, resetScroll: false }),
    [navigate],
  )

  return (
    <div className="flex flex-col items-center gap-4 py-2">
      <header className="text-center">
        <h1 className="font-serif text-2xl font-bold tracking-[0.15em] uppercase">Malifaux Buried {year}</h1>
        <p className="text-sm text-muted-foreground">
          <Link to="/player/$id" params={{ id }} search={{ typeCode: undefined, tab: undefined, painting: undefined, achievement: undefined }}>
            {playerName}
          </Link>
          's year at the table.{' '}
          <span className="md:hidden">Swipe or tap to flip.</span>
          <span className="hidden md:inline">Click the right to flip, or the left to go back. Arrow keys work too.</span>
        </p>
      </header>
      <Deck
        cards={cards}
        year={year}
        playerName={playerName}
        cardBackImageKey={cardBackImageKey}
        activeIndex={indexOfCard(cards, card)}
        onChange={onChange}
        renderFace={(c, i) => edition.renderFace(c, year, i)}
        cardTitle={edition.cardTitle}
      />
    </div>
  )
}
