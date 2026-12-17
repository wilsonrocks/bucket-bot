import {
  Children,
  createContext,
  isValidElement,
  useContext,
  type ReactNode,
} from "react";
import { toOrdinal } from "#/helpers/to-ordinal";
import type { BuriedEvent, Card, SummaryCard } from "./cards";
import {
  cornerSuits,
  fateOf,
  SUIT_ICONS,
  SUITS,
  type Fate,
  type FateSuit,
} from "./fate";
import {
  ALL_FACTION_COLOURS,
  BONE,
  cardColour,
  GOLD,
  INK,
  paletteOn,
  SHEEN_HIGHLIGHT,
  type Palette,
} from "./palette";

/**
 * The face of each 2026 card. All copy lives here.
 * Sizes use container-query units, so a card scales with the deck.
 */

/** The card stock round the picture, where the corner indices sit. */
export const STOCK = "#f4ecd8";
/** The stock's shaded edge: light catches the top left and falls off to the bottom right. */
export const STOCK_SHADE = "#e6dbc0";
const PAPER = `linear-gradient(155deg, #fbf6ea, ${STOCK} 45%, ${STOCK_SHADE})`;
/** A soft sheen over the picture, so it reads as printed card rather than a flat panel. */
const SHEEN = `linear-gradient(155deg, rgb(255 255 255 / ${SHEEN_HIGHLIGHT}), transparent 40%, transparent 60%, rgb(0 0 0 / 0.2))`;
/** Medal colours for 1st, 2nd and 3rd. */
export const MEDALS: Record<number, string> = {
  1: GOLD,
  2: "#c4c8cf",
  3: "#cd7f32",
};

const ASSETS_URL = import.meta.env.VITE_ASSETS_URL;

/** Team ranking points are the sum of the top this-many members' points (backend topPlayersPerTeam). */
const TEAM_SCORING_SIZE = 5;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

const PaletteContext = createContext<Palette>(paletteOn(INK));

function Face({ bg = INK, children }: { bg?: string; children: ReactNode }) {
  const palette = paletteOn(bg);
  return (
    <PaletteContext.Provider value={palette}>
      <div
        className="flex h-full w-full px-[3cqw]"
        style={
          bg.startsWith("#")
            ? { backgroundColor: bg, backgroundImage: SHEEN, color: palette.fg }
            : { background: `${SHEEN}, ${bg}`, color: palette.fg }
        }
      >
        <div className="flex flex-1 flex-col justify-center px-[6cqw] py-[5cqw]">
          {reveal(children)}
        </div>
      </div>
    </PaletteContext.Provider>
  );
}

// The stat itself (a <Big>, or anything marked data-stat) fades in first,
// then, after a pause, the words one after another. Anything marked
// data-late is a punchline: it waits a beat longer, after everything before
// it. Layout order is unchanged; only the timing is.
const REVEAL_START = 0.07;
const REVEAL_STEP = 0.17;
const STAT_PAUSE = 0.33;
const LATE_PAUSE = 0.8;

function reveal(children: ReactNode) {
  const pieces = Children.toArray(children);
  const flag = (child: ReactNode, name: "data-stat" | "data-late") =>
    isValidElement<Partial<Record<typeof name, boolean>>>(child) &&
    child.props[name] === true;
  const isStat = pieces.map(
    (child) =>
      (isValidElement(child) && child.type === Big) || flag(child, "data-stat"),
  );
  const stats = isStat.filter(Boolean).length;
  let wordAt = 0;
  let statAt = 0;
  let late = 0;
  return pieces.map((child, i) => {
    if (!isStat[i] && flag(child, "data-late")) late += LATE_PAUSE;
    const delay = isStat[i]
      ? REVEAL_START + statAt++ * REVEAL_STEP
      : REVEAL_START +
        stats * REVEAL_STEP +
        STAT_PAUSE +
        late +
        wordAt++ * REVEAL_STEP;
    return (
      <div
        key={i}
        className="buried-fade"
        style={{ animationDelay: `${delay}s` }}
      >
        {child}
      </div>
    );
  });
}

