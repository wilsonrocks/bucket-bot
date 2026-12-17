/**
 * The 2026 card contract, mirrored by hand from the backend's zod schema
 * (backend/logic/buried/2026/cards.ts). site/ can't use zod (bundle size), so
 * parse-cards.ts validates these with plain guards. fixture.json is checked
 * against both sides.
 */

export interface BuriedFaction {
  code: string
  name: string
  hexCode: string
}

export interface BuriedEvent {
  id: number
  name: string
  /** yyyy-MM-dd */
  date: string
  players: number
  place?: number
}

export interface IntroCard {
  key: 'INTRO'
  playerName: string
  eventsPlayed: number
  gamesPlayed: number
  percentile: number
}

export interface MostPlayedFactionCard {
  key: 'MOST_PLAYED_FACTION'
  faction: BuriedFaction
  events: number
  share: number
}

export interface FactionsCard {
  key: 'FACTIONS'
  factions: { faction: BuriedFaction; events: number; bestPlace?: number; factionRank?: number }[]
}

export interface VenuesCard {
  key: 'VENUES'
  venues: { name: string; town: string; events: number }[]
  regions: number
  /** Square miles inside the convex hull of the venues; absent below three venues or in a straight line. */
  areaSqMiles?: number
}

export interface BiggestEventCard {
  key: 'BIGGEST_EVENT'
  event: BuriedEvent
}

export interface PodiumsCard {
  key: 'PODIUMS'
  events: BuriedEvent[]
}

export interface EventsWonCard {
  key: 'EVENTS_WON'
  events: BuriedEvent[]
}

export interface RankingCard {
  key: 'RANKING'
  finalRank: number
  bestRank: number
  bestRankDate: string
  totalPlayers: number
}

/** Only for a player invited to Masters on the back of that year's results. */
export interface MastersInvitationCard {
  key: 'MASTERS_INVITATION'
  /** How many players were invited that year, the player included. */
  invited: number
  accepted: boolean
}

export interface BuriedTeam {
  id: number
  name: string
  /** #rrggbb */
  brandColour?: string
  teamImageKey?: string
}

/** Only for a player currently in a team. */
export interface TeamCard {
  key: 'TEAM'
  team: BuriedTeam
  isCaptain: boolean
  /** Current members, the player included. */
  members: number
  /** From the last rolling-year team ranking before the cutoff; absent when the team wasn't ranked. */
  rank?: number
  totalTeams?: number
  points?: number
}

/** Regions where the player's team scored more points than any other team, most points first. */
export interface TeamRegionsCard {
  key: 'TEAM_REGIONS'
  team: BuriedTeam
  regions: { name: string; points: number }[]
}

export interface PaintingAward {
  event: { id: number; name: string }
  category: string
  position: number
  model?: string
  paintingImageKey?: string
}

/** Only for an entrant in that year's painting challenge. */
export interface PaintingChallengeCard {
  key: 'PAINTING_CHALLENGE'
  /** The pledge held at the end of the year, e.g. { name: 'Enforcer', ss: 11 }. */
  pledge: { name: string; ss: number }
  paintedSs: number
  /** paintedSs over the whole months up to the cutoff (11 for a 1 December cutoff), to 1dp. */
  ssPerMonth: number
}

export interface PaintingCard {
  key: 'PAINTING'
  awards: PaintingAward[]
}

/** One per painting placing; a deck can hold several, after the PAINTING count when there's more than one. */
export interface PaintingAwardCard {
  key: 'PAINTING_AWARD'
  award: PaintingAward
}

export interface OrganisedCard {
  key: 'ORGANISED'
  events: BuriedEvent[]
  playersHosted: number
}

export interface AchievementsCard {
  key: 'ACHIEVEMENTS'
  achievements: { id: string; name: string; achievementImageKey?: string }[]
}

export interface SummaryCard {
  key: 'SUMMARY'
  playerName: string
  eventsPlayed: number
  gamesPlayed: number
  wins: number
  podiums: number
  paintingAwards: number
  paintedSs?: number
  eventsOrganised: number
  venues: number
  topFaction?: BuriedFaction
  finalRank?: number
}

export type Card =
  | IntroCard
  | MostPlayedFactionCard
  | FactionsCard
  | VenuesCard
  | BiggestEventCard
  | PodiumsCard
  | EventsWonCard
  | RankingCard
  | MastersInvitationCard
  | TeamCard
  | TeamRegionsCard
  | PaintingChallengeCard
  | PaintingCard
  | PaintingAwardCard
  | OrganisedCard
  | AchievementsCard
  | SummaryCard

export type CardKey = Card['key']
