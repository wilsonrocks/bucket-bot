import { z } from "zod";

/**
 * The 2026 card contract. Mirrored by hand-written guards in
 * site/src/buried/2026/parse-cards.ts — change both together (the fixture in
 * site/src/buried/2026/fixture.json is checked against this schema in
 * build-cards.test.ts).
 */

export const CardKey = {
  INTRO: "INTRO",
  MOST_PLAYED_FACTION: "MOST_PLAYED_FACTION",
  FACTIONS: "FACTIONS",
  VENUES: "VENUES",
  BIGGEST_EVENT: "BIGGEST_EVENT",
  PODIUMS: "PODIUMS",
  EVENTS_WON: "EVENTS_WON",
  RANKING: "RANKING",
  /** Only for a player invited to Masters on the back of that year's results. */
  MASTERS_INVITATION: "MASTERS_INVITATION",
  /** Only for a player currently in a team. */
  TEAM: "TEAM",
  /** Only when the player's team scored the most points in at least one region. */
  TEAM_REGIONS: "TEAM_REGIONS",
  /** Only for an entrant in that year's painting challenge. */
  PAINTING_CHALLENGE: "PAINTING_CHALLENGE",
  PAINTING: "PAINTING",
  /** One per painting placing; a deck can hold several, after the PAINTING count when there's more than one. */
  PAINTING_AWARD: "PAINTING_AWARD",
  ORGANISED: "ORGANISED",
  ACHIEVEMENTS: "ACHIEVEMENTS",
  SUMMARY: "SUMMARY",
} as const;
export type CardKey = (typeof CardKey)[keyof typeof CardKey];

const factionSchema = z.object({
  code: z.string(),
  name: z.string(),
  hexCode: z.string(),
});
export type BuriedFaction = z.infer<typeof factionSchema>;

const eventSchema = z.object({
  id: z.number(),
  name: z.string(),
  /** yyyy-MM-dd */
  date: z.string(),
  players: z.number(),
  place: z.number().optional(),
});
export type BuriedEvent = z.infer<typeof eventSchema>;

export const introCard = z.object({
  key: z.literal(CardKey.INTRO),
  playerName: z.string(),
  eventsPlayed: z.number(),
  gamesPlayed: z.number(),
  /** Share of active players (0-100) who played in fewer events. */
  percentile: z.number(),
});

export const mostPlayedFactionCard = z.object({
  key: z.literal(CardKey.MOST_PLAYED_FACTION),
  faction: factionSchema,
  events: z.number(),
  /** 0-1 share of the player's events. */
  share: z.number(),
});

export const factionsCard = z.object({
  key: z.literal(CardKey.FACTIONS),
  factions: z.array(
    z.object({
      faction: factionSchema,
      events: z.number(),
      bestPlace: z.number().optional(),
      /** Rank in the faction's "Best X" ranking at the cutoff. */
      factionRank: z.number().optional(),
    }),
  ),
});

export const venuesCard = z.object({
  key: z.literal(CardKey.VENUES),
  venues: z.array(z.object({ name: z.string(), town: z.string(), events: z.number() })),
  regions: z.number(),
  /** Square miles inside the convex hull of the venues; absent below three venues or in a straight line. */
  areaSqMiles: z.number().optional(),
});

export const biggestEventCard = z.object({
  key: z.literal(CardKey.BIGGEST_EVENT),
  event: eventSchema,
});

export const podiumsCard = z.object({
  key: z.literal(CardKey.PODIUMS),
  events: z.array(eventSchema),
});

export const eventsWonCard = z.object({
  key: z.literal(CardKey.EVENTS_WON),
  events: z.array(eventSchema),
});

export const rankingCard = z.object({
  key: z.literal(CardKey.RANKING),
  finalRank: z.number(),
  bestRank: z.number(),
  /** yyyy-MM-dd */
  bestRankDate: z.string(),
  totalPlayers: z.number(),
});

export const mastersInvitationCard = z.object({
  key: z.literal(CardKey.MASTERS_INVITATION),
  /** How many players were invited that year, the player included. */
  invited: z.number(),
  accepted: z.boolean(),
});

const teamSchema = z.object({
  id: z.number(),
  name: z.string(),
  /** #rrggbb */
  brandColour: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  teamImageKey: z.string().optional(),
});
export type BuriedTeam = z.infer<typeof teamSchema>;

export const teamCard = z.object({
  key: z.literal(CardKey.TEAM),
  team: teamSchema,
  isCaptain: z.boolean(),
  /** Current members, the player included. */
  members: z.number(),
  /** From the last rolling-year team ranking before the cutoff; absent when the team wasn't ranked. */
  rank: z.number().optional(),
  totalTeams: z.number().optional(),
  points: z.number().optional(),
});

export const teamRegionsCard = z.object({
  key: z.literal(CardKey.TEAM_REGIONS),
  team: teamSchema,
  /** Regions where the team's members scored more points than any other team's, most points first. */
  regions: z.array(z.object({ name: z.string(), points: z.number() })).min(1),
});

const paintingAwardSchema = z.object({
  event: z.object({ id: z.number(), name: z.string() }),
  category: z.string(),
  position: z.number(),
  model: z.string().optional(),
  paintingImageKey: z.string().optional(),
});
export type PaintingAward = z.infer<typeof paintingAwardSchema>;

export const paintingChallengeCard = z.object({
  key: z.literal(CardKey.PAINTING_CHALLENGE),
  /** The pledge held at the end of the year, e.g. { name: "Enforcer", ss: 11 }. */
  pledge: z.object({ name: z.string(), ss: z.number() }),
  paintedSs: z.number(),
  /** paintedSs over the whole months up to the cutoff (11 for a 1 December cutoff), to 1dp. */
  ssPerMonth: z.number(),
});

export const paintingCard = z.object({
  key: z.literal(CardKey.PAINTING),
  awards: z.array(paintingAwardSchema),
});

export const paintingAwardCard = z.object({
  key: z.literal(CardKey.PAINTING_AWARD),
  award: paintingAwardSchema,
});

export const organisedCard = z.object({
  key: z.literal(CardKey.ORGANISED),
  events: z.array(eventSchema),
  playersHosted: z.number(),
});

export const achievementsCard = z.object({
  key: z.literal(CardKey.ACHIEVEMENTS),
  achievements: z.array(
    z.object({ id: z.string(), name: z.string(), achievementImageKey: z.string().optional() }),
  ),
});

export const summaryCard = z.object({
  key: z.literal(CardKey.SUMMARY),
  playerName: z.string(),
  eventsPlayed: z.number(),
  gamesPlayed: z.number(),
  wins: z.number(),
  podiums: z.number(),
  paintingAwards: z.number(),
  paintedSs: z.number().optional(),
  eventsOrganised: z.number(),
  venues: z.number(),
  topFaction: factionSchema.optional(),
  finalRank: z.number().optional(),
});

export const cardSchema = z.discriminatedUnion("key", [
  introCard,
  mostPlayedFactionCard,
  factionsCard,
  venuesCard,
  biggestEventCard,
  podiumsCard,
  eventsWonCard,
  rankingCard,
  mastersInvitationCard,
  teamCard,
  teamRegionsCard,
  paintingChallengeCard,
  paintingCard,
  paintingAwardCard,
  organisedCard,
  achievementsCard,
  summaryCard,
]);
export type Card = z.infer<typeof cardSchema>;
export type CardOf<K extends CardKey> = Extract<Card, { key: K }>;