function Eyebrow({ children }: { children: ReactNode }) {
  const { muted } = useContext(PaletteContext);
  return (
    <p
      className="mb-[1.5cqw] text-[5.5cqw] tracking-[0.12em] uppercase"
      style={{ color: muted }}
    >
      {children}
    </p>
  );
}

/** "Resurrectionists" is too long a word for a headline; the rest fit. */
const headlineFactionName = (faction: { code: string; name: string }) =>
  faction.code === "RESSERS" ? "Ressers" : faction.name;

const Big = ({
  children,
  size = "text-[24cqw]",
}: {
  children: ReactNode;
  size?: string;
}) => (
  <p className={`${size} leading-none font-black tracking-tight`}>{children}</p>
);

const Line = ({
  children,
  small = false,
  "data-late": late = false,
}: {
  children: ReactNode;
  small?: boolean;
  /** A punchline: reveal() fades it in a beat after the rest, and it sits further down. */
  "data-late"?: boolean;
}) => (
  <p
    className={`${late ? "mt-[6cqw]" : "mt-[2cqw]"} font-bold leading-tight ${small ? "text-[6cqw]" : "text-[7cqw]"}`}
  >
    {children}
  </p>
);

function EventList({
  events,
  showPlace = false,
  max = 5,
}: {
  events: BuriedEvent[];
  showPlace?: boolean;
  max?: number;
}) {
  const { muted, accent } = useContext(PaletteContext);
  return (
    <ul className="mt-[3.5cqw] text-[5.5cqw]">
      {events.slice(0, max).map((e) => (
        <li
          key={e.id}
          className="flex items-baseline justify-between gap-[2cqw] border-b py-[1cqw]"
          style={{ borderColor: `${muted}40` }}
        >
          <span className="min-w-0 leading-tight break-words">{e.name}</span>
          {showPlace && e.place !== undefined && MEDALS[e.place] ? (
            // A medal-coloured badge, with ink on it, reads on any card.
            <span
              className="shrink-0 rounded-[1cqw] px-[1.5cqw] font-bold"
              style={{ background: MEDALS[e.place], color: INK }}
            >
              {toOrdinal(e.place)}
            </span>
          ) : (
            <span className="shrink-0 font-bold" style={{ color: accent }}>
              {showPlace && e.place !== undefined
                ? toOrdinal(e.place)
                : `${e.players} players`}
            </span>
          )}
        </li>
      ))}
      {events.length > max && (
        <li className="mt-[1cqw]" style={{ color: muted }}>
          + {events.length - max} more
        </li>
      )}
    </ul>
  );
}

export function summaryStats(card: SummaryCard): [string, string][] {
  const stats: [string, string][] = [
    ["events", `${card.eventsPlayed}`],
    ["games", `${card.gamesPlayed}`],
  ];
  if (card.finalRank !== undefined)
    stats.push(["ranking", `#${card.finalRank}`]);
  if (card.wins > 0) stats.push(["wins", `${card.wins}`]);
  if (card.podiums > 0) stats.push(["podiums", `${card.podiums}`]);
  if (card.paintingAwards > 0)
    stats.push(["painting awards", `${card.paintingAwards}`]);
  if (card.paintedSs !== undefined && card.paintedSs > 0)
    stats.push(["SS painted", `${card.paintedSs}`]);
  if (card.eventsOrganised > 0)
    stats.push(["events organised", `${card.eventsOrganised}`]);
  if (card.venues > 0) stats.push(["venues", `${card.venues}`]);
  return stats.slice(0, 8);
}

/**
 * A playing card from the Fate Deck: value and suit in two opposite corners
 * of the card stock, and the card's own design as the picture in the middle.
 */
export function CardFace({
  card,
  year,
  index,
}: {
  card: Card;
  year: number;
  /** The card's position in the deck, which picks its suit. */
  index: number;
}) {
  const fate = fateOf(card, index);
  const bg = backgroundOf(card, fate);
  // The corners match the picture, except Jokers, which keep their red or black.
  const colour = fate.value === undefined ? SUITS[fate.suit].colour : bg;
  return (
    <div
      className="relative h-full w-full"
      style={{ backgroundColor: STOCK, backgroundImage: PAPER }}
    >
      <CornerIndex
        fate={fate}
        colour={colour}
        className="top-[2.4cqw] left-0"
      />
      <CornerIndex
        fate={fate}
        colour={colour}
        className="right-0 bottom-[2.4cqw] rotate-180"
      />
      <div className="@container absolute inset-x-[15.75cqw] inset-y-0">
        <CardPicture card={card} year={year} bg={bg} />
      </div>
    </div>
  );
}

