import { addDays, format, subMonths } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { dbClient } from "../../db-client";
import { addTestDataToDb } from "../test-helpers/add-test-data-to-db";

vi.mock("../discord-client", () => ({
  getDiscordClient: vi.fn(),
  UK_MALIFAUX_SERVER_ID: "guild-id",
}));

import { cardSchema } from "../buried/2026/cards";
import { generateBuried } from "../buried";
import { runBuriedDripTick, sendBuriedTestDm, sendNextBuriedDm } from "../buried/send-dms";
import { getDiscordClient } from "../discord-client";

const ALICE = 10001;
const BOB = 10002;
const EVE = 10005;
const YEAR = 2026;

// The shared fixtures are dated relative to today (1-3 months ago, plus one 13
// months ago), so the window is too.
const window = {
  start: format(subMonths(new Date(), 6), "yyyy-MM-dd"),
  end: format(addDays(new Date(), 1), "yyyy-MM-dd"),
};

const DISCORD_ALICE = "test-buried-discord-alice";
const DISCORD_BOB = "test-buried-discord-bob";

async function linkDiscordUser(playerId: number, discordUserId: string) {
  await dbClient
    .insertInto("discord_user")
    .values({ discord_user_id: discordUserId, discord_username: discordUserId })
    .onConflict((oc) => oc.doNothing())
    .execute();
  await dbClient.updateTable("player").set({ discord_id: discordUserId }).where("id", "=", playerId).execute();
}

const TEAM_NAME = "test-buried-team";

beforeEach(async () => {
  await dbClient.deleteFrom("buried_player").execute();
  await dbClient
    .updateTable("buried_year")
    .set({ card_back_image_key: null, published_at: null, dm_interval_minutes: null, dm_next_at: null })
    .where("year", "=", YEAR)
    .execute();
  vi.unstubAllEnvs();
  // Memberships hold players, which addTestDataToDb deletes.
  await dbClient.deleteFrom("team_ranking_snapshot").execute();
  await dbClient.deleteFrom("team_ranking_snapshot_batch").execute();
  await dbClient.deleteFrom("membership").execute();
  await dbClient.deleteFrom("team").where("name", "=", TEAM_NAME).execute();
  await addTestDataToDb(dbClient);
  await dbClient.deleteFrom("discord_user").where("discord_user_id", "like", "test-buried-%").execute();
});

const deckOf = async (playerId: number) =>
  dbClient
    .selectFrom("buried_player")
    .where("player_id", "=", playerId)
    .where("year", "=", YEAR)
    .selectAll()
    .executeTakeFirstOrThrow();

