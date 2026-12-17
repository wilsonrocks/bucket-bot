import type { Kysely } from "kysely";
import type { DB } from "kysely-codegen";
import type { BuriedEdition, GeneratedDeck } from "../types";
import { buildAllDecks } from "./build-cards";
import { cardSchema } from "./cards";
import { fetchYearData } from "./queries";

export const edition2026: BuriedEdition = {
  async generate(db: Kysely<DB>, { window }): Promise<GeneratedDeck[]> {
    const data = await fetchYearData(db, window);
    const decks = buildAllDecks(data);
    return data.players.map((player) => ({
      playerId: player.id,
      // Belt and braces: never persist a card the site's guards would reject.
      cards: (decks.get(player.id) ?? []).filter((c) => cardSchema.safeParse(c).success),
    }));
  },
};
