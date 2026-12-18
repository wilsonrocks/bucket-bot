import type { BuriedEvent, BuriedFaction, BuriedTeam, Card, PaintingAward } from "./cards";
import { hullAreaSqMiles, type LatLng } from "./area";
import { pledgeName } from "../../painting-challenge/pledges";
import type { PaintingChallengeRow, PlayerRow, ResultRow, TeamRow, YearData } from "./queries";

const groupBy = <T>(rows: T[], key: (row: T) => number) => {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const k = key(row);
    const existing = map.get(k);
    if (existing) existing.push(row);
    else map.set(k, [row]);
  }
  return map;
};

const TIER_ORDER = ["NATIONALS", "GT", "EVENT"];
const tierRank = (tier: string) => {
  const i = TIER_ORDER.indexOf(tier);
  return i === -1 ? TIER_ORDER.length : i;
};

const toEvent = (r: ResultRow): BuriedEvent => ({
  id: r.eventId,
  name: r.eventName,
  date: r.date,
  players: r.players,
  ...(r.place !== null ? { place: r.place } : {}),
});

/**
 * Share of players who played in strictly fewer events, 0-100, rounded down so
 * nobody is told they beat 100% of a field they're part of.
 */
export function percentileOf(value: number, all: number[]): number {
  if (all.length === 0) return 0;
  const fewer = all.filter((v) => v < value).length;
  return Math.floor((fewer / all.length) * 100);
}

/** Factions by events played, most first; ties go to the better best placing. */
function factionTally(results: ResultRow[]) {
  const tally = new Map<string, { faction: BuriedFaction; events: number; bestPlace?: number }>();
  for (const r of results) {
    const entry = tally.get(r.faction.code) ?? { faction: r.faction, events: 0 };
    entry.events += 1;
    if (r.place !== null && (entry.bestPlace === undefined || r.place < entry.bestPlace)) {
      entry.bestPlace = r.place;
    }
    tally.set(r.faction.code, entry);
  }
  return [...tally.values()].sort(
    (a, b) => b.events - a.events || (a.bestPlace ?? Infinity) - (b.bestPlace ?? Infinity),
  );
}

interface PlayerInputs {
  player: PlayerRow;
  results: ResultRow[];
  paintings: YearData["paintings"];
  paintingChallenge?: { entry: PaintingChallengeRow; months: number } | undefined;
  mastersInvitation?: { accepted: boolean; invited: number } | undefined;
  organised: YearData["organised"];
  rankings: YearData["rankings"];
  factionRanks: Map<string, number>;
  achievements: YearData["achievements"];
  team?: TeamRow | undefined;
  percentile: number;
}

const HEX = /^#[0-9a-f]{6}$/i;

const toTeam = (t: TeamRow): BuriedTeam => ({
  id: t.teamId,
  name: t.name.trim(),
  ...(t.brandColour && HEX.test(t.brandColour) ? { brandColour: t.brandColour } : {}),
  ...(t.imageKey ? { teamImageKey: t.imageKey } : {}),
});