describe("generateBuried", () => {
  test("creates a schema-valid deck for every player in the window", async () => {
    const result = await generateBuried(dbClient, YEAR, { window });
    expect(result.players).toBe(5);

    const alice = await deckOf(ALICE);
    const cards = alice.cards as { key: string; events?: { name: string }[] }[];
    expect(cards[0]!.key).toBe("INTRO");
    expect(cards.at(-1)!.key).toBe("SUMMARY");
    for (const card of cards) expect(cardSchema.safeParse(card).success).toBe(true);

    // Alice also won tourney 4, but that's 13 months ago — outside the window.
    const won = cards.find((c) => c.key === "EVENTS_WON")!;
    expect(won.events!.map((e) => e.name)).toEqual(["Tourney 1"]);
  });

  test("Bob's wins and podiums come from in-window events only", async () => {
    await generateBuried(dbClient, YEAR, { window });
    const cards = (await deckOf(BOB)).cards as { key: string; events?: { name: string; place?: number }[] }[];
    const won = cards.find((c) => c.key === "EVENTS_WON")!;
    expect(won.events!.map((e) => e.name)).toEqual(["Tourney 2 (masters)"]);
    const podiums = cards.find((c) => c.key === "PODIUMS")!;
    expect(podiums.events!.map((e) => e.place)).toEqual([1, 2, 3]);
  });

  test("team cards for current members only: captaincy, size, rank and regions led", async () => {
    const team = await dbClient
      .insertInto("team")
      .values({ name: TEAM_NAME, brand_colour: "#123456" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await dbClient
      .insertInto("membership")
      .values([
        { player_id: ALICE, team_id: team.id, join_date: "2020-01-01" as any, is_captain: true },
        { player_id: BOB, team_id: team.id, join_date: "2020-01-01" as any },
        { player_id: EVE, team_id: team.id, join_date: "2020-01-01" as any, left_date: "2021-01-01" as any },
      ])
      .execute();
    const batch = await dbClient
      .insertInto("team_ranking_snapshot_batch")
      .values({ type_code: "ROLLING_YEAR" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await dbClient
      .insertInto("team_ranking_snapshot")
      .values({ batch_id: batch.id, team_id: team.id, rank: 1, total_points: 123.5 })
      .execute();

    await generateBuried(dbClient, YEAR, { window });

    type TeamCard = { key: string; isCaptain?: boolean; members?: number; rank?: number; points?: number; regions?: { name: string }[] };
    const cardsOf = async (id: number) => (await deckOf(id)).cards as TeamCard[];
    const alice = await cardsOf(ALICE);
    expect(alice.find((c) => c.key === "TEAM")).toEqual({
      key: "TEAM",
      team: { id: team.id, name: TEAM_NAME, brandColour: "#123456" },
      isCaptain: true,
      members: 2,
      rank: 1,
      totalTeams: 1,
      points: 123.5,
    });
    // The only team, so it leads everywhere its members scored in the window.
    const regions = alice.find((c) => c.key === "TEAM_REGIONS")!.regions!.map((r) => r.name);
    expect(regions.sort()).toEqual(["London", "North West"]);
    for (const card of alice) expect(cardSchema.safeParse(card).success, card.key).toBe(true);

    expect((await cardsOf(BOB)).find((c) => c.key === "TEAM")!.isCaptain).toBe(false);
    // Eve left, so no team cards.
    expect((await cardsOf(EVE)).some((c) => c.key.startsWith("TEAM"))).toBe(false);
  });

  test("regenerating keeps dm_sent_at and removes decks that no longer qualify", async () => {
    await generateBuried(dbClient, YEAR, { window });
    const sentAt = new Date("2026-12-02T10:00:00Z");
    await dbClient.updateTable("buried_player").set({ dm_sent_at: sentAt }).where("player_id", "=", ALICE).execute();

    // Eve's only in-window result goes away.
    await dbClient
      .deleteFrom("result")
      .where("player_identity_id", "in", dbClient.selectFrom("player_identity").select("id").where("player_id", "=", EVE))
      .where("tourney_id", "=", 2)
      .execute();

    const result = await generateBuried(dbClient, YEAR, { window });
    expect(result.removed).toBe(1);
    expect((await deckOf(ALICE)).dm_sent_at).toEqual(sentAt);
    expect(
      await dbClient.selectFrom("buried_player").where("player_id", "=", EVE).selectAll().executeTakeFirst(),
    ).toBeUndefined();
  });

  test("organisers without results get a deck", async () => {
    await dbClient.deleteFrom("result").where("player_identity_id", "in", dbClient.selectFrom("player_identity").select("id").where("player_id", "=", BOB)).execute();
    await linkDiscordUser(BOB, DISCORD_BOB);
    await dbClient.insertInto("tourney_organiser").values({ tourney_id: 1, discord_user_id: DISCORD_BOB }).execute();

    await generateBuried(dbClient, YEAR, { window });
    const keys = ((await deckOf(BOB)).cards as { key: string }[]).map((c) => c.key);
    expect(keys).toEqual(["INTRO", "ORGANISED", "SUMMARY"]);
  });

  test("throws for a year with no generator", async () => {
    await expect(generateBuried(dbClient, 1999, { window })).rejects.toThrow("No Buried generator");
  });
});

type Sent = { discordId: string; message: { content: string; embeds?: unknown[] } };

/**
 * Mocks Discord. `undeliverable` ids throw a Discord API 403 (DMs closed);
 * `outage` ids throw a plain network error.
 */
const mockDiscord = (opts: { undeliverable?: string[]; outage?: string[] } = {}) => {
  const sent: Sent[] = [];
  const fetch = vi.fn(async (discordId: string) => {
    if (opts.outage?.includes(discordId)) throw new Error("ECONNRESET");
    return {
      send: vi.fn(async (message: Sent["message"]) => {
        if (opts.undeliverable?.includes(discordId)) {
          throw Object.assign(new Error("Cannot send messages to this user"), { status: 403, code: 50007 });
        }
        sent.push({ discordId, message });
        return {};
      }),
    };
  });
  vi.mocked(getDiscordClient).mockResolvedValue({ users: { fetch } } as never);
  return { sent, fetch };
};

/** Every generated deck's player gets a linked Discord account; returns their Discord ids. */
async function linkEveryone(): Promise<string[]> {
  const rows = await dbClient.selectFrom("buried_player").where("year", "=", YEAR).select("player_id").execute();
  const ids: string[] = [];
  for (const { player_id } of rows) {
    const discordId = `test-buried-discord-${player_id}`;
    await linkDiscordUser(player_id, discordId);
    ids.push(discordId);
  }
  return ids;
}

const yearRow = () =>
  dbClient.selectFrom("buried_year").where("year", "=", YEAR).selectAll().executeTakeFirstOrThrow();

const startDrip = (intervalMinutes: number, nextAt: Date) =>
  dbClient
    .updateTable("buried_year")
    .set({ published_at: new Date(), dm_interval_minutes: intervalMinutes, dm_next_at: nextAt })
    .where("year", "=", YEAR)
    .execute();

/** Runs the tick once a minute from `from` up to (not including) `to`; returns the time of each DM. */
async function runTicks(from: Date, to: Date, sent: Sent[]): Promise<{ at: string; discordId: string }[]> {
  const log: { at: string; discordId: string }[] = [];
  for (let t = from.getTime(); t < to.getTime(); t += 60_000) {
    const before = sent.length;
    await runBuriedDripTick(dbClient, new Date(t));
    for (const s of sent.slice(before)) log.push({ at: new Date(t).toISOString(), discordId: s.discordId });
  }
  return log;
}

describe("sendNextBuriedDm", () => {
  test("DMs exactly one linked player, the same message as the test DM minus its prefix", async () => {
    vi.stubEnv("ASSETS_URL", "https://assets.example");
    await dbClient.updateTable("buried_year").set({ card_back_image_key: "buried/back" }).where("year", "=", YEAR).execute();
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });

    const { sent } = mockDiscord();
    const now = new Date("2026-12-19T12:00:00Z");
    expect(await sendNextBuriedDm(dbClient, YEAR, now)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.discordId).toBe(DISCORD_ALICE);
    expect((await deckOf(ALICE)).dm_sent_at).toEqual(now);

    const test = mockDiscord();
    await sendBuriedTestDm(dbClient, YEAR, DISCORD_ALICE);
    const testMessage = test.sent[0]!.message;
    expect(sent[0]!.message.content).toBe(testMessage.content.replace(/^-# Test DM.*\n\n/, ""));
    expect(sent[0]!.message.content).toContain(`<https://site.example/player/${ALICE}/buried/${YEAR}>`);
    expect(sent[0]!.message.embeds).toHaveLength(1);
    expect(sent[0]!.message.embeds).toEqual(testMessage.embeds);
  });

  test("skips unlinked, already sent and already failed players", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await linkDiscordUser(BOB, DISCORD_BOB);
    await linkDiscordUser(EVE, "test-buried-discord-eve");
    await dbClient.updateTable("buried_player").set({ dm_sent_at: new Date() }).where("player_id", "=", ALICE).execute();
    await dbClient.updateTable("buried_player").set({ dm_failed_at: new Date() }).where("player_id", "=", BOB).execute();

    const { sent, fetch } = mockDiscord();
    expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("sent");
    expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("none-left");
    expect(fetch).toHaveBeenCalledExactlyOnceWith("test-buried-discord-eve");
    expect(sent.map((s) => s.discordId)).toEqual(["test-buried-discord-eve"]);
  });

  test("an undeliverable player is marked failed and the next one gets the slot", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await linkDiscordUser(BOB, DISCORD_BOB);
    await generateBuried(dbClient, YEAR, { window });

    // Whichever of the two is picked first, one call DMs Alice.
    const { sent } = mockDiscord({ undeliverable: [DISCORD_BOB] });
    expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("sent");
    expect(sent.map((s) => s.discordId)).toEqual([DISCORD_ALICE]);
    expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("none-left");

    const bob = await deckOf(BOB);
    expect(bob.dm_failed_at).not.toBeNull();
    expect(bob.dm_sent_at).toBeNull();
  });

  test("returns none-left when everyone left fails", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });
    const { sent } = mockDiscord({ undeliverable: [DISCORD_ALICE] });
    expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("none-left");
    expect(sent).toHaveLength(0);
  });

  test("a network error releases the claim and marks nobody failed", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });
    mockDiscord({ outage: [DISCORD_ALICE] });
    await expect(sendNextBuriedDm(dbClient, YEAR)).rejects.toThrow("ECONNRESET");
    const alice = await deckOf(ALICE);
    expect(alice.dm_sent_at).toBeNull();
    expect(alice.dm_failed_at).toBeNull();
  });

  test("Discord unavailable throws before anyone is claimed", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });
    vi.mocked(getDiscordClient).mockRejectedValue(new Error("login failed"));
    await expect(sendNextBuriedDm(dbClient, YEAR)).rejects.toThrow("login failed");
    expect((await deckOf(ALICE)).dm_sent_at).toBeNull();
    expect((await deckOf(ALICE)).dm_failed_at).toBeNull();
  });

  test("DMs every pending player exactly once, in some order", async () => {
    await generateBuried(dbClient, YEAR, { window });
    const ids = await linkEveryone();
    const { sent } = mockDiscord();
    for (let i = 0; i < ids.length; i++) expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("sent");
    expect(await sendNextBuriedDm(dbClient, YEAR)).toBe("none-left");
    expect(sent.map((s) => s.discordId).sort()).toEqual([...ids].sort());
  });
});