// Corner values shrink as they get longer, to stay inside the side border.
const VALUE_SIZE = ["text-[9cqw]", "text-[7cqw]", "text-[5cqw]"];

/**
 * Every faction played, evenly spaced (however often each was played), under
 * a dark tint so the writing and the faction bars stay readable on top.
 */
export function factionGradient(colours: string[]): string {
  const stops = colours.length === 1 ? [colours[0], colours[0]] : colours;
  return `linear-gradient(rgb(0 0 0 / 0.5), rgb(0 0 0 / 0.5)), linear-gradient(160deg, ${stops.join(", ")})`;
}

/**
 * The picture's background colour, which the corners match: its suit's
 * colour, unless the card has a colour of its own. The summary, the card
 * most often shared, runs through every faction; other Jokers stay ink.
 */
function backgroundOf(card: Card, { suit }: Fate): string {
  if (card.key === "SUMMARY") return factionGradient(ALL_FACTION_COLOURS);
  if (card.key === "MOST_PLAYED_FACTION")
    return cardColour(card.faction.hexCode);
  return suit === "RED_JOKER" || suit === "BLACK_JOKER"
    ? INK
    : SUITS[suit].colour;
}

function CornerIndex({
  fate,
  colour,
  className,
}: {
  fate: Fate;
  colour: string;
  className: string;
}) {
  const suit = SUITS[fate.suit];
  const label =
    fate.value === undefined ? suit.name : `${fate.value} of ${suit.name}`;
  return (
    <div
      className={`absolute flex w-[15.75cqw] flex-col items-center gap-[0.8cqw] ${className}`}
      style={{ color: colour }}
      role="img"
      aria-label={label}
      title={label}
    >
      <span
        className={`font-serif leading-none font-black ${VALUE_SIZE[Math.min(String(fate.value ?? "J").length, 3) - 1]}`}
      >
        {fate.value ?? "J"}
      </span>
      {fate.value !== undefined ? (
        cornerSuits(fate.suit).map((s) => (
          <SuitIcon key={s} suit={s} className="w-[8.5cqw]" />
        ))
      ) : (
        // The Red Joker carries every suit; the Black Joker none.
        <span className="flex flex-col items-center gap-[0.8cqw]">
          {cornerSuits(fate.suit).map((s) => (
            <SuitIcon key={s} suit={s} className="w-[6.5cqw]" />
          ))}
        </span>
      )}
    </div>
  );
}

/**
 * A suit icon in the corner's colour: the PNG is a single-colour shape on
 * transparent, so it's used as a mask over currentColor rather than shown as is.
 */
function SuitIcon({ suit, className }: { suit: FateSuit; className: string }) {
  const src = SUIT_ICONS[suit];
  return (
    <span
      aria-hidden
      data-suit={suit}
      className={`block aspect-[388/345] bg-current ${className}`}
      style={{
        mask: `url(${src}) center / contain no-repeat`,
        WebkitMask: `url(${src}) center / contain no-repeat`,
      }}
    />
  );
}

