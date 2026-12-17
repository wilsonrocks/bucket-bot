import { contrast, darken, lighten } from '#/helpers/text-on'

/**
 * The colours of the 2026 cards, and the rules that keep text on them
 * readable: every piece of text reaches WCAG AA against its background,
 * including where the sheen lightens it.
 */

export const INK = '#15110e'
export const BONE = '#f1e9d8'
export const WHITE = '#ffffff'
export const GOLD = '#c9a227'
export const MUTED = '#a89f8e'

/** Every faction's colour (faction.hex_code), round the colour wheel: Guild, Ten Thunders, Outcasts, Bayou, Ressers, Explorers, Arcanists, Neverborn. */
export const ALL_FACTION_COLOURS = ['#cf1e24', '#ee6626', '#cdae1c', '#996431', '#469a44', '#009797', '#0089c8', '#8558a5']

/** Text on a card face must reach WCAG AA for normal text. */
export const MIN_CONTRAST = 4.5

/** How much white the picture's sheen adds at its brightest, top left. */
export const SHEEN_HIGHLIGHT = 0.06

/** The lower of `fg`'s contrast with `bg` and with `bg` under the sheen's highlight. */
export function worstContrast(fg: string, bg: string): number {
  return Math.min(contrast(fg, bg) ?? 0, contrast(fg, lighten(bg, SHEEN_HIGHLIGHT)) ?? 0)
}

const reads = (fg: string, bg: string) => worstContrast(fg, bg) >= MIN_CONTRAST

/**
 * A faction colour as a card background: darkened only as far as it takes
 * for cream or white text to read on it, so it stays as close to the
 * faction's own colour as it can.
 */
export function cardColour(hex: string): string {
  for (let step = 0; step < 90; step++) {
    const bg = darken(hex, step / 100)
    if (reads(BONE, bg) || reads(WHITE, bg)) return bg
  }
  return INK
}

/** The colours text on a face uses, chosen to read on its background. */
export interface Palette {
  /** Body text: cream, else white, else ink: the first that reads. */
  fg: string
  /** Eyebrows, labels and asides: grey where it reads, else the body colour. */
  muted: string
  /** Highlights such as player counts: gold where it reads, else the body colour. */
  accent: string
}

export function paletteOn(bg: string): Palette {
  // A gradient (the factions card) is tinted dark, so cream reads on it.
  if (!bg.startsWith('#')) return { fg: BONE, muted: BONE, accent: BONE }
  const fg =
    [BONE, WHITE, INK].find((c) => reads(c, bg)) ??
    (worstContrast(WHITE, bg) >= worstContrast(INK, bg) ? WHITE : INK)
  return {
    fg,
    muted: reads(MUTED, bg) ? MUTED : fg,
    accent: reads(GOLD, bg) ? GOLD : fg,
  }
}
