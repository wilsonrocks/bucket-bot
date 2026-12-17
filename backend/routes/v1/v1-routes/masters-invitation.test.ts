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
  deleteMastersInvitationHandler,
  deleteMastersInvitationRoute,
  getMastersInvitationsHandler,
  getMastersInvitationsRoute,
  upsertMastersInvitationHandler,
  upsertMastersInvitationRoute,
} from "./masters-invitation";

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
  app.openapi(getMastersInvitationsRoute, getMastersInvitationsHandler);
  app.openapi(upsertMastersInvitationRoute, upsertMastersInvitationHandler);
  app.openapi(deleteMastersInvitationRoute, deleteMastersInvitationHandler);
  return app;
}

const YEAR = 1999;
const PLAYER_NAMES = ["test-masters-invitation-a", "test-masters-invitation-b"];
let playerIds: number[];

const put = (playerId: number, body: object) =>
  makeApp().request(`/masters-invitation/${YEAR}/${playerId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const list = async () => (await (await makeApp().request(`/masters-invitation/${YEAR}`)).json()) as any[];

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

describe("masters invitation routes", () => {
  test("upserts invitations and lists them by name", async () => {
    expect((await put(playerIds[1]!, { accepted: true })).status).toBe(200);
    expect((await put(playerIds[0]!, { accepted: false })).status).toBe(200);
    // Second PUT for the same player updates in place.
    expect((await put(playerIds[0]!, { accepted: true })).status).toBe(200);

    const rows = await list();
    expect(rows.map((r) => [r.player_name, r.accepted])).toEqual([
      ["test-masters-invitation-a", true],
      ["test-masters-invitation-b", true],
    ]);
  });

  test("rejects a missing accepted flag", async () => {
    expect((await put(playerIds[0]!, {})).status).toBe(400);
  });

  test("404s for an unknown player", async () => {
    expect((await put(2_000_000_000, { accepted: false })).status).toBe(404);
  });

  test("deletes an invitation, 404 the second time", async () => {
    await put(playerIds[0]!, { accepted: false });
    const del = () => makeApp().request(`/masters-invitation/${YEAR}/${playerIds[0]}`, { method: "DELETE" });
    expect((await del()).status).toBe(200);
    expect((await del()).status).toBe(404);
    expect(await list()).toEqual([]);
  });

  test("403 without the ranking reporter role", async () => {
    mockRankingReporter(false);
    expect((await makeApp().request(`/masters-invitation/${YEAR}`)).status).toBe(403);
    expect((await put(playerIds[0]!, { accepted: false })).status).toBe(403);
  });
});
