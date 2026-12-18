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

import { getDiscordClient } from "../../../logic/discord-client.js";
import {
  deletePaintingChallengeHandler,
  deletePaintingChallengeRoute,
  getPaintingChallengeHandler,
  getPaintingChallengeRoute,
  upsertPaintingChallengeForDiscordUserHandler,
  upsertPaintingChallengeForDiscordUserRoute,
  upsertPaintingChallengeHandler,
  upsertPaintingChallengeRoute,
} from "./painting-challenge";

function mockRankingReporter(hasRole: boolean) {
  vi.mocked(getDiscordClient).mockResolvedValue({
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
    c.set("jwtPayload", { id: "test-user" } as any);
    await next();
  });
  app.openapi(getPaintingChallengeRoute, getPaintingChallengeHandler);
  app.openapi(upsertPaintingChallengeRoute, upsertPaintingChallengeHandler);
  app.openapi(upsertPaintingChallengeForDiscordUserRoute, upsertPaintingChallengeForDiscordUserHandler);
  app.openapi(deletePaintingChallengeRoute, deletePaintingChallengeHandler);
  return app;
}

const YEAR = 1999;
const PLAYER_NAMES = ["test-painting-challenge-a", "test-painting-challenge-b"];
let playerIds: number[];

const put = (playerId: number, body: object) =>
  makeApp().request(`/painting-challenge/${YEAR}/${playerId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const list = async () => (await (await makeApp().request(`/painting-challenge/${YEAR}`)).json()) as any[];

beforeEach(async () => {
  mockRankingReporter(true);
  const rows = await dbClient
    .insertInto("player")
    .values(PLAYER_NAMES.map((name) => ({ name })))
    .returning("id")
    .execute();
  playerIds = rows.map((r) => r.id);
});

afterEach(async () => {
  await dbClient.deleteFrom("player").where("name", "in", PLAYER_NAMES).execute();
});

describe("painting challenge routes", () => {
  test("upserts entries and lists them most painted first", async () => {
    expect((await put(playerIds[0]!, { pledge_ss: 6, painted_ss: 40 })).status).toBe(200);
    expect((await put(playerIds[1]!, { pledge_ss: 21, painted_ss: 300 })).status).toBe(200);
    // Second PUT for the same player updates in place.
    expect((await put(playerIds[0]!, { pledge_ss: 11, painted_ss: 324 })).status).toBe(200);

    const rows = await list();
    expect(rows.map((r) => [r.player_name, r.pledge_ss, r.painted_ss])).toEqual([
      ["test-painting-challenge-a", 11, 324],
      ["test-painting-challenge-b", 21, 300],
    ]);
  });

  test("rejects pledges that aren't a level, and negative SS", async () => {
    expect((await put(playerIds[0]!, { pledge_ss: 7, painted_ss: 0 })).status).toBe(400);
    expect((await put(playerIds[0]!, { pledge_ss: 6, painted_ss: -1 })).status).toBe(400);
  });

  test("404s for an unknown player", async () => {
    expect((await put(2_000_000_000, { pledge_ss: 6, painted_ss: 0 })).status).toBe(404);
  });

  test("deletes an entry, 404 the second time", async () => {
    await put(playerIds[0]!, { pledge_ss: 6, painted_ss: 10 });
    const del = () => makeApp().request(`/painting-challenge/${YEAR}/${playerIds[0]}`, { method: "DELETE" });
    expect((await del()).status).toBe(200);
    expect((await del()).status).toBe(404);
    expect(await list()).toEqual([]);
  });

  test("403 without the ranking reporter role", async () => {
    mockRankingReporter(false);
    expect((await makeApp().request(`/painting-challenge/${YEAR}`)).status).toBe(403);
    expect((await put(playerIds[0]!, { pledge_ss: 6, painted_ss: 0 })).status).toBe(403);
  });
});

describe("PUT /painting-challenge/{year}/discord-user/{discordUserId}", () => {
  const NEW_DISCORD = "990000000000000001";
  const LINKED_DISCORD = "990000000000000002";

  const putDiscord = (discordUserId: string, body: object) =>
    makeApp().request(`/painting-challenge/${YEAR}/discord-user/${discordUserId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const cleanUp = async () => {
    await dbClient.deleteFrom("player").where("discord_id", "in", [NEW_DISCORD, LINKED_DISCORD]).execute();
    await dbClient.deleteFrom("discord_user").where("discord_user_id", "in", [NEW_DISCORD, LINKED_DISCORD]).execute();
  };

  beforeEach(async () => {
    await cleanUp();
    await dbClient
      .insertInto("discord_user")
      .values([
        { discord_user_id: NEW_DISCORD, discord_username: "newpainter", discord_display_name: "New Painter" },
        { discord_user_id: LINKED_DISCORD, discord_username: "linked" },
      ])
      .execute();
    await dbClient.updateTable("player").set({ discord_id: LINKED_DISCORD }).where("id", "=", playerIds[0]!).execute();
  });

  afterEach(async () => {
    await dbClient.updateTable("player").set({ discord_id: null }).where("id", "in", playerIds).execute();
    await cleanUp();
  });

  test("creates a player linked to the Discord user, named from Discord, and enters them", async () => {
    const res = await putDiscord(NEW_DISCORD, { pledge_ss: 6, painted_ss: 120 });
    expect(res.status).toBe(200);
    const { player_id } = (await res.json()) as { player_id: number };

    const player = await dbClient.selectFrom("player").where("id", "=", player_id).selectAll().executeTakeFirstOrThrow();
    expect(player.discord_id).toBe(NEW_DISCORD);
    expect(player.name).toBe("New Painter");
    expect((await list()).find((r) => r.player_id === player_id)).toMatchObject({
      player_name: "New Painter",
      pledge_ss: 6,
      painted_ss: 120,
    });

    // Again for the same Discord user updates that player rather than making another.
    const again = await putDiscord(NEW_DISCORD, { pledge_ss: 11, painted_ss: 150 });
    expect(((await again.json()) as { player_id: number }).player_id).toBe(player_id);
    const players = await dbClient.selectFrom("player").where("discord_id", "=", NEW_DISCORD).select("id").execute();
    expect(players).toHaveLength(1);
    expect((await list()).find((r) => r.player_id === player_id)).toMatchObject({ pledge_ss: 11, painted_ss: 150 });
  });

  test("uses the player already linked to that Discord user", async () => {
    const res = await putDiscord(LINKED_DISCORD, { pledge_ss: 21, painted_ss: 300 });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { player_id: number }).player_id).toBe(playerIds[0]);
    const player = await dbClient.selectFrom("player").where("id", "=", playerIds[0]!).select("name").executeTakeFirstOrThrow();
    expect(player.name).toBe("test-painting-challenge-a");
  });

  test("404 for an unknown Discord user, creating nothing", async () => {
    expect((await putDiscord("990000000000000009", { pledge_ss: 6, painted_ss: 1 })).status).toBe(404);
    expect(await list()).toEqual([]);
  });

  test("400 for a bad pledge, creating no player", async () => {
    expect((await putDiscord(NEW_DISCORD, { pledge_ss: 7, painted_ss: 1 })).status).toBe(400);
    const players = await dbClient.selectFrom("player").where("discord_id", "=", NEW_DISCORD).select("id").execute();
    expect(players).toEqual([]);
  });

  test("403 without the ranking reporter role, creating no player", async () => {
    mockRankingReporter(false);
    expect((await putDiscord(NEW_DISCORD, { pledge_ss: 6, painted_ss: 1 })).status).toBe(403);
    const players = await dbClient.selectFrom("player").where("discord_id", "=", NEW_DISCORD).select("id").execute();
    expect(players).toEqual([]);
  });
});
