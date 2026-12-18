import { createRoute, z, type RouteHandler } from "@hono/zod-openapi";
import { sql, type Kysely, type Transaction } from "kysely";
import type { DB } from "kysely-codegen";
import type { AppEnv } from "../../../hono-env";
import { PLEDGE_SS_VALUES } from "../../../logic/painting-challenge/pledges";
import { attachDiscordUserToPlayer } from "../../../logic/identities/merge-player";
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

const EntryBodySchema = z.object({
  pledge_ss: z
    .number()
    .int()
    .refine((v) => (PLEDGE_SS_VALUES as readonly number[]).includes(v), "Not a pledge level"),
  painted_ss: z.number().int().min(0),
});

async function upsertEntry(
  db: Kysely<DB> | Transaction<DB>,
  year: number,
  playerId: number,
  { pledge_ss, painted_ss }: z.infer<typeof EntryBodySchema>,
) {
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
          schema: EntryBodySchema,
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
  const db = c.get("db");

  const player = await db.selectFrom("player").where("id", "=", playerId).select("id").executeTakeFirst();
  if (!player) return c.json({ error: "No such player" }, 404);

  await upsertEntry(db, year, playerId, c.req.valid("json"));
  return c.json({ message: "Saved" }, 200);
};

// ── PUT /painting-challenge/{year}/discord-user/{discordUserId} ────────────

export const upsertPaintingChallengeForDiscordUserRoute = createRoute({
  method: "put",
  path: "/painting-challenge/{year}/discord-user/{discordUserId}",
  request: {
    params: YearParams.extend({ discordUserId: z.string().regex(/^\d+$/) }),
    body: { content: { "application/json": { schema: EntryBodySchema } } },
  },
  responses: {
    200: { content: { "application/json": { schema: z.object({ player_id: z.number() }) } }, description: "Saved" },
    403: forbidden,
    404: { content: { "application/json": { schema: ErrorSchema } }, description: "No such Discord user" },
  },
});

/**
 * Enters a Discord server member who has never played, so has no player
 * record: creates one linked to their Discord account (so Buried can DM
 * them), or reuses the player already linked to it.
 */
export const upsertPaintingChallengeForDiscordUserHandler: RouteHandler<
  typeof upsertPaintingChallengeForDiscordUserRoute,
  AppEnv
> = async (c) => {
  if (!(await isReporter(c))) return c.json({ error: "Forbidden" }, 403);
  const params = c.req.valid("param");
  const year = Number(params.year);
  const body = c.req.valid("json");
  const db = c.get("db");

  const discordUser = await db
    .selectFrom("discord_user")
    .where("discord_user_id", "=", params.discordUserId)
    .selectAll()
    .executeTakeFirst();
  if (!discordUser) return c.json({ error: "No such Discord user" }, 404);

  const playerId = await db.transaction().execute(async (trx) => {
    const linked = await trx
      .selectFrom("player")
      .where("discord_id", "=", discordUser.discord_user_id)
      .select("id")
      .executeTakeFirst();
    let id = linked?.id;
    if (id === undefined) {
      const created = await trx
        .insertInto("player")
        .values({ name: discordUser.discord_user_id })
        .returning("id")
        .executeTakeFirstOrThrow();
      // Links the account and names the player from Discord.
      id = await attachDiscordUserToPlayer(trx, created.id, discordUser);
    }
    await upsertEntry(trx, year, id, body);
    return id;
  });

  return c.json({ player_id: playerId }, 200);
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
