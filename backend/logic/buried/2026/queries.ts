import { sql, type Kysely } from "kysely";
import type { DB } from "kysely-codegen";
import { FACTION_RANKING_TYPE, RankingType } from "../../fixtures";
import type { BuriedWindow } from "../types";
import type { BuriedFaction } from "./cards";


export interface ResultRow {
  playerId: number;
  eventId: number;
  eventName: string;
  date: string;
  players: number;
  place: number | null;
  rounds: number;
  /** tier.code: EVENT, GT or NATIONALS */
  tier: string;
  faction: BuriedFaction;
  venue: {
    id: number;
    name: string;
    town: string;
    regionId: number | null;
    /** WGS84, from venue.geom; null if the venue was never geocoded. */
    location: { lat: number; lng: number } | null;
  } | null;
}

export interface PaintingRow {
  playerId: number;
  eventId: number;
  eventName: string;
  category: string;
  position: number;
  model: string | null;
  imageKey: string | null;
}

export interface PaintingChallengeRow {
  playerId: number;
  pledgeSs: number;
  paintedSs: number;
}

export interface MastersInvitationRow {
  playerId: number;
  accepted: boolean;
}

export interface OrganisedRow {
  playerId: number;
  eventId: number;
  eventName: string;
  date: string;
  players: number;
}

export interface RankingRow {
  playerId: number;
  rank: number;
  date: string;
  totalPlayers: number;
}

export interface FactionRankRow {
  playerId: number;
  factionCode: string;
  rank: number;
}

export interface AchievementRow {
  playerId: number;
  id: string;
  name: string;
  imageKey: string | null;
}

/** A player's current team, with what its cards need. */
export interface TeamRow {
  playerId: number;
  teamId: number;
  name: string;
  brandColour: string | null;
  imageKey: string | null;
  isCaptain: boolean;
  members: number;
  ranking: { rank: number; totalTeams: number; points: number } | null;
  /** Regions the team led on points in the window, most points first. */
  topRegions: { name: string; points: number }[];
}

export interface PlayerRow {
  id: number;
  name: string;
  discordId: string | null;
}

/** Everything the 2026 cards are built from, for every player at once. */
export interface YearData {
  players: PlayerRow[];
  results: ResultRow[];
  paintings: PaintingRow[];
  paintingChallenge: PaintingChallengeRow[];
  /** Whole months in the window (11 for 1 January to a 1 December cutoff). */
  months: number;
  /** Everyone invited to Masters on the back of this year's results. */
  mastersInvitations: MastersInvitationRow[];
  organised: OrganisedRow[];
  rankings: RankingRow[];
  factionRanks: FactionRankRow[];
  achievements: AchievementRow[];
  teams: TeamRow[];
}

/** Whole calendar months from one yyyy-MM-dd to another, at least 1. */
export function monthsBetween(start: string, end: string): number {
  const [sy, sm] = start.split("-").map(Number) as [number, number];
  const [ey, em] = end.split("-").map(Number) as [number, number];
  return Math.max(1, (ey - sy) * 12 + (em - sm));
}

const ymd = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

