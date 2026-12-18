import { describe, expect, test } from "vitest";
import { buildAllDecks, buildCards, percentileOf } from "./build-cards";
import { readFileSync } from "fs";
import { join } from "path";
import { CardKey, cardSchema, type Card } from "./cards";
import { monthsBetween, type ResultRow, type TeamRow, type YearData } from "./queries";

const RES = { code: "RESSERS", name: "Resurrectionists", hexCode: "#469a44" };
const GLD = { code: "GUILD", name: "Guild", hexCode: "#cf1e24" };
const VENUE_A = { id: 1, name: "Venue A", town: "Town A", regionId: 1, location: { lat: 52.2565, lng: -1.1626 } };
const VENUE_B = { id: 2, name: "Venue B", town: "Town B", regionId: 2, location: { lat: 51.4816, lng: -3.1791 } };
const VENUE_C = { id: 3, name: "Venue C", town: "Town C", regionId: 3, location: { lat: 53.4106, lng: -2.1575 } };
const VENUE_UNMAPPED = { id: 4, name: "Venue D", town: "Town D", regionId: 3, location: null };

let nextEvent = 100;
const result = (over: Partial<ResultRow> = {}): ResultRow => ({
  playerId: 1,
  eventId: nextEvent++,
  eventName: "Event",
  date: "2026-03-01",
  players: 10,
  place: 5,
  rounds: 3,
  tier: "EVENT",
  faction: RES,
  venue: VENUE_A,
  ...over,
});

const emptyInputs = {
  player: { id: 1, name: "Alice", discordId: null },
  results: [] as ResultRow[],
  paintings: [],
  organised: [],
  rankings: [],
  factionRanks: new Map<string, number>(),
  achievements: [],
  percentile: 0,
};

const keys = (cards: Card[]) => cards.map((c) => c.key);
const find = <K extends Card["key"]>(cards: Card[], key: K) =>
  cards.find((c): c is Extract<Card, { key: K }> => c.key === key);

describe("percentileOf", () => {
  test("counts players with strictly fewer events", () => {
    expect(percentileOf(5, [1, 2, 3, 5, 5])).toBe(60);
  });
  test("never claims 100% when you're part of the field", () => {
    expect(percentileOf(9, [1, 9])).toBe(50);
  });
  test("is 0 for an empty field", () => {
    expect(percentileOf(3, [])).toBe(0);
  });
});

