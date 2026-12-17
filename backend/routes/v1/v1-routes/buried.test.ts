import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { dbClient } from "../../../db-client";
import type { AppEnv } from "../../../hono-env";

vi.mock("../../../logic/discord-client.js", () => ({
  getDiscordClient: vi.fn(),
  RANKING_REPORTER_ROLE_ID: "reporter-role-id",
  ACHIEVEMENT_AIDE_ROLE_ID: "aide-role-id",
  UK_MALIFAUX_SERVER_ID: "guild-id",
}));
vi.mock("../../../logic/buried/send-dms", () => ({
  sendBuriedDms: vi.fn(),
  sendBuriedTestDm: vi.fn().mockResolvedValue({ playerId: null }),
}));

import { getDiscordClient } from "../../../logic/discord-client.js";
import { sendBuriedTestDm } from "../../../logic/buried/send-dms";
import { buriedTestDmHandler, buriedTestDmRoute } from "./buried";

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
    c.set("jwtPayload", { id: "111" } as any);
    await next();
  });
  app.openapi(buriedTestDmRoute, buriedTestDmHandler);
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
