import {
  fetchPlayer,
  fetchPlayerRankingHistory,
  fetchPlayerTeams,
  fetchPlayerTourneys,
  fetchPlayerCountingEvents,
  fetchPlayerPaintingWins,
  fetchPlayerAchievements,
  fetchRankingTypes,
  fetchPlayerBuriedYears,
} from '#/queries'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { optionalFlag, optionalNumber, optionalString } from '#/helpers/search-params'
import { formatResultPoints } from '#/helpers/format-result-points'
import { Link } from '#/components/link'
import { Tabs } from '#/components/routed-tabs'
import { PaintingLightbox, positionLabel } from '#/components/painting-lightbox'
import { Image } from '#/components/image'
import { formatDate, parseISO } from 'date-fns'
import { PlayerRankingOverTime } from '#/components/charts'
import { SITE_NAME, SITE_URL, absoluteUrl, jsonLd, seo } from '#/helpers/seo'
import type { Person, WithContext } from 'schema-dts'
import { achievementShareText, achievementShareUrl, achievementsTabLabel, earnedCount, earnedSummary, groupAchievements, playerCountLabel } from '#/helpers/achievements'
import { AchievementModal, type EarnedAchievement } from '#/components/achievement-modal'
import { ShareButton } from '#/components/share-button'
import { SortableTh, useTableSort } from '#/components/sortable-table'

export const Route = createFileRoute('/player/$id')({
  params: {
    parse: (raw: Record<string, string>) => ({ id: Number(raw.id) }),
    stringify: (params: { id: number }) => ({ id: String(params.id) }),
  },
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    typeCode: string | undefined
    tab: string | undefined
    painting: number | undefined
    achievement: string | undefined
    // Optional so links elsewhere don't need to pass it.
    earnedOnly?: true
  } => ({
    typeCode: optionalString(search.typeCode),
    tab: optionalString(search.tab),
    painting: optionalNumber(search.painting),
    achievement: optionalString(search.achievement),
    earnedOnly: optionalFlag(search.earnedOnly),
  }),
  // Only typeCode belongs here — tab/painting/achievement/earnedOnly are client-side
  // state, and including them would refetch the whole page on every tab switch.
  loaderDeps: ({ search: { typeCode } }) => ({ typeCode: typeCode ?? 'ROLLING_YEAR' }),
  loader: async ({ params, deps: { typeCode } }) => {
    const [player, rankingTypes, rankingsData, tourneys, countingEvents, teams, paintingWins, achievements, buriedYears] = await Promise.all([
      fetchPlayer({ data: { id: params.id } }),
      fetchRankingTypes(),
      fetchPlayerRankingHistory({ data: { playerId: params.id, typeCode } }),
      fetchPlayerTourneys({ data: { playerId: params.id } }),
      fetchPlayerCountingEvents({ data: { playerId: params.id } }),
      fetchPlayerTeams({ data: { playerId: params.id } }),
      fetchPlayerPaintingWins({ data: { playerId: params.id } }),
      fetchPlayerAchievements({ data: { playerId: params.id } }),
      fetchPlayerBuriedYears({ data: { playerId: params.id } }),
    ])
    if (!player) throw notFound()
    return { player, rankingTypes, rankingsData, tourneys, countingEvents, teams, paintingWins, achievements, buriedYears }
  },
  head: ({ loaderData, params, match }) => {
    if (!loaderData) return {}
    const { player, teams, tourneys, rankingsData, achievements } = loaderData
    const typeCode = match.search.typeCode ?? 'ROLLING_YEAR'

    const latestRollingYearRank =
      typeCode === 'ROLLING_YEAR'
        ? [...(rankingsData.rankings ?? [])]
            .sort(
              (a: any, b: any) =>
                new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
            )[0]?.rank
        : undefined

    const currentTeam = teams.find((t: any) => !t.left_date)?.team_name
    const descParts = [
      latestRollingYearRank
        ? `Currently ranked #${latestRollingYearRank} in the UK rolling-year Malifaux rankings.`
        : `UK Malifaux player.`,
      currentTeam ? `Plays for ${currentTeam}.` : undefined,
      tourneys.length ? `${tourneys.length} tournament results tracked.` : undefined,
    ].filter(Boolean)

    const avatar = (player as any).discord_avatar_url as string | null | undefined

    const schema: WithContext<Person> = {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: player.name,
      url: absoluteUrl(`/player/${params.id}`),
      ...(avatar ? { image: avatar } : {}),
      ...(currentTeam
        ? {
            memberOf: teams
              .filter((t: any) => !t.left_date)
              .map((t: any) => ({
                '@type': 'SportsTeam' as const,
                name: t.team_name,
                url: `${SITE_URL}/team/${t.team_id}`,
              })),
          }
        : {}),
    }

    // A shared achievement link gets a preview of that achievement instead.
    const shared = achievements && findEarnedAchievement(achievements, match.search.achievement)
    const sharedSeo = shared
      ? {
          title: `${achievementShareText(player.name, shared.name)} — ${SITE_NAME}`,
          description: shared.description.trim() || shared.flavourText.trim() || descParts.join(' '),
          image: shared.imageKey ? `${import.meta.env.VITE_ASSETS_URL}/${shared.imageKey}-ogp.jpg` : avatar,
        }
      : undefined

    const image = sharedSeo ? sharedSeo.image : avatar ?? undefined

    return {
      ...seo({
        title: sharedSeo?.title ?? `${player.name} — ${SITE_NAME}`,
        description: sharedSeo?.description ?? descParts.join(' '),
        path: `/player/${params.id}`,
        image,
        imageShape: image && image === avatar ? 'square' : 'wide',
        type: 'profile',
      }),
      scripts: [jsonLd(schema)],
    }
  },
  component: RouteComponent,
})