export async function fetchYearData(db: Kysely<DB>, window: BuriedWindow): Promise<YearData> {
  const { start, end } = window;

  const inWindow = <T extends "tourney.date">(col: T) =>
    sql<boolean>`${sql.ref(col)} >= ${start}::date AND ${sql.ref(col)} < ${end}::date`;

  const [results, paintings, organised, rankings, factionRanks, achievements] =
    await Promise.all([
      db
        .selectFrom("result")
        .innerJoin("player_identity", "player_identity.id", "result.player_identity_id")
        .innerJoin("tourney", "tourney.id", "result.tourney_id")
        .innerJoin("faction", "faction.name_code", "result.faction_code")
        .leftJoin("venue", "venue.id", "tourney.venue_id")
        .where("player_identity.player_id", "is not", null)
        .where("player_identity.is_ignored", "=", false)
        .where(inWindow("tourney.date"))
        .select([
          "player_identity.player_id as playerId",
          "tourney.id as eventId",
          "tourney.name as eventName",
          ymd("tourney.date").as("date"),
          "tourney.number_of_players as players",
          "result.place",
          "result.rounds_played as rounds",
          sql<string>`coalesce(${sql.ref("tourney.tier_code")}, 'EVENT')`.as("tier"),
          "faction.name_code as factionCode",
          "faction.name as factionName",
          "faction.hex_code as factionHex",
          "venue.id as venueId",
          "venue.name as venueName",
          "venue.town as venueTown",
          "venue.region_id as regionId",
          sql<number | null>`ST_Y(${sql.ref("venue.geom")})`.as("venueLat"),
          sql<number | null>`ST_X(${sql.ref("venue.geom")})`.as("venueLng"),
        ])
        .orderBy("tourney.date")
        .orderBy("tourney.id")
        .execute(),
      db
        .selectFrom("painting_winner")
        .innerJoin("painting_category", "painting_category.id", "painting_winner.category_id")
        .innerJoin("tourney", "tourney.id", "painting_category.tourney_id")
        .innerJoin("player_identity", "player_identity.id", "painting_winner.player_identity_id")
        .where("player_identity.player_id", "is not", null)
        .where("player_identity.is_ignored", "=", false)
        .where(inWindow("tourney.date"))
        .select([
          "player_identity.player_id as playerId",
          "tourney.id as eventId",
          "tourney.name as eventName",
          "painting_category.name as category",
          "painting_winner.position",
          "painting_winner.model",
          "painting_winner.image_key as imageKey",
        ])
        .orderBy("tourney.date")
        .orderBy("painting_winner.position")
        .execute(),
      db
        .selectFrom("tourney_organiser")
        .innerJoin("tourney", "tourney.id", "tourney_organiser.tourney_id")
        .innerJoin("player", "player.discord_id", "tourney_organiser.discord_user_id")
        .where(inWindow("tourney.date"))
        .select([
          "player.id as playerId",
          "tourney.id as eventId",
          "tourney.name as eventName",
          ymd("tourney.date").as("date"),
          "tourney.number_of_players as players",
        ])
        .orderBy("tourney.date")
        .execute(),
      db
        .selectFrom("ranking_snapshot")
        .innerJoin("ranking_snapshot_batch", "ranking_snapshot_batch.id", "ranking_snapshot.batch_id")
        .where("ranking_snapshot_batch.type_code", "=", RankingType.ROLLING_YEAR)
        .where("ranking_snapshot_batch.created_at", ">=", sql<Date>`${start}::date`)
        .where("ranking_snapshot_batch.created_at", "<", sql<Date>`${end}::date`)
        .select([
          "ranking_snapshot.player_id as playerId",
          "ranking_snapshot.rank",
          ymd("ranking_snapshot_batch.created_at").as("date"),
          sql<number>`count(*) over (partition by ranking_snapshot.batch_id)::int`.as("totalPlayers"),
        ])
        .orderBy("ranking_snapshot_batch.created_at")
        .execute(),
      // Rank in each faction's "Best X" ranking, from the last batch before the cutoff.
      db
        .with("last_batch", (qb) =>
          qb
            .selectFrom("ranking_snapshot_batch")
            .where("type_code", "in", Object.values(FACTION_RANKING_TYPE))
            .where("created_at", ">=", sql<Date>`${start}::date`)
            .where("created_at", "<", sql<Date>`${end}::date`)
            .distinctOn("type_code")
            .select(["id", "type_code"])
            .orderBy("type_code")
            .orderBy("created_at", "desc"),
        )
        .selectFrom("ranking_snapshot")
        .innerJoin("last_batch", "last_batch.id", "ranking_snapshot.batch_id")
        .select([
          "ranking_snapshot.player_id as playerId",
          "last_batch.type_code as typeCode",
          "ranking_snapshot.rank",
        ])
        .execute(),
      db
        .selectFrom("player_achievement")
        .innerJoin("achievement", "achievement.id", "player_achievement.achievement_id")
        .where("player_achievement.achieved_on", ">=", sql<Date>`${start}::date`)
        .where("player_achievement.achieved_on", "<", sql<Date>`${end}::date`)
        .select([
          "player_achievement.player_id as playerId",
          "achievement.id",
          "achievement.name",
          "achievement.image_key as imageKey",
        ])
        .orderBy("player_achievement.achieved_on")
        .orderBy("achievement.display_order")
        .execute(),
    ]);

  const teams = await fetchTeams(db, window);

  const paintingChallenge = await db
    .selectFrom("painting_challenge")
    .where("year", "=", Number(start.slice(0, 4)))
    .select(["player_id as playerId", "pledge_ss as pledgeSs", "painted_ss as paintedSs"])
    .execute();

  const mastersInvitations = await db
    .selectFrom("masters_invitation")
    .where("year", "=", Number(start.slice(0, 4)))
    .select(["player_id as playerId", "accepted"])
    .execute();

  // A deck for everyone who played, organised, or painted in the challenge.
  const playerIds = new Set<number>([
    ...results.map((r) => r.playerId!),
    ...organised.map((o) => o.playerId),
    ...paintingChallenge.filter((e) => e.paintedSs > 0).map((e) => e.playerId),
  ]);
  const players =
    playerIds.size === 0
      ? []
      : await db
          .selectFrom("player")
          .where("id", "in", [...playerIds])
          .select(["id", "name", "discord_id as discordId"])
          .orderBy("id")
          .execute();

  const factionByRankingType = new Map(
    Object.entries(FACTION_RANKING_TYPE).map(([faction, type]) => [type as string, faction]),
  );

  return {
    players,
    results: results.map((r) => ({
      playerId: r.playerId!,
      eventId: r.eventId,
      eventName: r.eventName,
      date: r.date,
      players: r.players,
      place: r.place,
      rounds: r.rounds,
      tier: r.tier,
      faction: { code: r.factionCode, name: r.factionName, hexCode: r.factionHex },
      venue:
        r.venueId === null
          ? null
          : {
              id: r.venueId,
              name: (r.venueName ?? r.venueTown!).trim(),
              town: r.venueTown!.trim(),
              regionId: r.regionId,
              location: r.venueLat === null || r.venueLng === null ? null : { lat: r.venueLat, lng: r.venueLng },
            },
    })),
    paintings: paintings.map((p) => ({ ...p, playerId: p.playerId! })),
    paintingChallenge,
    months: monthsBetween(start, end),
    mastersInvitations,
    organised,
    rankings,
    factionRanks: factionRanks.flatMap((f) => {
      const factionCode = factionByRankingType.get(f.typeCode);
      return factionCode ? [{ playerId: f.playerId, factionCode, rank: f.rank }] : [];
    }),
    achievements,
    teams: teams.filter((t) => playerIds.has(t.playerId)),
  };
}