function CardPicture({
  card,
  year,
  bg,
}: {
  card: Card;
  year: number;
  /** The picture's background, from backgroundOf. */
  bg: string;
}) {
  switch (card.key) {
    case "INTRO":
      return (
        <Face bg={bg}>
          <Eyebrow>{year}, buried</Eyebrow>
          <Big>{card.gamesPlayed}</Big>
          <Line>games across {plural(card.eventsPlayed, "event")}.</Line>
          {card.percentile >= 50 ? (
            <Line small>More than {card.percentile}% of UK players.</Line>
          ) : card.eventsPlayed === 0 ? (
            <Line small>
              You didn't flip a card at the table this year — but you kept the
              tables running.
            </Line>
          ) : (
            <Line small>Every flip counts. Let's see how they landed.</Line>
          )}
        </Face>
      );

    case "MOST_PLAYED_FACTION": {
      return (
        <Face bg={bg}>
          <Eyebrow>Your main faction</Eyebrow>
          <Big size="text-[14cqw]">{headlineFactionName(card.faction)}</Big>
          <Line>
            You played them{" "}
            {card.events === 1
              ? "once"
              : card.events === 2
                ? "twice"
                : `${card.events} times`}
            , that's {Math.round(card.share * 100)}% of all your events.
          </Line>
        </Face>
      );
    }

    case "FACTIONS": {
      const max = Math.max(...card.factions.map((f) => f.events));
      return (
        <Face bg={factionGradient(card.factions.map((f) => f.faction.hexCode))}>
          <Eyebrow>Spread your bets</Eyebrow>
          <Big size="text-[16cqw]">{card.factions.length} factions</Big>
          <ul className="mt-[4cqw] space-y-[1.6cqw] text-[5cqw]">
            {card.factions.slice(0, 6).map((f) => (
              <li key={f.faction.code}>
                <div className="flex items-baseline justify-between gap-[2cqw] leading-tight">
                  <span className="min-w-0 font-bold break-words">
                    {f.faction.name}
                  </span>
                  <span
                    className="shrink-0"
                    title={
                      f.factionRank !== undefined
                        ? `Ranked #${f.factionRank} Best ${f.faction.name}`
                        : undefined
                    }
                  >
                    {f.factionRank !== undefined
                      ? `#${f.factionRank}`
                      : plural(f.events, "event")}
                  </span>
                </div>
                <span
                  className="mt-[0.8cqw] block h-[2.5cqw] rounded-[1cqw]"
                  style={{
                    background: f.faction.hexCode,
                    width: `${(f.events / max) * 100}%`,
                  }}
                />
              </li>
            ))}
          </ul>
          {card.factions.some((f) => f.factionRank !== undefined) && (
            <p
              className="mt-[3cqw] text-[5.5cqw] leading-tight opacity-85"
              style={{ color: BONE }}
            >
              # = your rank in that faction's Best-of ranking.
            </p>
          )}
        </Face>
      );
    }

    case "VENUES":
      return (
        <Face bg={bg}>
          <Eyebrow>Onward</Eyebrow>
          <Big>{card.venues.length}</Big>
          <Line>
            {card.venues.length === 1 ? "venue" : "venues"} across{" "}
            {plural(card.regions, "region")}.
          </Line>

          <Line small>
            {[...new Set(card.venues.map((v) => v.town))].join(" · ")}
          </Line>

          {card.areaSqMiles !== undefined && (
            <Line small data-late>
              If you were scoring Runic Binding, the area is{" "}
              {card.areaSqMiles.toLocaleString("en-GB")} sq. miles.
            </Line>
          )}
        </Face>
      );

    case "BIGGEST_EVENT":
      return (
        <Face bg={bg}>
          <Eyebrow>Your biggest crowd</Eyebrow>
          <Big>{card.event.players}</Big>
          <Line>players at {card.event.name}.</Line>
          {card.event.place !== undefined && (
            <Line small>You finished {toOrdinal(card.event.place)}.</Line>
          )}
        </Face>
      );

    case "PODIUMS":
      return (
        <Face bg={bg}>
          <Eyebrow>On the podium</Eyebrow>
          <Big>{card.events.length}</Big>
          <Line>
            top-three {card.events.length === 1 ? "finish" : "finishes"}.
          </Line>
          <EventList events={card.events} showPlace />
        </Face>
      );

    case "EVENTS_WON":
      return (
        <Face bg={bg}>
          <Eyebrow>For Gold and Glory</Eyebrow>
          <Big>{card.events.length}</Big>
          <Line>{card.events.length === 1 ? "event won." : "events won."}</Line>
          <EventList events={card.events} />
        </Face>
      );

    case "RANKING":
      return (
        <Face bg={bg}>
          <Eyebrow>Rolling year ranking</Eyebrow>
          <Big>#{card.finalRank}</Big>
          <Line>of {card.totalPlayers} ranked players.</Line>
          {card.bestRank < card.finalRank && (
            <Line small>Peaked at #{card.bestRank}.</Line>
          )}
        </Face>
      );

    case "MASTERS_INVITATION":
      return (
        <Face bg={bg}>
          <Eyebrow>Masters invitation</Eyebrow>
          <Line>You're smashing it, and got invited to Masters.</Line>
          {card.accepted && <Line small>See you there.</Line>}
        </Face>
      );

    case "TEAM": {
      const { fg } = paletteOn(bg);
      const { team } = card;
      return (
        <Face bg={bg}>
          <Eyebrow>Co-Ordinated Attack</Eyebrow>
          {/* Logo and name are one stat, so they fade in together. */}
          <div data-stat>
            {team.teamImageKey ? (
              <img
                src={`${ASSETS_URL}/${team.teamImageKey}-w400.webp`}
                alt={`${team.name} logo`}
                className="mb-[3cqw] max-h-[36cqw] max-w-[60cqw] self-start object-contain"
              />
            ) : (
              <p
                className="mb-[3cqw] self-start rounded-[2cqw] border-[0.6cqw] border-dashed px-[3cqw] py-[2cqw] text-[5.5cqw] font-bold"
                style={{ borderColor: fg }}
              >
                Your team needs a logo!
              </p>
            )}
            <Big size="text-[12cqw]">{team.name}</Big>
          </div>
          {card.rank !== undefined && (
            <Line>
              Ranked #{card.rank}
              {card.totalTeams !== undefined && ` of ${card.totalTeams} teams`}
              {card.points !== undefined &&
                ` · ${Math.round(card.points)} points`}
            </Line>
          )}
          <Line small>
            {plural(card.members, "player")}
            {card.isCaptain ? ", and you're the captain." : "."}
          </Line>
          {card.members < TEAM_SCORING_SIZE && (
            <Line small>
              Try to recruit at least {TEAM_SCORING_SIZE - card.members} more to
              help get the most points in 2027.
            </Line>
          )}
        </Face>
      );
    }

    case "TEAM_REGIONS": {
      const { fg } = paletteOn(bg);
      return (
        <Face bg={bg}>
          <Eyebrow>War for Territory</Eyebrow>
          <Big>{card.regions.length}</Big>
          <Line>
            {card.regions.length === 1 ? "region" : "regions"} where{" "}
            {card.team.name} scored the most points.
          </Line>
          <ul className="mt-[3.5cqw] text-[5.5cqw]">
            {card.regions.slice(0, 6).map((r) => (
              <li
                key={r.name}
                className="flex items-baseline justify-between gap-[2cqw] border-b py-[1cqw]"
                style={{ borderColor: `${fg}40` }}
              >
                <span className="min-w-0 leading-tight break-words">
                  {r.name}
                </span>
                <span className="shrink-0 font-bold">
                  {Math.round(r.points)} pts
                </span>
              </li>
            ))}
          </ul>
        </Face>
      );
    }

    case "PAINTING_CHALLENGE":
      return (
        <Face bg={bg}>
          <Eyebrow>Paint Club</Eyebrow>
          <Big>{card.paintedSs}</Big>
          <Line>soulstones of models painted in the Discord Challenge.</Line>
          <Line>That's {card.ssPerMonth} SS a month.</Line>
          <Line small>
            Pledged {card.pledge.name} ({card.pledge.ss}SS a month).
          </Line>
        </Face>
      );

    // Just the count: each placing follows on its own card, with its photo.
    case "PAINTING":
      return (
        <Face bg={bg}>
          <Eyebrow>Not Just Drybrushing</Eyebrow>
          <Big>{card.awards.length}</Big>
          <Line>
            {card.awards.length === 1 ? "painting award." : "painting awards."}
          </Line>
        </Face>
      );

    case "PAINTING_AWARD": {
      const { award } = card;
      return (
        <Face bg={bg}>
          <Eyebrow>Not Just Drybrushing</Eyebrow>
          {award.paintingImageKey && (
            <img
              src={`${ASSETS_URL}/${award.paintingImageKey}-w800.webp`}
              alt={award.model ?? `${award.category} at ${award.event.name}`}
              className="mb-[3cqw] max-h-[52cqw] self-start rounded-[2cqw] object-cover"
            />
          )}
          <Big size={award.paintingImageKey ? "text-[13cqw]" : "text-[24cqw]"}>
            {toOrdinal(award.position)}
          </Big>
          <Line>{award.category}.</Line>
          <Line small>
            {award.model
              ? `${award.model} · ${award.event.name}`
              : award.event.name}
          </Line>
        </Face>
      );
    }

    case "ORGANISED":
      return (
        <Face bg={bg}>
          <Eyebrow>Debt of gratitude</Eyebrow>
          <Big>{card.events.length}</Big>
          <Line>
            {card.events.length === 1 ? "event" : "events"} organised for{" "}
            {plural(card.playersHosted, "player")}.
          </Line>
          <Line small>Thank you. Seriously. You enable this community.</Line>
        </Face>
      );

    case "ACHIEVEMENTS":
      return (
        <Face bg={bg}>
          <Eyebrow>Unlocked</Eyebrow>
          <Big>{card.achievements.length}</Big>
          <Line>
            {card.achievements.length === 1
              ? "achievement earned."
              : "achievements earned."}
          </Line>
          <Line small>
            {card.achievements
              .slice(0, 5)
              .map((a) => a.name)
              .join(" · ")}
          </Line>
        </Face>
      );

    case "SUMMARY": {
      const { muted } = paletteOn(bg);
      return (
        <Face bg={bg}>
          <Eyebrow>
            {card.playerName}'s {year}
          </Eyebrow>
          <dl
            data-stat
            className="mt-[2cqw] grid grid-cols-2 gap-x-[4cqw] gap-y-[4cqw]"
          >
            {summaryStats(card).map(([label, value]) => (
              // column-reverse packs from the bottom by default; justify-end
              // packs from the top, so values line up across a row even when
              // one label ("painting awards") wraps to two lines.
              <div key={label} className="flex flex-col-reverse justify-end">
                <dt
                  className="text-[5.5cqw] leading-tight"
                  style={{ color: muted }}
                >
                  {label}
                </dt>
                <dd className="text-[11cqw] leading-none font-black">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {card.topFaction && (
            <p className="mt-[5cqw] flex items-center gap-[2cqw] text-[6.2cqw] font-bold">
              <span
                className="inline-block size-[4cqw] rounded-full"
                style={{ background: card.topFaction.hexCode }}
              />
              {card.topFaction.name}
            </p>
          )}
        </Face>
      );
    }
  }
}

/** Short label per card, for aria and page titles. */
export function cardTitle(card: Card): string {
  switch (card.key) {
    case "INTRO":
      return "My year in games";
    case "MOST_PLAYED_FACTION":
      return `My faction: ${card.faction.name}`;
    case "FACTIONS":
      return plural(card.factions.length, "faction");
    case "VENUES":
      return plural(card.venues.length, "venue");
    case "BIGGEST_EVENT":
      return `My biggest event: ${card.event.name}`;
    case "PODIUMS":
      return plural(card.events.length, "podium");
    case "EVENTS_WON":
      return `${plural(card.events.length, "event")} won`;
    case "RANKING":
      return `Ranked #${card.finalRank}`;
    case "MASTERS_INVITATION":
      return "Invited to Masters";
    case "TEAM":
      return `My team: ${card.team.name}`;
    case "TEAM_REGIONS":
      return `${card.team.name} topped ${plural(card.regions.length, "region")}`;
    case "PAINTING_CHALLENGE":
      return `${card.paintedSs} SS painted in the painting challenge`;
    case "PAINTING":
      return plural(card.awards.length, "painting award");
    case "PAINTING_AWARD":
      return `${toOrdinal(card.award.position)} ${card.award.category} at ${card.award.event.name}`;
    case "ORGANISED":
      return `${plural(card.events.length, "event")} organised`;
    case "ACHIEVEMENTS":
      return plural(card.achievements.length, "achievement");
    case "SUMMARY":
      return "My year, Buried";
  }
}