describe("buildCards", () => {
  test("an organiser who didn't play still gets intro, organised and summary", () => {
    const cards = buildCards({
      ...emptyInputs,
      organised: [{ playerId: 1, eventId: 1, eventName: "My Event", date: "2026-02-01", players: 12 }],
    });
    expect(keys(cards)).toEqual(["INTRO", "ORGANISED", "SUMMARY"]);
    expect(find(cards, "ORGANISED")!.playersHosted).toBe(12);
  });

  test("leaves out cards that would be empty", () => {
    const cards = buildCards({ ...emptyInputs, results: [result()] });
    expect(keys(cards)).toEqual(["INTRO", "MOST_PLAYED_FACTION", "VENUES", "SUMMARY"]);
  });

  test("venues card gives the area inside the venues once there are three", () => {
    const two = buildCards({ ...emptyInputs, results: [result(), result({ venue: VENUE_B })] });
    expect(find(two, "VENUES")).not.toHaveProperty("areaSqMiles");

    const three = buildCards({
      ...emptyInputs,
      results: [result(), result({ venue: VENUE_B }), result({ venue: VENUE_C }), result({ venue: VENUE_A })],
    });
    // Daventry, Cardiff, Stockport: PostGIS (ellipsoidal) makes it 4,562.
    expect(find(three, "VENUES")!.areaSqMiles).toBeGreaterThan(4_400);
    expect(find(three, "VENUES")!.areaSqMiles).toBeLessThan(4_700);
  });

  test("venues without coordinates count as venues but not towards the area", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result(), result({ venue: VENUE_B }), result({ venue: VENUE_UNMAPPED })],
    });
    expect(find(cards, "VENUES")!.venues).toHaveLength(3);
    expect(find(cards, "VENUES")).not.toHaveProperty("areaSqMiles");
  });

  test("intro and summary totals", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result({ rounds: 3, place: 1 }), result({ rounds: 5, place: 2, venue: VENUE_B })],
      percentile: 80,
    });
    expect(find(cards, "INTRO")).toMatchObject({ eventsPlayed: 2, gamesPlayed: 8, percentile: 80 });
    expect(find(cards, "SUMMARY")).toMatchObject({ eventsPlayed: 2, gamesPlayed: 8, wins: 1, podiums: 2, venues: 2 });
  });

  test("most played faction, with faction list and Best-X rank when more than one", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result({ faction: GLD, place: 4 }), result({ faction: RES, place: 2 }), result({ faction: GLD, place: 7 })],
      factionRanks: new Map([["GUILD", 3]]),
    });
    expect(find(cards, "MOST_PLAYED_FACTION")).toMatchObject({ faction: GLD, events: 2 });
    expect(find(cards, "MOST_PLAYED_FACTION")!.share).toBeCloseTo(2 / 3);
    expect(find(cards, "FACTIONS")!.factions).toEqual([
      { faction: GLD, events: 2, bestPlace: 4, factionRank: 3 },
      { faction: RES, events: 1, bestPlace: 2 },
    ]);
  });

  test("podiums card only when there are podiums beyond the wins", () => {
    const winsOnly = buildCards({ ...emptyInputs, results: [result({ place: 1 })] });
    expect(keys(winsOnly)).toContain("EVENTS_WON");
    expect(keys(winsOnly)).not.toContain("PODIUMS");

    const both = buildCards({ ...emptyInputs, results: [result({ place: 1 }), result({ place: 3 }), result({ place: 4 })] });
    expect(find(both, "PODIUMS")!.events.map((e) => e.place)).toEqual([1, 3]);
    expect(find(both, "EVENTS_WON")!.events).toHaveLength(1);
  });

  test("podiums card lists golds first and bronzes last", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result({ place: 3 }), result({ place: 1 }), result({ place: 2 }), result({ place: 3 }), result({ place: 1 })],
    });
    expect(find(cards, "PODIUMS")!.events.map((e) => e.place)).toEqual([1, 1, 2, 3, 3]);
  });

  test("podiums card ranks Nationals, then GTs, then events within each medal", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [
        result({ place: 2, eventName: "Event silver" }),
        result({ place: 3, eventName: "GT bronze", tier: "GT" }),
        result({ place: 2, eventName: "Nationals silver", tier: "NATIONALS" }),
        result({ place: 1, eventName: "Event gold" }),
        result({ place: 2, eventName: "GT silver", tier: "GT" }),
      ],
    });
    expect(find(cards, "PODIUMS")!.events.map((e) => e.name)).toEqual([
      "Event gold",
      "Nationals silver",
      "GT silver",
      "Event silver",
      "GT bronze",
    ]);
  });

  test("team card only for a player in a team, regions card only when the team led one", () => {
    const team: TeamRow = {
      playerId: 1,
      teamId: 7,
      name: "The Crows",
      brandColour: "#112233",
      imageKey: null,
      isCaptain: true,
      members: 6,
      ranking: { rank: 2, totalTeams: 19, points: 512.5 },
      topRegions: [],
    };
    expect(keys(buildCards(emptyInputs))).not.toContain("TEAM");

    const noRegions = buildCards({ ...emptyInputs, team });
    expect(find(noRegions, "TEAM")).toEqual({
      key: "TEAM",
      team: { id: 7, name: "The Crows", brandColour: "#112233" },
      isCaptain: true,
      members: 6,
      rank: 2,
      totalTeams: 19,
      points: 512.5,
    });
    expect(keys(noRegions)).not.toContain("TEAM_REGIONS");

    const cards = buildCards({
      ...emptyInputs,
      team: { ...team, brandColour: "red", imageKey: "team/abc", ranking: null, topRegions: [{ name: "Wales", points: 40 }] },
    });
    expect(find(cards, "TEAM")).toEqual({
      key: "TEAM",
      team: { id: 7, name: "The Crows", teamImageKey: "team/abc" },
      isCaptain: true,
      members: 6,
    });
    expect(find(cards, "TEAM_REGIONS")!.regions).toEqual([{ name: "Wales", points: 40 }]);
    for (const card of cards) expect(cardSchema.safeParse(card).success, card.key).toBe(true);
  });

  test("ranking: final is the last snapshot, best is the lowest rank", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result()],
      rankings: [
        { playerId: 1, rank: 10, date: "2026-02-01", totalPlayers: 50 },
        { playerId: 1, rank: 4, date: "2026-06-01", totalPlayers: 60 },
        { playerId: 1, rank: 7, date: "2026-11-01", totalPlayers: 70 },
      ],
    });
    expect(find(cards, "RANKING")).toEqual({
      key: "RANKING",
      finalRank: 7,
      bestRank: 4,
      bestRankDate: "2026-06-01",
      totalPlayers: 70,
    });
  });

  test("a Masters invitation gets a card straight after the ranking", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result()],
      rankings: [{ playerId: 1, rank: 3, date: "2026-05-01", totalPlayers: 40 }],
      mastersInvitation: { accepted: true, invited: 16 },
    });
    expect(find(cards, "MASTERS_INVITATION")).toEqual({ key: "MASTERS_INVITATION", invited: 16, accepted: true });
    expect(keys(cards).indexOf("MASTERS_INVITATION")).toBe(keys(cards).indexOf("RANKING") + 1);
  });

  test("no Masters card without an invitation", () => {
    expect(keys(buildCards({ ...emptyInputs, results: [result()] }))).not.toContain("MASTERS_INVITATION");
  });

  test("biggest event needs more than one event", () => {
    expect(keys(buildCards({ ...emptyInputs, results: [result()] }))).not.toContain("BIGGEST_EVENT");
    const cards = buildCards({ ...emptyInputs, results: [result({ players: 8 }), result({ players: 40, eventName: "Nationals" })] });
    expect(find(cards, "BIGGEST_EVENT")!.event).toMatchObject({ name: "Nationals", players: 40 });
  });

  test("painting and achievements omit missing optional fields", () => {
    const cards = buildCards({
      ...emptyInputs,
      paintings: [{ playerId: 1, eventId: 1, eventName: "E", category: "Best Painted", position: 1, model: null, imageKey: null }],
      achievements: [{ playerId: 1, id: "FIRST_BLOOD", name: "First Blood", imageKey: null }],
    });
    expect(find(cards, "PAINTING_AWARD")!.award).toEqual({ event: { id: 1, name: "E" }, category: "Best Painted", position: 1 });
    expect(find(cards, "ACHIEVEMENTS")!.achievements[0]).toEqual({ id: "FIRST_BLOOD", name: "First Blood" });
  });

  test("several painting placings: the count, then a card for each placing in order", () => {
    const painting = (position: number, eventName: string) => ({
      playerId: 1, eventId: position, eventName, category: "Best Painted", position, model: null, imageKey: null,
    });
    const cards = buildCards({ ...emptyInputs, paintings: [painting(1, "A"), painting(2, "B"), painting(3, "C")] });
    const awards = cards.filter((c): c is Extract<Card, { key: "PAINTING_AWARD" }> => c.key === "PAINTING_AWARD");
    expect(awards.map((c) => [c.award.event.name, c.award.position])).toEqual([["A", 1], ["B", 2], ["C", 3]]);
    const first = keys(cards).indexOf("PAINTING");
    expect(keys(cards).slice(first, first + 4)).toEqual(["PAINTING", "PAINTING_AWARD", "PAINTING_AWARD", "PAINTING_AWARD"]);
    expect(find(cards, "PAINTING")!.awards).toHaveLength(3);
  });

  test("a single painting placing has no count card", () => {
    const cards = buildCards({
      ...emptyInputs,
      paintings: [{ playerId: 1, eventId: 1, eventName: "E", category: "Best Painted", position: 1, model: null, imageKey: null }],
    });
    expect(keys(cards)).toContain("PAINTING_AWARD");
    expect(keys(cards)).not.toContain("PAINTING");
  });

  test("no painting cards without placings", () => {
    expect(keys(buildCards(emptyInputs))).not.toContain("PAINTING_AWARD");
    expect(keys(buildCards(emptyInputs))).not.toContain("PAINTING");
  });

  test("a painting challenge entry gets a card before the painting awards", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result()],
      paintings: [{ playerId: 1, eventId: 1, eventName: "E", category: "Best Painted", position: 1, model: null, imageKey: null }],
      paintingChallenge: { entry: { playerId: 1, pledgeSs: 11, paintedSs: 324 }, months: 11 },
    });
    expect(find(cards, "PAINTING_CHALLENGE")).toEqual({
      key: "PAINTING_CHALLENGE",
      pledge: { name: "Enforcer", ss: 11 },
      paintedSs: 324,
      ssPerMonth: 29.5,
    });
    expect(keys(cards).indexOf("PAINTING_CHALLENGE")).toBe(keys(cards).indexOf("PAINTING_AWARD") - 1);
    expect(find(cards, "SUMMARY")!.paintedSs).toBe(324);
  });

  test("painting challenge only: just the challenge card, no intro or summary", () => {
    const cards = buildCards({
      ...emptyInputs,
      paintingChallenge: { entry: { playerId: 1, pledgeSs: 6, paintedSs: 120 }, months: 11 },
    });
    expect(keys(cards)).toEqual(["PAINTING_CHALLENGE"]);
  });

  test("painting challenge only, with achievements: that card too, still no intro or summary", () => {
    const cards = buildCards({
      ...emptyInputs,
      paintingChallenge: { entry: { playerId: 1, pledgeSs: 6, paintedSs: 120 }, months: 11 },
      achievements: [{ playerId: 1, id: "PAINTER", name: "Painter", imageKey: null }],
    });
    expect(keys(cards)).toEqual(["PAINTING_CHALLENGE", "ACHIEVEMENTS"]);
  });

  test("painting challenge and painting awards but no games: no intro or summary", () => {
    const cards = buildCards({
      ...emptyInputs,
      paintings: [{ playerId: 1, eventId: 1, eventName: "E", category: "Best Painted", position: 1, model: null, imageKey: null }],
      paintingChallenge: { entry: { playerId: 1, pledgeSs: 6, paintedSs: 120 }, months: 11 },
    });
    expect(keys(cards)).toEqual(["PAINTING_CHALLENGE", "PAINTING_AWARD"]);
  });

  test("an organiser in the painting challenge keeps intro and summary", () => {
    const cards = buildCards({
      ...emptyInputs,
      paintingChallenge: { entry: { playerId: 1, pledgeSs: 6, paintedSs: 120 }, months: 11 },
      organised: [{ playerId: 1, eventId: 1, eventName: "My Event", date: "2026-02-01", players: 12 }],
    });
    expect(keys(cards)).toEqual(["INTRO", "PAINTING_CHALLENGE", "ORGANISED", "SUMMARY"]);
  });

  test("no painting challenge card without an entry", () => {
    const cards = buildCards(emptyInputs);
    expect(keys(cards)).not.toContain("PAINTING_CHALLENGE");
    expect(find(cards, "SUMMARY")).not.toHaveProperty("paintedSs");
  });

  test("every card it builds passes the schema", () => {
    const cards = buildCards({
      ...emptyInputs,
      results: [result({ place: 1 }), result({ place: 2, faction: GLD, venue: null }), result({ place: null })],
      rankings: [{ playerId: 1, rank: 3, date: "2026-05-01", totalPlayers: 40 }],
      paintings: [
        { playerId: 1, eventId: 1, eventName: "E", category: "Best Painted", position: 1, model: "Seamus", imageKey: "painting/abc" },
        { playerId: 1, eventId: 2, eventName: "F", category: "Best Crew", position: 2, model: null, imageKey: null },
      ],
      organised: [{ playerId: 1, eventId: 1, eventName: "E", date: "2026-02-01", players: 12 }],
      achievements: [{ playerId: 1, id: "X", name: "X", imageKey: "achievement/x" }],
      paintingChallenge: { entry: { playerId: 1, pledgeSs: 11, paintedSs: 324 }, months: 11 },
      mastersInvitation: { accepted: false, invited: 16 },
    });
    expect(cards).toHaveLength(16);
    for (const card of cards) expect(cardSchema.safeParse(card).success, card.key).toBe(true);
  });
});

