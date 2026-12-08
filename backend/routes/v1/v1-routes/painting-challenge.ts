import { createRoute, z, type RouteHandler } from "@hono/zod-openapi";
import { sql } from "kysely";
import type { AppEnv } from "../../../hono-env";
import { PLEDGE_SS_VALUES } from "../../../logic/painting-challenge/pledges";
import { isRankingReporter } from "../permissions";

const ErrorSchema = z.object({ error: z.string() });
const forbidden = { content: { "application/json": { schema: ErrorSchema } }, description: "Forbidden" };
const YearParams = z.object({ year: z.string().regex(/^\d{4}$/) });
const EntryParams = YearParams.extend({ playerId: z.string().regex(/^\d+$/) });

const PaintingChallengeEntrySchema = z.object({
  player_id: z.number(),
  player_name: z.string(),
  pledge_ss: z.number(),
  painted_ss: z.number(),
  updated_at: z.string(),
});

async function isReporter(c: { get: (key: "jwtPayload") => unknown }) {
  const { id } = c.get("jwtPayload") as { id: string };
  return isRankingReporter(id);
}

// ── GET /painting-challenge/{year} ─────────────────────────────────────────

export const getPaintingChallengeRoute = createRoute({
  method: "get",
  path: "/painting-challenge/{year}",
  request: { params: YearParams },
  responses: {
    200: {
      content: { "application/json": { schema: z.array(PaintingChallengeEntrySchema) } },
      description: "Painting challenge entries for the year, most SS painted first",
    },
    403: forbidden,
  },
});

export const getPaintingChallengeHandler: RouteHandler<typeof getPaintingChallengeRoute, AppEnv> = async (c) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const year = Number(c.req.valid("param").year);

  const rows = await c
    .get("db")
    .selectFrom("painting_challenge")
    .innerJoin("player", "player.id", "painting_challenge.player_id")
    .where("painting_challenge.year", "=", year)
    .select([
      "painting_challenge.player_id",
      "player.name as player_name",
      "painting_challenge.pledge_ss",
      "painting_challenge.painted_ss",
      "painting_challenge.updated_at",
    ])
    .orderBy("painting_challenge.painted_ss", "desc")
    .orderBy("player.name")
    .execute();

  return c.json(
    rows.map((r) => ({ ...r, updated_at: r.updated_at.toISOString() })),
    200,
  );
};

// ── PUT /painting-challenge/{year}/{playerId} ──────────────────────────────

export const upsertPaintingChallengeRoute = createRoute({
  method: "put",
  path: "/painting-challenge/{year}/{playerId}",
  request: {
    params: EntryParams,
    body: {
      content: {
        "application/json": {
          schema: z.object({
            pledge_ss: z
              .number()
              .int()
              .refine((v) => (PLEDGE_SS_VALUES as readonly number[]).includes(v), "Not a pledge level"),
            painted_ss: z.number().int().min(0),
          }),
        },
      },
    },
  },
  responses: {
    200: { content: { "application/json": { schema: z.object({ message: z.string() }) } }, description: "Saved" },
    403: forbidden,
    404: { content: { "application/json": { schema: ErrorSchema } }, description: "No such player" },
  },
});

export const upsertPaintingChallengeHandler: RouteHandler<typeof upsertPaintingChallengeRoute, AppEnv> = async (c) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const params = c.req.valid("param");
  const year = Number(params.year);
  const playerId = Number(params.playerId);
  const { pledge_ss, painted_ss } = c.req.valid("json");
  const db = c.get("db");

  const player = await db.selectFrom("player").where("id", "=", playerId).select("id").executeTakeFirst();
  if (!player) return c.json({ error: "No such player" }, 404);

  await db
    .insertInto("painting_challenge")
    .values({ year, player_id: playerId, pledge_ss, painted_ss })
    .onConflict((oc) =>
      oc.columns(["year", "player_id"]).doUpdateSet({
        pledge_ss,
        painted_ss,
        updated_at: sql<Date>`CURRENT_TIMESTAMP`,
      }),
    )
    .execute();

  return c.json({ message: "Saved" }, 200);
};

// ── DELETE /painting-challenge/{year}/{playerId} ───────────────────────────

export const deletePaintingChallengeRoute = createRoute({
  method: "delete",
  path: "/painting-challenge/{year}/{playerId}",
  request: { params: EntryParams },
  responses: {
    200: { content: { "application/json": { schema: z.object({ message: z.string() }) } }, description: "Deleted" },
    403: forbidden,
    404: { content: { "application/json": { schema: ErrorSchema } }, description: "No such entry" },
  },
});

export const deletePaintingChallengeHandler: RouteHandler<typeof deletePaintingChallengeRoute, AppEnv> = async (c) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const params = c.req.valid("param");

  const result = await c
    .get("db")
    .deleteFrom("painting_challenge")
    .where("year", "=", Number(params.year))
    .where("player_id", "=", Number(params.playerId))
    .executeTakeFirst();

  if (Number(result.numDeletedRows) === 0) return c.json({ error: "No such entry" }, 404);
  return c.json({ message: "Deleted" }, 200);
};
