import { EmbedBuilder, type MessageCreateOptions } from "discord.js";
import { addMinutes } from "date-fns";
import { sql, type Kysely } from "kysely";
import type { DB } from "kysely-codegen";
import { getDiscordClient } from "../discord-client";
import { getSiteUrl } from "../site-url";
import { isSociableUkHours } from "./sociable-hours";

export const buriedUrl = (playerId: number, year: number) =>
  `${getSiteUrl()}/player/${playerId}/buried/${year}`;

/**
 * The DM: text with the link, plus an embed of the year's card back artwork
 * (when one is uploaded and ASSETS_URL is set). The link is wrapped in <> so
 * Discord doesn't add its own preview on top of the embed.
 */
export function buriedDmMessage(
  playerId: number,
  year: number,
  cardBackImageKey: string | null,
  prefix?: string,
): MessageCreateOptions {
  const url = buriedUrl(playerId, year);
  const content = [
    ...(prefix ? [prefix] : []),
    `# UK Malifaux ~~Wrapped~~ Buried ${year}`,
    `In a shameless copy of Spotify Wrapped, here are your Malifaux highlights from ${year}.`,
    `<${url}>`,
    `Even if it's a bit cringe, please share the link or screenshots with friends, randomers on social media, people who've drifted away from the community, or who might be interested in joining.`,
  ].join("\n\n");

  const assetsUrl = process.env.ASSETS_URL;
  if (!cardBackImageKey || !assetsUrl) return { content };

  const embed = new EmbedBuilder()
    .setTitle(`Malifaux Buried ${year}`)
    .setURL(url)
    .setImage(`${assetsUrl}/${cardBackImageKey}-w800.webp`);
  return { content, embeds: [embed] };
}

async function cardBackImageKey(
  db: Kysely<DB>,
  year: number,
): Promise<string | null> {
  const row = await db
    .selectFrom("buried_year")
    .where("year", "=", year)
    .select("card_back_image_key")
    .executeTakeFirst();
  return row?.card_back_image_key ?? null;
}

/**
 * DMs one random player who hasn't been DMed (or failed) yet. The player is
 * claimed (dm_sent_at set) before sending, so overlapping calls can never DM
 * the same person twice. A player Discord won't deliver to (DMs closed,
 * unknown user) is marked dm_failed_at and the next one is tried, so it
 * doesn't use up the slot. Any other error releases the claim and throws, so
 * the tick retries next minute rather than failing everyone during an outage.
 */
export async function sendNextBuriedDm(
  db: Kysely<DB>,
  year: number,
  now: Date = new Date(),
): Promise<"sent" | "none-left"> {
  // Outside the per-player try: if Discord itself is down this throws, and
  // nobody gets marked failed.
  const discordClient = await getDiscordClient();
  const imageKey = await cardBackImageKey(db, year);
  for (;;) {
    const claimed = await db
      .updateTable("buried_player")
      .set({ dm_sent_at: now })
      .where("year", "=", year)
      .where("player_id", "=", (eb) =>
        eb
          .selectFrom("buried_player as bp")
          .innerJoin("player", "player.id", "bp.player_id")
          .where("bp.year", "=", year)
          .where("bp.dm_sent_at", "is", null)
          .where("bp.dm_failed_at", "is", null)
          .where("player.discord_id", "is not", null)
          .select("bp.player_id")
          .orderBy(sql`random()`)
          .limit(1),
      )
      .where("dm_sent_at", "is", null)
      .where("dm_failed_at", "is", null)
      .returning("player_id")
      .executeTakeFirst();
    if (!claimed) return "none-left";
    const id = claimed.player_id;

    try {
      const player = await db
        .selectFrom("player")
        .where("id", "=", id)
        .select("discord_id")
        .executeTakeFirstOrThrow();
      if (!player.discord_id) throw new PlayerUndeliverable("Discord account unlinked");
      const user = await discordClient.users.fetch(player.discord_id);
      await user.send(buriedDmMessage(id, year, imageKey));
    } catch (err) {
      const undeliverable = isUndeliverable(err);
      console.error(
        `Buried ${year} drip: failed to DM player ${id}${undeliverable ? "" : " (will retry)"}:`,
        err,
      );
      // Undeliverable to this player (DMs closed, unknown user): mark and move
      // on. Anything else (network, Discord outage): release the claim and
      // let the tick retry next minute, so an outage can't fail everyone.
      await db
        .updateTable("buried_player")
        .set({ dm_sent_at: null, ...(undeliverable ? { dm_failed_at: now } : {}) })
        .where("player_id", "=", id)
        .where("year", "=", year)
        .execute();
      if (!undeliverable) throw err;
      continue;
    }
    console.log(`Buried ${year} drip: DMed player ${id}, ${await pendingCount(db, year)} left`);
    return "sent";
  }
}