describe("buildAllDecks", () => {
  test("percentile is relative to everyone who played", () => {
    const data: YearData = {
      players: [
        { id: 1, name: "One", discordId: null },
        { id: 2, name: "Two", discordId: null },
        { id: 3, name: "Organiser", discordId: null },
      ],
      results: [result({ playerId: 1 }), result({ playerId: 1 }), result({ playerId: 2 })],
      paintings: [],
      paintingChallenge: [],
      months: 11,
      mastersInvitations: [],
      organised: [{ playerId: 3, eventId: 1, eventName: "E", date: "2026-01-01", players: 5 }],
      rankings: [],
      factionRanks: [{ playerId: 1, factionCode: "RESSERS", rank: 2 }],
      achievements: [],
      teams: [],
    };
    const decks = buildAllDecks(data);
    const intro = (id: number) => decks.get(id)!.find((c) => c.key === "INTRO") as Extract<Card, { key: "INTRO" }>;
    expect(intro(1).percentile).toBe(50);
    expect(intro(2).percentile).toBe(0);
    expect(intro(3).eventsPlayed).toBe(0);
  });
});

describe("buildAllDecks painting challenge", () => {
  test("entrants with a deck get the card, averaged over the window's months", () => {
    const data: YearData = {
      players: [1, 2].map((id) => ({ id, name: `P${id}`, discordId: null })),
      results: [1, 2].map((playerId) => result({ playerId })),
      paintings: [],
      paintingChallenge: [
        { playerId: 1, pledgeSs: 21, paintedSs: 693 },
        // No deck, so no card.
        { playerId: 99, pledgeSs: 21, paintedSs: 500 },
      ],
      months: 11,
      mastersInvitations: [],
      organised: [],
      rankings: [],
      factionRanks: [],
      achievements: [],
      teams: [],
    };
    const decks = buildAllDecks(data);
    const challenge = (id: number) =>
      decks.get(id)!.find((c) => c.key === "PAINTING_CHALLENGE") as Extract<Card, { key: "PAINTING_CHALLENGE" }> | undefined;
    expect(challenge(1)).toEqual({
      key: "PAINTING_CHALLENGE",
      pledge: { name: "Master", ss: 21 },
      paintedSs: 693,
      ssPerMonth: 63,
    });
    expect(challenge(2)).toBeUndefined();
    expect(decks.has(99)).toBe(false);
  });
});

