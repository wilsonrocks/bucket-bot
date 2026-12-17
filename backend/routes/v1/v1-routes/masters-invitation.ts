import { createRoute, z, type RouteHandler } from "@hono/zod-openapi";
import { sql } from "kysely";
import type { AppEnv } from "../../../hono-env";
import { isRankingReporter } from "../permissions";

const ErrorSchema = z.object({ error: z.string() });
const forbidden = { content: { "application/json": { schema: ErrorSchema } }, description: "Forbidden" };
const YearParams = z.object({ year: z.string().regex(/^\d{4}$/) });
const InvitationParams = YearParams.extend({ playerId: z.string().regex(/^\d+$/) });

const MastersInvitationSchema = z.object({
  player_id: z.number(),
  player_name: z.string(),
  accepted: z.boolean(),
  updated_at: z.string(),
});

async function isReporter(c: { get: (key: "jwtPayload") => unknown }) {
  const { id } = c.get("jwtPayload") as { id: string };
  return isRankingReporter(id);
}

// ── GET /masters-invitation/{year} ─────────────────────────────────────────

export const getMastersInvitationsRoute = createRoute({
  method: "get",
  path: "/masters-invitation/{year}",
  request: { params: YearParams },
  responses: {
    200: {
      content: { "application/json": { schema: z.array(MastersInvitationSchema) } },
      description: "Players invited to Masters on the back of the year's results, by name",
    },
    403: forbidden,
  },
});

export const getMastersInvitationsHandler: RouteHandler<typeof getMastersInvitationsRoute, AppEnv> = async (c) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const year = Number(c.req.valid("param").year);

  const rows = await c
    .get("db")
    .selectFrom("masters_invitation")
    .innerJoin("player", "player.id", "masters_invitation.player_id")
    .where("masters_invitation.year", "=", year)
    .select([
      "masters_invitation.player_id",
      "player.name as player_name",
      "masters_invitation.accepted",
      "masters_invitation.updated_at",
    ])
    .orderBy("player.name")
    .execute();

  return c.json(
    rows.map((r) => ({ ...r, updated_at: r.updated_at.toISOString() })),
    200,
  );
};

// ── PUT /masters-invitation/{year}/{playerId} ──────────────────────────────

export const upsertMastersInvitationRoute = createRoute({
  method: "put",
  path: "/masters-invitation/{year}/{playerId}",
  request: {
    params: InvitationParams,
    body: {
      content: { "application/json": { schema: z.object({ accepted: z.boolean() }) } },
    },
  },
  responses: {
    200: { content: { "application/json": { schema: z.object({ message: z.string() }) } }, description: "Saved" },
    403: forbidden,
    404: { content: { "application/json": { schema: ErrorSchema } }, description: "No such player" },
  },
});

export const upsertMastersInvitationHandler: RouteHandler<typeof upsertMastersInvitationRoute, AppEnv> = async (
  c,
) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const params = c.req.valid("param");
  const year = Number(params.year);
  const playerId = Number(params.playerId);
  const { accepted } = c.req.valid("json");
  const db = c.get("db");

  const player = await db.selectFrom("player").where("id", "=", playerId).select("id").executeTakeFirst();
  if (!player) return c.json({ error: "No such player" }, 404);

  await db
    .insertInto("masters_invitation")
    .values({ year, player_id: playerId, accepted })
    .onConflict((oc) =>
      oc.columns(["year", "player_id"]).doUpdateSet({ accepted, updated_at: sql<Date>`CURRENT_TIMESTAMP` }),
    )
    .execute();

  return c.json({ message: "Saved" }, 200);
};

// ── DELETE /masters-invitation/{year}/{playerId} ───────────────────────────

export const deleteMastersInvitationRoute = createRoute({
  method: "delete",
  path: "/masters-invitation/{year}/{playerId}",
  request: { params: InvitationParams },
  responses: {
    200: { content: { "application/json": { schema: z.object({ message: z.string() }) } }, description: "Deleted" },
    403: forbidden,
    404: { content: { "application/json": { schema: ErrorSchema } }, description: "No such invitation" },
  },
});

export const deleteMastersInvitationHandler: RouteHandler<typeof deleteMastersInvitationRoute, AppEnv> = async (
  c,
) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const params = c.req.valid("param");

  const result = await c
    .get("db")
    .deleteFrom("masters_invitation")
    .where("year", "=", Number(params.year))
    .where("player_id", "=", Number(params.playerId))
    .executeTakeFirst();

  if (Number(result.numDeletedRows) === 0) return c.json({ error: "No such invitation" }, 404);
  return c.json({ message: "Deleted" }, 200);
};
