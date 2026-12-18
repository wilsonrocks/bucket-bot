import { OpenAPIHono } from "@hono/zod-openapi";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { dbClient } from "../../../db-client";
import type { AppEnv } from "../../../hono-env";

vi.mock("../../../logic/discord-client.js", () => ({
  getDiscordClient: vi.fn(),
  RANKING_REPORTER_ROLE_ID: "reporter-role-id",
  ACHIEVEMENT_AIDE_ROLE_ID: "aide-role-id",
  UK_MALIFAUX_SERVER_ID: "guild-id",
}));
vi.mock("../../../logic/buried/send-dms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../logic/buried/send-dms")>()),
  sendBuriedTestDm: vi.fn().mockResolvedValue({ playerId: null }),
}));

import { getDiscordClient } from "../../../logic/discord-client.js";
import { runBuriedDripTick, sendBuriedTestDm } from "../../../logic/buried/send-dms";
import { addTestDataToDb } from "../../../logic/test-helpers/add-test-data-to-db";
import {
  buriedDmDripHandler,
  buriedDmDripRoute,
  buriedTestDmHandler,
  buriedTestDmRoute,
  getBuriedYearsHandler,
  getBuriedYearsRoute,
} from "./buried";

/** DMs that "went out" through the mocked Discord client, by Discord id. */
let dmed: string[] = [];
const UNDELIVERABLE = "test-route-buried-closed";

function mockRankingReporter(hasRole: boolean) {
  vi.mocked(getDiscordClient).mockResolvedValue({
    users: {
      fetch: vi.fn(async (id: string) => ({
        send: vi.fn(async () => {
          if (id === UNDELIVERABLE) throw Object.assign(new Error("Cannot send messages to this user"), { status: 403 });
          dmed.push(id);
          return {};
        }),
      })),
    },
    guilds: {
      fetch: vi.fn().mockResolvedValue({
        members: {
          fetch: vi.fn().mockResolvedValue({
            roles: { cache: { has: (id: string) => hasRole && id === "reporter-role-id" } },
          }),
        },
      }),
    },
  } as any);
}

function makeApp() {
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("db", dbClient);
    c.set("jwtPayload", { id: "111" } as any);
    await next();
  });
  app.openapi(buriedTestDmRoute, buriedTestDmHandler);
  app.openapi(buriedDmDripRoute, buriedDmDripHandler);
  app.openapi(getBuriedYearsRoute, getBuriedYearsHandler);
  return app;
}

const dmTest = (body: object) =>
  makeApp().request("/buried/years/2026/dm-test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.mocked(sendBuriedTestDm).mockClear();
  mockRankingReporter(true);
});

describe("POST /buried/years/{year}/dm-test", () => {
  test("goes to the caller when no recipient is chosen", async () => {
    expect((await dmTest({})).status).toBe(200);
    expect(sendBuriedTestDm).toHaveBeenCalledWith(dbClient, 2026, "111");
  });

  test("goes to the chosen Discord user", async () => {
    expect((await dmTest({ discordUserId: "222" })).status).toBe(200);
    expect(sendBuriedTestDm).toHaveBeenCalledWith(dbClient, 2026, "222");
  });

  test("rejects a recipient that isn't a Discord id", async () => {
    expect((await dmTest({ discordUserId: "bob" })).status).toBe(400);
    expect(sendBuriedTestDm).not.toHaveBeenCalled();
  });

  test("403 without the ranking reporter role", async () => {
    mockRankingReporter(false);
    expect((await dmTest({ discordUserId: "222" })).status).toBe(403);
    expect(sendBuriedTestDm).not.toHaveBeenCalled();
  });
});

// ── DM drip ──────────────────────────────────────────────────────────────

const YEAR = 2026;
const PLAYERS = [10001, 10002, 10003];