export function buildCards(input: PlayerInputs): Card[] {
  const { player, results, paintings, organised, rankings, factionRanks, achievements } = input;
  const cards: Card[] = [];

  const eventsPlayed = new Set(results.map((r) => r.eventId)).size;
  const gamesPlayed = results.reduce((sum, r) => sum + r.rounds, 0);
  const factions = factionTally(results);
  const wins = results.filter((r) => r.place === 1);
  const podiums = results.filter((r) => r.place !== null && r.place <= 3);
  const top = factions[0];

  // In the year only through the painting challenge: no intro or summary,
  // as both are about games and events ("0 games across 0 events").
  const paintingOnly = !!input.paintingChallenge && results.length === 0 && organised.length === 0;

  if (!paintingOnly) {
    cards.push({
      key: "INTRO",
      playerName: player.name,
      eventsPlayed,
      gamesPlayed,
      percentile: input.percentile,
    });
  }

  if (top) {
    cards.push({
      key: "MOST_PLAYED_FACTION",
      faction: top.faction,
      events: top.events,
      share: eventsPlayed === 0 ? 0 : top.events / eventsPlayed,
    });
  }

  if (factions.length > 1) {
    cards.push({
      key: "FACTIONS",
      factions: factions.map((f) => {
        const factionRank = factionRanks.get(f.faction.code);
        return {
          faction: f.faction,
          events: f.events,
          ...(f.bestPlace !== undefined ? { bestPlace: f.bestPlace } : {}),
          ...(factionRank !== undefined ? { factionRank } : {}),
        };
      }),
    });
  }

  const venues = new Map<
    number,
    { name: string; town: string; events: number; regionId: number | null; location: LatLng | null }
  >();
  for (const r of results) {
    if (!r.venue) continue;
    const v = venues.get(r.venue.id) ?? {
      name: r.venue.name,
      town: r.venue.town,
      events: 0,
      regionId: r.venue.regionId,
      location: r.venue.location,
    };
    v.events += 1;
    venues.set(r.venue.id, v);
  }
  if (venues.size > 0) {
    const sorted = [...venues.values()].sort((a, b) => b.events - a.events);
    const areaSqMiles = hullAreaSqMiles(sorted.flatMap((v) => (v.location ? [v.location] : [])));
    cards.push({
      key: "VENUES",
      venues: sorted.map(({ name, town, events }) => ({ name, town, events })),
      regions: new Set(sorted.flatMap((v) => (v.regionId === null ? [] : [v.regionId]))).size,
      ...(areaSqMiles > 0 ? { areaSqMiles } : {}),
    });
  }

  const biggest = [...results].sort((a, b) => b.players - a.players)[0];
  if (biggest && eventsPlayed > 1) {
    cards.push({ key: "BIGGEST_EVENT", event: toEvent(biggest) });
  }

  // Podiums only earns its own card when it says more than the wins card would.
  if (podiums.length > wins.length) {
    // Golds first, bronzes last; within a medal Nationals, then GTs, then events.
    // The sort is stable, so ties keep their date order.
    const byMedal = [...podiums].sort(
      (a, b) => a.place! - b.place! || tierRank(a.tier) - tierRank(b.tier),
    );
    cards.push({ key: "PODIUMS", events: byMedal.map(toEvent) });
  }

  if (wins.length > 0) {
    cards.push({ key: "EVENTS_WON", events: wins.map(toEvent) });
  }

  const last = rankings.at(-1);
  if (last) {
    const best = rankings.reduce((b, r) => (r.rank < b.rank ? r : b));
    cards.push({
      key: "RANKING",
      finalRank: last.rank,
      bestRank: best.rank,
      bestRankDate: best.date,
      totalPlayers: last.totalPlayers,
    });
  }

  if (input.mastersInvitation) {
    const { accepted, invited } = input.mastersInvitation;
    cards.push({ key: "MASTERS_INVITATION", invited, accepted });
  }

  const { team } = input;
  if (team) {
    cards.push({
      key: "TEAM",
      team: toTeam(team),
      isCaptain: team.isCaptain,
      members: team.members,
      ...(team.ranking
        ? { rank: team.ranking.rank, totalTeams: team.ranking.totalTeams, points: team.ranking.points }
        : {}),
    });
    if (team.topRegions.length > 0) {
      cards.push({ key: "TEAM_REGIONS", team: toTeam(team), regions: team.topRegions });
    }
  }

  if (input.paintingChallenge) {
    const { entry, months } = input.paintingChallenge;
    cards.push({
      key: "PAINTING_CHALLENGE",
      pledge: { name: pledgeName(entry.pledgeSs), ss: entry.pledgeSs },
      paintedSs: entry.paintedSs,
      ssPerMonth: Math.round((entry.paintedSs / months) * 10) / 10,
    });
  }

  if (paintings.length > 0) {
    const awards = paintings.map(
      (p): PaintingAward => ({
        event: { id: p.eventId, name: p.eventName },
        category: p.category,
        position: p.position,
        ...(p.model ? { model: p.model } : {}),
        ...(p.imageKey ? { paintingImageKey: p.imageKey } : {}),
      }),
    );
    // With several placings, a count first; then a card for each placing.
    // One placing needs no count — its own card says it all.
    if (awards.length > 1) cards.push({ key: "PAINTING", awards });
    for (const award of awards) cards.push({ key: "PAINTING_AWARD", award });
  }

  if (organised.length > 0) {
    cards.push({
      key: "ORGANISED",
      events: organised.map((o) => ({ id: o.eventId, name: o.eventName, date: o.date, players: o.players })),
      playersHosted: organised.reduce((sum, o) => sum + o.players, 0),
    });
  }

  if (achievements.length > 0) {
    cards.push({
      key: "ACHIEVEMENTS",
      achievements: achievements.map((a) => ({
        id: a.id,
        name: a.name,
        ...(a.imageKey ? { achievementImageKey: a.imageKey } : {}),
      })),
    });
  }

  if (paintingOnly) return cards;

  cards.push({
    key: "SUMMARY",
    playerName: player.name,
    eventsPlayed,
    gamesPlayed,
    wins: wins.length,
    podiums: podiums.length,
    paintingAwards: paintings.length,
    ...(input.paintingChallenge ? { paintedSs: input.paintingChallenge.entry.paintedSs } : {}),
    eventsOrganised: organised.length,
    venues: venues.size,
    ...(top ? { topFaction: top.faction } : {}),
    ...(last ? { finalRank: last.rank } : {}),
  });

  return cards;
}

