import type { Kysely } from "kysely";
import type { DB } from "kysely-codegen";

/** Data window, both yyyy-MM-dd; `end` is exclusive (the cutoff). */
export interface BuriedWindow {
  start: string;
  end: string;
}

export interface GeneratedDeck {
  playerId: number;
  cards: object[];
}

/**
 * One year's generator. Each year lives in its own folder so next year's
 * logic can diverge completely without touching a published edition.
 */
export interface BuriedEdition {
  generate(
    db: Kysely<DB>,
    opts: {
      year: number;
      window: BuriedWindow;
    },
  ): Promise<GeneratedDeck[]>;
}