describe("buildAllDecks Masters invitations", () => {
  test("invitees with a deck get the card, counting every invitation", () => {
    const data: YearData = {
      players: [1, 2, 3].map((id) => ({ id, name: `P${id}`, discordId: null })),
      results: [1, 2, 3].map((playerId) => result({ playerId })),
      paintings: [],
      paintingChallenge: [],
      months: 11,
      mastersInvitations: [
        { playerId: 1, accepted: true },
        { playerId: 2, accepted: false },
        // No deck, but still counts towards how many were invited.
        { playerId: 99, accepted: true },
      ],
      organised: [],
      rankings: [],
      factionRanks: [],
      achievements: [],
      teams: [],
    };
    const decks = buildAllDecks(data);
    const masters = (id: number) => decks.get(id)!.find((c) => c.key === "MASTERS_INVITATION");
    expect(masters(1)).toEqual({ key: "MASTERS_INVITATION", invited: 3, accepted: true });
    expect(masters(2)).toEqual({ key: "MASTERS_INVITATION", invited: 3, accepted: false });
    expect(masters(3)).toBeUndefined();
  });
});

describe("monthsBetween", () => {
  test("counts whole months to the cutoff", () => {
    expect(monthsBetween("2026-01-01", "2026-12-01")).toBe(11);
    expect(monthsBetween("2026-01-01", "2027-01-01")).toBe(12);
  });
  test("is at least 1", () => {
    expect(monthsBetween("2026-01-01", "2026-01-15")).toBe(1);
  });
});

describe("site contract", () => {
  test("the site's fixture deck passes the backend schema", () => {
    const path = join(__dirname, "../../../../site/src/buried/2026/fixture.json");
    const fixture = JSON.parse(readFileSync(path, "utf8")) as { key: string }[];
    // One of every card kind, so a new kind can't skip the contract.
    expect([...new Set(fixture.map((c) => c.key))].sort()).toEqual(Object.values(CardKey).sort());
    for (const card of fixture) expect(cardSchema.safeParse(card).success, card.key).toBe(true);
  });
});
