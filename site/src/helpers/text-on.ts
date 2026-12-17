/** WCAG relative luminance of a #rrggbb colour, or null if it isn't one. */
export function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1]!, 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Black-ish or white text, whichever reads better on `hex` (e.g. a faction
 * colour). Falls back to `fallback` for anything that isn't a hex colour.
 */
export function textOn(hex: string, fallback = '#ffffff'): string {
  const l = luminance(hex)
  if (l === null) return fallback
  return l > 0.4 ? '#15110e' : '#ffffff'
}

/** WCAG contrast ratio between two #rrggbb colours (1 to 21), or null if either isn't one. */
export function contrast(a: string, b: string): number | null {
  const la = luminance(a)
  const lb = luminance(b)
  if (la === null || lb === null) return null
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** `hex` with each channel scaled down by `amount` (0.3 = 30% darker). */
export function darken(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16)
  const scale = (c: number) => Math.round(c * (1 - amount)).toString(16).padStart(2, '0')
  return `#${scale((n >> 16) & 255)}${scale((n >> 8) & 255)}${scale(n & 255)}`
}

/** `hex` with `amount` of white laid over it (0.1 = 10% white). */
export function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, '0')
  return `#${mix((n >> 16) & 255)}${mix((n >> 8) & 255)}${mix(n & 255)}`
}