function findEarnedAchievement<T extends { id: string; achievedOn: string | null }>(
  achievements: T[],
  id: string | undefined,
): (T & EarnedAchievement) | null {
  if (!id) return null
  const achievement = achievements.find((a) => a.id === id)
  return achievement?.achievedOn ? (achievement as T & EarnedAchievement) : null
}

function RouteComponent() {
  const { player, rankingTypes, rankingsData, tourneys, countingEvents, teams, paintingWins, achievements, buriedYears } = Route.useLoaderData()
  const { typeCode = 'ROLLING_YEAR', painting: activePaintingId, achievement: activeAchievementId, earnedOnly: hideUnearned } = Route.useSearch()
  const navigate = Route.useNavigate()
  const wins = paintingWins ?? []
  const activeAchievement = achievements && findEarnedAchievement(achievements, activeAchievementId)
  // The best five events making up the player's Rolling Year score, as of the most
  // recent snapshot. Empty (and the legend hidden) if rankings have never been generated.
  const countingIds = new Set(countingEvents.tourneyIds)
  const eventsSort = useTableSort(tourneys as any[], {
    counts: { value: (t) => countingIds.has(t.tourneyId), natural: 'desc' },
    event: { value: (t) => t.tourneyName },
    points: { value: (t) => t.points, natural: 'desc' },
    place: { value: (t) => t.place },
    faction: { value: (t) => t.factionName },
    date: { value: (t) => (t.date ? new Date(t.date) : null), natural: 'desc' },
  }, { param: 'eventsSort' })
  const teamsSort = useTableSort(teams as any[], {
    team: { value: (m) => m.team_name },
    joined: { value: (m) => (m.join_date ? new Date(m.join_date) : null), natural: 'desc' },
    // A blank left date means current membership, so it sorts as the most recent.
    left: { value: (m) => (m.left_date ? new Date(m.left_date) : new Date(8.64e15)), natural: 'desc' },
  }, { param: 'teamsSort' })
  const paintingSort = useTableSort(wins as any[], {
    event: { value: (w) => w.tourneyName },
    category: { value: (w) => w.categoryName },
    position: { value: (w) => w.position },
    date: { value: (w) => (w.tourneyDate ? new Date(w.tourneyDate) : null), natural: 'desc' },
  }, { param: 'paintingSort' })

  const activeWinner = activePaintingId ? wins.find((w: any) => w.id === activePaintingId) ?? null : null
  const activeWinnerForLightbox = activeWinner ? {
    id: activeWinner.id,
    imageKey: activeWinner.imageKey,
    imageWidth: activeWinner.imageWidth,
    imageHeight: activeWinner.imageHeight,
    playerName: player.name,
    playerId: player.id,
    model: activeWinner.model,
    description: activeWinner.description,
    categoryName: activeWinner.categoryName,
    position: activeWinner.position,
    totalWinners: activeWinner.totalWinners,
  } : null

  const latestBuried = buriedYears[0]

  return (
    <div>
      <h2 className="mb-4 text-xl font-semibold">{player.name}</h2>
      {latestBuried && (
        <Link
          to="/player/$id/buried/$year"
          params={{ id: player.id, year: latestBuried.year }}
          search={{}}
          className="mb-4 flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 hover:bg-muted hover:no-underline"
        >
          {latestBuried.cardBackImageKey ? (
            <Image imageKey={latestBuried.cardBackImageKey} alt="" sizes="40px" fallbackWidth={150} className="h-10 w-10 shrink-0 object-contain" />
          ) : (
            <span className="text-2xl" aria-hidden>🪦</span>
          )}
          <span>
            <span className="block font-semibold text-foreground">{player.name}'s {latestBuried.year}, Buried</span>
            <span className="block text-sm text-muted-foreground">A year at the table, shuffled into a deck of cards. Flip through it →</span>
          </span>
        </Link>
      )}
      <Tabs defaultValue="events">
        <Tabs.List>
          <Tabs.Tab value="events">Events</Tabs.Tab>
          <Tabs.Tab value="rankings">Rankings</Tabs.Tab>
          <Tabs.Tab value="teams">Teams</Tabs.Tab>
          {wins.length > 0 && <Tabs.Tab value="painting">Painting</Tabs.Tab>}
          {achievements && <Tabs.Tab value="achievements">{achievementsTabLabel(achievements, hideUnearned)}</Tabs.Tab>}
        </Tabs.List>

        <Tabs.Panel value="events">
          <table className="text-sm tabular-nums">
            <thead>
              <tr className="border-b border-border text-left">
                <SortableTh {...eventsSort.getSortProps('counts')}>
                  <span className="sr-only">Counts towards ranking</span>
                </SortableTh>
                <SortableTh {...eventsSort.getSortProps('event')}>Event</SortableTh>
                <SortableTh align="right" {...eventsSort.getSortProps('points')}>Points</SortableTh>
                <SortableTh {...eventsSort.getSortProps('place')}>Place</SortableTh>
                <SortableTh {...eventsSort.getSortProps('faction')}>Faction</SortableTh>
                <SortableTh {...eventsSort.getSortProps('date')}>Date</SortableTh>
              </tr>
            </thead>
            <tbody>
              {eventsSort.rows.map((t: any) => (
                <tr key={t.tourneyId} className="border-b border-border">
                  <td className="px-2 py-1.5 text-foreground">
                    {countingIds.has(t.tourneyId) && (
                      <span title="Counts towards Rolling Year ranking" aria-label="Counts towards Rolling Year ranking">
                        ★
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <Link to="/event/$id" params={{ id: t.tourneyId }} search={{ tab: undefined, painting: undefined, photo: undefined }}>
                      {t.tourneyName}
                    </Link>
                  </td>
                  <td className="px-2 py-1.5 text-right">{formatResultPoints(t.points)}</td>
                  <td className="px-2 py-1.5">{t.place}</td>
                  <td className="px-2 py-1.5">{t.factionName}</td>
                  <td className="px-2 py-1.5">
                    {t.date ? formatDate(new Date(t.date), 'd MMMM yyyy') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {countingEvents.snapshotDate && (
            <p className="mt-2 px-2 text-xs text-muted-foreground">
              ★ counts towards the Rolling Year ranking (best five events), as of{' '}
              {formatDate(new Date(countingEvents.snapshotDate), 'd MMMM yyyy')}.
            </p>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="rankings">
          <select
            className="w-[200px] rounded border border-border px-2 py-1 text-sm"
            value={typeCode}
            onChange={(e) => navigate({ search: (prev) => ({ ...prev, typeCode: e.target.value || undefined }) })}
          >
            {rankingTypes.map((rt) => (
              <option key={rt.code} value={rt.code}>{rt.name}</option>
            ))}
          </select>
          {rankingsData.rankings.length > 0 ? (
            <PlayerRankingOverTime rankingsData={rankingsData as any} />
          ) : (
            <div>No ranking data available for {rankingTypes.find((rt) => rt.code === typeCode)?.name}.</div>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="teams">
          {teams.length === 0 ? (
            <div>No team history.</div>
          ) : (
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <SortableTh {...teamsSort.getSortProps('team')}>Team</SortableTh>
                  <SortableTh {...teamsSort.getSortProps('joined')}>Joined</SortableTh>
                  <SortableTh {...teamsSort.getSortProps('left')}>Left</SortableTh>
                  <th className="px-2 py-2 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {teamsSort.rows.map((m: any) => (
                  <tr key={m.membership_id ?? m.team_id} className="border-b border-border">
                    <td className="px-2 py-1.5">
                      <Link to="/team/$id" params={{ id: String(m.team_id) }} search={{ tab: undefined }}>
                        {m.team_name}
                      </Link>
                    </td>
                    <td className="px-2 py-1.5">{m.join_date ? formatDate(new Date(m.join_date), 'd MMMM yyyy') : '—'}</td>
                    <td className="px-2 py-1.5">{m.left_date ? formatDate(new Date(m.left_date), 'd MMMM yyyy') : 'Current'}</td>
                    <td className="px-2 py-1.5">
                      {m.is_captain && (
                        <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                          Captain
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="painting">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-2 py-2 font-semibold" />
                <SortableTh {...paintingSort.getSortProps('event')}>Event</SortableTh>
                <SortableTh {...paintingSort.getSortProps('category')}>Category</SortableTh>
                <SortableTh {...paintingSort.getSortProps('position')}>Position</SortableTh>
                <SortableTh {...paintingSort.getSortProps('date')}>Date</SortableTh>
              </tr>
            </thead>
            <tbody>
              {paintingSort.rows.map((w: any) => (
                <tr key={w.id} className="border-b border-border">
                  <td className="px-2 py-1.5">
                    {w.imageKey ? (
                      <span
                        className="inline-block cursor-pointer"
                        onClick={() => navigate({ search: (prev) => ({ ...prev, painting: w.id }) })}
                      >
                        <Image
                          imageKey={w.imageKey}
                          width={w.imageWidth}
                          height={w.imageHeight}
                          alt={w.categoryName}
                          fallbackWidth={150}
                          sizes="80px"
                          className="h-auto w-20 rounded-sm"
                        />
                      </span>
                    ) : null}
                  </td>
                  <td className="px-2 py-1.5">
                    <Link to="/event/$id" params={{ id: w.tourneyId }} search={{ tab: 'best-painted', painting: undefined, photo: undefined }}>
                      {w.tourneyName}
                    </Link>
                  </td>
                  <td className="px-2 py-1.5">{w.categoryName}</td>
                  <td className="px-2 py-1.5">{positionLabel(w.position, w.totalWinners)}</td>
                  <td className="px-2 py-1.5">
                    {w.tourneyDate ? formatDate(new Date(w.tourneyDate), 'd MMMM yyyy') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tabs.Panel>

        {achievements && (
          <Tabs.Panel value="achievements">
            <label className="mb-4 flex w-fit cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!hideUnearned}
                onChange={(e) =>
                  navigate({ search: (prev) => ({ ...prev, earnedOnly: e.target.checked || undefined }), replace: true })
                }
              />
              Only show earned achievements
            </label>
            {hideUnearned && earnedCount(achievements) === 0 && (
              <p className="text-sm text-muted-foreground">{player.name} hasn't earned any achievements yet.</p>
            )}
            <div className="flex flex-col gap-6">
              {groupAchievements(achievements).map((group) => {
                const shown = hideUnearned ? group.achievements.filter((a) => a.achievedOn !== null) : group.achievements
                if (shown.length === 0) return null
                return (
                <section key={group.name}>
                  <h3 className="mb-2 font-semibold">
                    {group.name}{' '}
                    <span className="font-normal text-muted-foreground">
                      ({earnedSummary(group.achievements, hideUnearned)})
                    </span>
                  </h3>
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {shown.map((a) => {
                      const earned = a.achievedOn !== null
                      return (
                        <li
                          key={a.id}
                          className={`flex gap-3 rounded-md border border-border bg-surface p-3 ${earned ? 'cursor-pointer hover:bg-muted' : 'text-muted-foreground'}`}
                          onClick={earned ? () => navigate({ search: (prev) => ({ ...prev, achievement: a.id }) }) : undefined}
                        >
                          <div className={`w-20 shrink-0 ${earned ? '' : 'opacity-50 grayscale'}`}>
                            {a.imageKey ? (
                              <Image
                                imageKey={a.imageKey}
                                width={a.imageWidth}
                                height={a.imageHeight}
                                alt={a.name}
                                fallbackWidth={150}
                                sizes="80px"
                                className="h-auto w-20 rounded-sm"
                              />
                            ) : (
                              <div className="flex aspect-square w-20 items-center justify-center rounded-sm bg-muted text-2xl" aria-hidden>
                                🏅
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 text-sm">
                            <h4 className="font-semibold">
                              {earned ? (
                                <button
                                  type="button"
                                  className="text-left hover:underline"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    navigate({ search: (prev) => ({ ...prev, achievement: a.id }) })
                                  }}
                                >
                                  {a.name}
                                </button>
                              ) : (
                                a.name
                              )}
                              <span className="sr-only">{earned ? ' (earned)' : ' (not yet earned)'}</span>
                            </h4>
                            {a.description.trim() && <p>{a.description}</p>}
                            {earned ? (
                              <p className="mt-1 text-muted-foreground">
                                Earned{' '}
                                {a.tourneyId && a.tourneyName && (
                                  <>
                                    at{' '}
                                    <Link
                                      to="/event/$id"
                                      params={{ id: a.tourneyId }}
                                      search={{ tab: undefined, painting: undefined, photo: undefined }}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {a.tourneyName}
                                    </Link>{' '}
                                  </>
                                )}
                                on {formatDate(parseISO(a.achievedOn!), 'd MMMM yyyy')}
                              </p>
                            ) : (
                              <p className="mt-1">Not yet earned</p>
                            )}
                            <p className="mt-1 text-muted-foreground">{playerCountLabel(a.playerCount ?? 0)}</p>
                            {earned && (
                              <ShareButton
                                className="mt-2"
                                url={achievementShareUrl(player.id, a.id)}
                                title={a.name}
                                text={achievementShareText(player.name, a.name)}
                              />
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
                )
              })}
            </div>
          </Tabs.Panel>
        )}
      </Tabs>

      {achievements && (
        <AchievementModal
          achievement={activeAchievement}
          playerId={player.id}
          playerName={player.name}
          onClose={() => navigate({ search: (prev) => ({ ...prev, achievement: undefined }) })}
        />
      )}

      <PaintingLightbox
        winner={activeWinnerForLightbox}
        onClose={() => navigate({ search: (prev) => ({ ...prev, painting: undefined }) })}
      />
    </div>
  )
}