describe("runBuriedDripTick", () => {
  // 19 Dec 2026 is GMT, so UK time = UTC.
  const at = (time: string, day = 19) => new Date(`2026-12-${day}T${time}:00Z`);

  test("does nothing when no drip is running", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    await dbClient.updateTable("buried_year").set({ published_at: new Date() }).where("year", "=", YEAR).execute();
    const { sent } = mockDiscord();
    await runBuriedDripTick(dbClient, at("12:00"));
    expect(sent).toHaveLength(0);
  });

  test("does nothing for an unpublished year, or before it's due", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    const { sent } = mockDiscord();

    await startDrip(10, at("12:00"));
    await runBuriedDripTick(dbClient, at("11:59"));
    expect(sent).toHaveLength(0);

    await dbClient.updateTable("buried_year").set({ published_at: null }).where("year", "=", YEAR).execute();
    await runBuriedDripTick(dbClient, at("12:00"));
    expect(sent).toHaveLength(0);
  });

  test("never sends before 08:00 or from 22:00 UK time", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    const { sent } = mockDiscord();
    await startDrip(1, at("00:00"));
    await runBuriedDripTick(dbClient, at("07:59"));
    await runBuriedDripTick(dbClient, at("22:00"));
    await runBuriedDripTick(dbClient, at("23:59"));
    expect(sent).toHaveLength(0);
    await runBuriedDripTick(dbClient, at("08:00"));
    expect(sent).toHaveLength(1);
  });

  test("one DM when due, then the next slot is the minute plus the interval", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    const { sent } = mockDiscord();
    await startDrip(15, at("12:00"));
    await runBuriedDripTick(dbClient, new Date("2026-12-19T12:00:04.500Z"));
    expect(sent).toHaveLength(1);
    expect((await yearRow()).dm_next_at).toEqual(at("12:15"));
  });

  test("a whole day: one every 30 minutes from 08:00, then the drip ends itself", async () => {
    await generateBuried(dbClient, YEAR, { window });
    const ids = await linkEveryone();
    expect(ids).toHaveLength(5);
    const { sent } = mockDiscord();
    await startDrip(30, at("07:00"));

    const log = await runTicks(at("07:00"), at("23:00"), sent);
    expect(log.map((l) => l.at)).toEqual(
      ["08:00", "08:30", "09:00", "09:30", "10:00"].map((t) => at(t).toISOString()),
    );
    expect(log.map((l) => l.discordId).sort()).toEqual([...ids].sort());

    const row = await yearRow();
    expect(row.dm_interval_minutes).toBeNull();
    expect(row.dm_next_at).toBeNull();
  });

  test("pauses overnight and resumes at 08:00 without a catch-up burst", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    const { sent } = mockDiscord();
    await startDrip(60, at("21:30"));

    const log = await runTicks(at("21:00"), at("09:30", 20), sent);
    expect(log.map((l) => l.at)).toEqual([at("21:30"), at("08:00", 20), at("09:00", 20)].map((d) => d.toISOString()));
  });

  test("after downtime, sends one DM rather than a backlog", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    const { sent } = mockDiscord();
    await startDrip(30, at("03:00"));

    const log = await runTicks(at("12:00"), at("12:30"), sent);
    expect(log.map((l) => l.at)).toEqual([at("12:00").toISOString()]);
    expect((await yearRow()).dm_next_at).toEqual(at("12:30"));
  });

  test("an undeliverable player doesn't cost a slot and isn't retried", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await linkDiscordUser(BOB, DISCORD_BOB);
    await generateBuried(dbClient, YEAR, { window });
    const { sent, fetch } = mockDiscord({ undeliverable: [DISCORD_BOB] });
    await startDrip(10, at("12:00"));

    const log = await runTicks(at("12:00"), at("13:00"), sent);
    expect(log).toEqual([{ at: at("12:00").toISOString(), discordId: DISCORD_ALICE }]);
    expect(fetch.mock.calls.filter(([id]) => id === DISCORD_BOB)).toHaveLength(1);
    expect((await yearRow()).dm_interval_minutes).toBeNull();
  });

  test("a Discord outage sends nothing, fails nobody, and retries next minute", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });
    await startDrip(30, at("12:00"));

    vi.mocked(getDiscordClient).mockRejectedValue(new Error("login failed"));
    await runBuriedDripTick(dbClient, at("12:00"));
    mockDiscord({ outage: [DISCORD_ALICE] });
    await runBuriedDripTick(dbClient, at("12:01"));

    let row = await yearRow();
    expect(row.dm_interval_minutes).toBe(30);
    expect(row.dm_next_at).toEqual(at("12:00"));
    expect((await deckOf(ALICE)).dm_failed_at).toBeNull();

    const { sent } = mockDiscord();
    await runBuriedDripTick(dbClient, at("12:02"));
    expect(sent.map((s) => s.discordId)).toEqual([DISCORD_ALICE]);
    row = await yearRow();
    expect(row.dm_next_at).toEqual(at("12:32"));
  });

  test("each year's drip runs independently", async () => {
    const OTHER = 2025;
    await dbClient.deleteFrom("buried_year").where("year", "=", OTHER).execute();
    await dbClient
      .insertInto("buried_year")
      .values({ year: OTHER, cutoff_date: "2025-12-01", published_at: new Date(), dm_interval_minutes: 60, dm_next_at: at("12:00") })
      .execute();
    try {
      await linkDiscordUser(ALICE, DISCORD_ALICE);
      await linkDiscordUser(BOB, DISCORD_BOB);
      await generateBuried(dbClient, YEAR, { window });
      await dbClient.insertInto("buried_player").values({ player_id: BOB, year: OTHER, cards: "[]" }).execute();
      await startDrip(5, at("12:00"));

      const { sent } = mockDiscord();
      await runBuriedDripTick(dbClient, at("12:00"));
      // 2026 DMs one of Alice/Bob; 2025 DMs Bob.
      expect(sent).toHaveLength(2);
      expect(sent.some((s) => s.discordId === DISCORD_BOB && s.message.content.includes("Buried 2025"))).toBe(true);
      expect((await yearRow()).dm_next_at).toEqual(at("12:05"));
      const other = await dbClient.selectFrom("buried_year").where("year", "=", OTHER).selectAll().executeTakeFirstOrThrow();
      expect(other.dm_next_at).toEqual(at("13:00"));
    } finally {
      await dbClient.deleteFrom("buried_year").where("year", "=", OTHER).execute();
    }
  });

  test("a tick while the previous one is still sending does nothing", async () => {
    await generateBuried(dbClient, YEAR, { window });
    await linkEveryone();
    await startDrip(1, at("12:00"));

    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let sendStarted!: () => void;
    const started = new Promise<void>((r) => (sendStarted = r));
    const send = vi.fn(async () => {
      sendStarted();
      await gate;
      return {};
    });
    vi.mocked(getDiscordClient).mockResolvedValue({ users: { fetch: async () => ({ send }) } } as never);

    const first = runBuriedDripTick(dbClient, at("12:00"));
    await started;
    await runBuriedDripTick(dbClient, at("12:01"));
    expect(send).toHaveBeenCalledTimes(1);
    release();
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("sendBuriedTestDm", () => {
  const mockDiscord = () => {
    const send = vi.fn(async () => ({}));
    const fetch = vi.fn(async () => ({ send }));
    vi.mocked(getDiscordClient).mockResolvedValue({ users: { fetch } } as never);
    return { send, fetch };
  };

  test("test DM goes to the caller only and marks nothing sent", async () => {
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });
    const { fetch } = mockDiscord();

    expect(await sendBuriedTestDm(dbClient, YEAR, DISCORD_ALICE)).toEqual({ playerId: ALICE });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(DISCORD_ALICE);
    expect((await deckOf(ALICE)).dm_sent_at).toBeNull();
  });

  test("embeds the year's card back artwork when there is one", async () => {
    vi.stubEnv("ASSETS_URL", "https://assets.example");
    await dbClient.updateTable("buried_year").set({ card_back_image_key: "card-back" }).where("year", "=", YEAR).execute();
    await linkDiscordUser(ALICE, DISCORD_ALICE);
    await generateBuried(dbClient, YEAR, { window });
    const { send } = mockDiscord();

    await sendBuriedTestDm(dbClient, YEAR, DISCORD_ALICE);
    const [message] = send.mock.calls[0] as unknown as [{ embeds: { toJSON(): unknown }[] }];
    expect(message.embeds.map((e) => e.toJSON())).toEqual([
      expect.objectContaining({
        url: `https://site.example/player/${ALICE}/buried/${YEAR}`,
        image: { url: "https://assets.example/card-back-w800.webp" },
      }),
    ]);
  });
});