class PlayerUndeliverable extends Error {}

/**
 * A Discord API 4xx (e.g. 50007 cannot send messages to this user, 10013
 * unknown user) is about this player; 429s are retried by discord.js itself.
 */
function isUndeliverable(err: unknown): boolean {
  if (err instanceof PlayerUndeliverable) return true;
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 429;
}

async function pendingCount(db: Kysely<DB>, year: number): Promise<number> {
  const row = await db
    .selectFrom("buried_player")
    .innerJoin("player", "player.id", "buried_player.player_id")
    .where("buried_player.year", "=", year)
    .where("buried_player.dm_sent_at", "is", null)
    .where("buried_player.dm_failed_at", "is", null)
    .where("player.discord_id", "is not", null)
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

/** Start of the minute: the cron fires on the minute, so the next slot lines up with a tick. */
const startOfMinute = (date: Date) => {
  const d = new Date(date);
  d.setSeconds(0, 0);
  return d;
};

let ticking = false;

/**
 * One minute's work for every running drip: for each published year whose
 * dm_next_at has come, DM one player and push dm_next_at on by the interval;
 * when nobody's left, end the drip. Only 08:00–22:00 UK. After downtime it
 * sends one DM, not a backlog. Skips if the previous tick is still running.
 */
export async function runBuriedDripTick(
  db: Kysely<DB>,
  now: Date = new Date(),
): Promise<void> {
  if (ticking) return;
  if (!isSociableUkHours(now)) return;
  ticking = true;
  try {
    const due = await db
      .selectFrom("buried_year")
      .where("dm_interval_minutes", "is not", null)
      .where("dm_next_at", "<=", now)
      .where("published_at", "is not", null)
      .select(["year", "dm_interval_minutes"])
      .orderBy("year")
      .execute();

    for (const { year, dm_interval_minutes } of due) {
      try {
        const result = await sendNextBuriedDm(db, year, now);
        if (result === "sent") {
          await db
            .updateTable("buried_year")
            .set({ dm_next_at: addMinutes(startOfMinute(now), dm_interval_minutes!) })
            .where("year", "=", year)
            .execute();
        } else {
          console.log(`Buried ${year} drip: everyone DMed, stopping`);
          await db
            .updateTable("buried_year")
            .set({ dm_interval_minutes: null, dm_next_at: null })
            .where("year", "=", year)
            .execute();
        }
      } catch (err) {
        console.error(`Buried ${year} drip tick failed:`, err);
      }
    }
  } finally {
    ticking = false;
  }
}

/** Sends a Discord user their own link (or a note that they have no deck), without marking anything sent. */
export async function sendBuriedTestDm(
  db: Kysely<DB>,
  year: number,
  discordUserId: string,
): Promise<{ playerId: number | null }> {
  const row = await db
    .selectFrom("buried_player")
    .innerJoin("player", "player.id", "buried_player.player_id")
    .where("buried_player.year", "=", year)
    .where("player.discord_id", "=", discordUserId)
    .select("player.id")
    .executeTakeFirst();

  const imageKey = await cardBackImageKey(db, year);
  const discordClient = await getDiscordClient();
  const user = await discordClient.users.fetch(discordUserId);
  await user.send(
    row
      ? buriedDmMessage(
          row.id,
          year,
          imageKey,
          `-# Test DM — this is what players will get.`,
        )
      : buriedDmMessage(
          0,
          year,
          imageKey,
          `-# Test DM — you don't have a Buried ${year} deck (no linked player with results or events organised), so here's the shape only.`,
        ),
  );
  return { playerId: row?.id ?? null };
}