const dmDrip = (body: unknown, year = YEAR) =>
  makeApp().request(`/buried/years/${year}/dm-drip`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const yearRow = () => dbClient.selectFrom("buried_year").where("year", "=", YEAR).selectAll().executeTakeFirstOrThrow();

async function getYear() {
  const res = await makeApp().request("/buried/years");
  expect(res.status).toBe(200);
  const years = (await res.json()) as { year: number }[];
  return years.find((y) => y.year === YEAR) as Record<string, unknown>;
}

const setPublished = (published: boolean) =>
  dbClient.updateTable("buried_year").set({ published_at: published ? new Date() : null }).where("year", "=", YEAR).execute();

describe("POST /buried/years/{year}/dm-drip", () => {
  beforeEach(async () => {
    dmed = [];
    vi.stubEnv("DEPLOY_ENV", "prod");
    await dbClient.deleteFrom("buried_player").execute();
    await dbClient
      .updateTable("buried_year")
      .set({ published_at: new Date(), dm_interval_minutes: null, dm_next_at: null })
      .where("year", "=", YEAR)
      .execute();
    await addTestDataToDb(dbClient);
    await dbClient.deleteFrom("discord_user").where("discord_user_id", "like", "test-route-buried-%").execute();
    for (const [i, playerId] of PLAYERS.entries()) {
      const discordId = i === 2 ? UNDELIVERABLE : `test-route-buried-${playerId}`;
      await dbClient.insertInto("discord_user").values({ discord_user_id: discordId, discord_username: discordId }).execute();
      await dbClient.updateTable("player").set({ discord_id: discordId }).where("id", "=", playerId).execute();
    }
    await dbClient
      .insertInto("buried_player")
      .values([...PLAYERS, 10004].map((player_id) => ({ player_id, year: YEAR, cards: "[]" })))
      .execute();
  });

  afterEach(() => vi.unstubAllEnvs());

  test("403 without the ranking reporter role", async () => {
    mockRankingReporter(false);
    expect((await dmDrip({ interval_minutes: 10 })).status).toBe(403);
    expect((await yearRow()).dm_interval_minutes).toBeNull();
  });

  test("400 outside prod", async () => {
    vi.stubEnv("DEPLOY_ENV", "dev");
    expect((await dmDrip({ interval_minutes: 10 })).status).toBe(400);
    expect((await yearRow()).dm_interval_minutes).toBeNull();
  });

  test("404 for a year that doesn't exist", async () => {
    expect((await dmDrip({ interval_minutes: 10 }, 1999)).status).toBe(404);
  });

  test("400 until the year is published", async () => {
    await setPublished(false);
    expect((await dmDrip({ interval_minutes: 10 })).status).toBe(400);
    expect((await yearRow()).dm_interval_minutes).toBeNull();
  });

  test.each([{ interval_minutes: 0 }, { interval_minutes: -5 }, { interval_minutes: 1.5 }, { interval_minutes: "10" }, {}, { stop: false }])(
    "400 for body %j",
    async (body) => {
      expect((await dmDrip(body)).status).toBe(400);
      expect((await yearRow()).dm_interval_minutes).toBeNull();
    },
  );

  test("starting sets the interval, makes the first DM due now, and clears earlier failures", async () => {
    await dbClient.updateTable("buried_player").set({ dm_failed_at: new Date() }).where("player_id", "=", 10003).execute();
    const before = Date.now();
    const res = await dmDrip({ interval_minutes: 10 });
    expect(res.status).toBe(200);

    const row = await yearRow();
    expect(row.dm_interval_minutes).toBe(10);
    expect(row.dm_next_at!.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(row.dm_next_at!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    const failed = await dbClient.selectFrom("buried_player").where("dm_failed_at", "is not", null).select("player_id").execute();
    expect(failed).toEqual([]);
  });

  test("changing the interval mid-drip keeps the next send time and the failures", async () => {
    const nextAt = new Date("2026-12-19T15:00:00Z");
    await dbClient.updateTable("buried_year").set({ dm_interval_minutes: 10, dm_next_at: nextAt }).where("year", "=", YEAR).execute();
    await dbClient.updateTable("buried_player").set({ dm_failed_at: new Date() }).where("player_id", "=", 10003).execute();

    expect((await dmDrip({ interval_minutes: 45 })).status).toBe(200);
    const row = await yearRow();
    expect(row.dm_interval_minutes).toBe(45);
    expect(row.dm_next_at).toEqual(nextAt);
    expect((await getYear()).dm_failed_count).toBe(1);
  });

  test("stop clears the drip, and is fine when nothing is running", async () => {
    await dmDrip({ interval_minutes: 10 });
    expect((await dmDrip({ stop: true })).status).toBe(200);
    let row = await yearRow();
    expect(row.dm_interval_minutes).toBeNull();
    expect(row.dm_next_at).toBeNull();

    expect((await dmDrip({ stop: true })).status).toBe(200);
    row = await yearRow();
    expect(row.dm_interval_minutes).toBeNull();
  });

  test("stop works on an unpublished year", async () => {
    await dmDrip({ interval_minutes: 10 });
    await setPublished(false);
    expect((await dmDrip({ stop: true })).status).toBe(200);
    expect((await yearRow()).dm_interval_minutes).toBeNull();
  });

  test("end to end: start, ticks, counts in GET, then the drip ends itself", async () => {
    expect(await getYear()).toMatchObject({
      dm_interval_minutes: null,
      dm_next_at: null,
      dm_sent_count: 0,
      dm_pending_count: 3,
      dm_failed_count: 0,
    });

    expect((await dmDrip({ interval_minutes: 30 })).status).toBe(200);
    // Ticks at whole minutes after the drip started, at 12:00 UK, so due and sociable.
    const start = new Date("2027-06-01T11:00:00Z");
    const tick = (minutes: number) => runBuriedDripTick(dbClient, new Date(start.getTime() + minutes * 60_000));

    await tick(0);
    expect(dmed).toHaveLength(1);
    expect(await getYear()).toMatchObject({
      dm_interval_minutes: 30,
      dm_next_at: "2027-06-01T11:30:00.000Z",
      dm_sent_count: 1,
    });

    await tick(1);
    await tick(29);
    expect(dmed).toHaveLength(1);

    // At 30, the second linked player goes, and the undeliverable one is
    // marked failed along the way (either order).
    await tick(30);
    await tick(60);
    expect(dmed.sort()).toEqual(["test-route-buried-10001", "test-route-buried-10002"]);
    expect(await getYear()).toMatchObject({
      dm_interval_minutes: null,
      dm_next_at: null,
      dm_sent_count: 2,
      dm_pending_count: 0,
      dm_failed_count: 1,
    });
  });

  test("unpublishing mid-drip pauses sending; republishing resumes", async () => {
    await dmDrip({ interval_minutes: 30 });
    await setPublished(false);
    const noon = new Date("2027-06-01T11:00:00Z");
    await runBuriedDripTick(dbClient, noon);
    expect(dmed).toHaveLength(0);
    expect((await yearRow()).dm_interval_minutes).toBe(30);

    await setPublished(true);
    await runBuriedDripTick(dbClient, noon);
    expect(dmed).toHaveLength(1);
  });
});