/** Builds every player's deck from one fetch of the year's data. */
export function buildAllDecks(data: YearData): Map<number, Card[]> {
  const results = groupBy(data.results, (r) => r.playerId);
  const paintings = groupBy(data.paintings, (r) => r.playerId);
  const organised = groupBy(data.organised, (r) => r.playerId);
  const rankings = groupBy(data.rankings, (r) => r.playerId);
  const achievements = groupBy(data.achievements, (r) => r.playerId);
  const teams = new Map(data.teams.map((t) => [t.playerId, t]));
  const factionRanks = new Map<number, Map<string, number>>();
  for (const f of data.factionRanks) {
    const m = factionRanks.get(f.playerId) ?? new Map<string, number>();
    m.set(f.factionCode, f.rank);
    factionRanks.set(f.playerId, m);
  }

  const challengeEntries = new Map(data.paintingChallenge.map((e) => [e.playerId, e]));
  const invitations = new Map(data.mastersInvitations.map((i) => [i.playerId, i]));

  const eventCounts = [...results.values()].map((rs) => new Set(rs.map((r) => r.eventId)).size);

  const decks = new Map<number, Card[]>();
  for (const player of data.players) {
    const playerResults = results.get(player.id) ?? [];
    const challengeEntry = challengeEntries.get(player.id);
    const invitation = invitations.get(player.id);
    decks.set(
      player.id,
      buildCards({
        player,
        results: playerResults,
        paintings: paintings.get(player.id) ?? [],
        paintingChallenge: challengeEntry && { entry: challengeEntry, months: data.months },
        mastersInvitation: invitation && {
          accepted: invitation.accepted,
          invited: data.mastersInvitations.length,
        },
        organised: organised.get(player.id) ?? [],
        rankings: rankings.get(player.id) ?? [],
        factionRanks: factionRanks.get(player.id) ?? new Map(),
        achievements: achievements.get(player.id) ?? [],
        team: teams.get(player.id),
        percentile: percentileOf(new Set(playerResults.map((r) => r.eventId)).size, eventCounts),
      }),
    );
  }
  return decks;
}
