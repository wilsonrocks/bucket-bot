import { describe, expect, it } from 'vitest'
import { darken } from '#/helpers/text-on'
import { BONE, cardColour, GOLD, INK, MIN_CONTRAST, MUTED, paletteOn, WHITE, worstContrast } from './palette'

const FACTION_COLOURS = ['#0089c8', '#996431', '#009797', '#cf1e24', '#8558a5', '#cdae1c', '#469a44', '#ee6626']

describe('cardColour', () => {
  it.each(FACTION_COLOURS)('darkens %s until its text reads, sheen and all', (hex) => {
    const bg = cardColour(hex)
    expect(worstContrast(paletteOn(bg).fg, bg)).toBeGreaterThanOrEqual(MIN_CONTRAST)
  })

  it('keeps Neverborn and Guild exactly, with white text', () => {
    expect(cardColour('#8558a5')).toBe('#8558a5')
    expect(cardColour('#cf1e24')).toBe('#cf1e24')
    expect(paletteOn('#8558a5').fg).toBe(WHITE)
  })

  it('darkens only as far as it needs to', () => {
    const ressers = cardColour('#469a44')
    expect(ressers).not.toBe('#469a44')
    const step = [...Array(90).keys()].find((i) => darken('#469a44', i / 100) === ressers)!
    expect(worstContrast(WHITE, darken('#469a44', (step - 1) / 100))).toBeLessThan(MIN_CONTRAST)
  })

  it('leaves a colour that already reads alone', () => {
    expect(cardColour(INK)).toBe(INK)
  })
})

describe('paletteOn', () => {
  it('uses cream, grey and gold on ink', () => {
    expect(paletteOn(INK)).toEqual({ fg: BONE, muted: MUTED, accent: GOLD })
  })

  it('uses one text colour for everything on a faction colour, where grey and gold would be faint', () => {
    const { fg, muted, accent } = paletteOn(cardColour('#0089c8'))
    expect([muted, accent]).toEqual([fg, fg])
  })

  it('falls back to ink only on a light colour', () => {
    expect(paletteOn('#cdae1c').fg).toBe(INK)
  })
})