/**
 * Every current membership, with the team's size, its last rolling-year rank
 * before the cutoff, and the regions it led. Region points follow the site's
 * team regions map: a result counts for a team if the player was a member on
 * the event date, and an event reaches a region through its venue.
 */
async function fetchTeams(db: Kysely<DB>, { start, end }: BuriedWindow): Promise<TeamRow[]> {
  const [memberships, rankings, regionPoints] = await Promise.all([
    db
      .selectFrom("membership")
      .innerJoin("team", "team.id", "membership.team_id")
      .where("membership.left_date", "is", null)
      .where("membership.player_id", "is not", null)
      .select([
        "membership.player_id as playerId",
        "team.id as teamId",
        "team.name",
        "team.brand_colour as brandColour",
        "team.image_key as imageKey",
        "membership.is_captain as isCaptain",
        sql<number>`count(*) over (partition by ${sql.ref("team.id")})::int`.as("members"),
      ])
      .orderBy("membership.join_date", "desc")
      .execute(),
    db
      .with("last_batch", (qb) =>
        qb
          .selectFrom("team_ranking_snapshot_batch")
          .where("type_code", "=", RankingType.ROLLING_YEAR)
          .where("created_at", ">=", sql<Date>`${start}::date`)
          .where("created_at", "<", sql<Date>`${end}::date`)
          .select("id")
          .orderBy("created_at", "desc")
          .limit(1),
      )
      .selectFrom("team_ranking_snapshot")
      .innerJoin("last_batch", "last_batch.id", "team_ranking_snapshot.batch_id")
      .select([
        "team_ranking_snapshot.team_id as teamId",
        "team_ranking_snapshot.rank",
        "team_ranking_snapshot.total_points as points",
        sql<number>`count(*) over ()::int`.as("totalTeams"),
      ])
      .execute(),
    db
      .selectFrom("result")
      .innerJoin("tourney", "tourney.id", "result.tourney_id")
      .innerJoin("venue", "venue.id", "tourney.venue_id")
      .innerJoin("region", "region.id", "venue.region_id")
      .innerJoin("player_identity", "player_identity.id", "result.player_identity_id")
      .innerJoin("membership", "membership.player_id", "player_identity.player_id")
      .where(sql<boolean>`${sql.ref("tourney.date")} >= ${start}::date AND ${sql.ref("tourney.date")} < ${end}::date`)
      .where((eb) => eb("tourney.date", ">=", eb.ref("membership.join_date")))
      .where((eb) =>
        eb.or([eb("membership.left_date", "is", null), eb("tourney.date", "<", eb.ref("membership.left_date"))]),
      )
      .select([
        "region.postcodes_api_name as region",
        "membership.team_id as teamId",
        sql<number>`sum(${sql.ref("result.points")})`.as("points"),
      ])
      .groupBy(["region.postcodes_api_name", "membership.team_id"])
      .having(sql<boolean>`sum(${sql.ref("result.points")}) > 0`)
      .execute(),
  ]);

  const rankingByTeam = new Map(rankings.map((r) => [r.teamId, r]));

  // Leaders per region; a tie for the top leaves every tied team on top.
  const best = new Map<string, number>();
  for (const r of regionPoints) best.set(r.region, Math.max(best.get(r.region) ?? 0, Number(r.points)));
  const topRegions = new Map<number, { name: string; points: number }[]>();
  for (const r of regionPoints) {
    const points = Number(r.points);
    if (r.teamId === null || points < best.get(r.region)!) continue;
    topRegions.set(r.teamId, [...(topRegions.get(r.teamId) ?? []), { name: r.region, points }]);
  }

  // Newest membership first, so a player somehow in two teams gets the latest.
  const seen = new Set<number>();
  return memberships.flatMap((m) => {
    if (seen.has(m.playerId!)) return [];
    seen.add(m.playerId!);
    const ranking = rankingByTeam.get(m.teamId);
    return [
      {
        playerId: m.playerId!,
        teamId: m.teamId,
        name: m.name,
        brandColour: m.brandColour,
        imageKey: m.imageKey,
        isCaptain: m.isCaptain,
        members: m.members,
        ranking: ranking ? { rank: ranking.rank, totalTeams: ranking.totalTeams, points: ranking.points } : null,
        topRegions: (topRegions.get(m.teamId) ?? []).sort((a, b) => b.points - a.points),
      },
    ];
  });
}
