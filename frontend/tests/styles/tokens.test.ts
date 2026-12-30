import { describe, expect, it } from 'vitest'
import tokensCss from '../../src/styles/tokens.css?raw'

function luminance(token: string): number {
  const hex = new RegExp(`--color-${token}: #([0-9a-f]{6});`).exec(tokensCss)?.[1]
  if (!hex) throw new Error(`Colour token "${token}" not found`)

  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(first: string, second: string): number {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('colour contrast (WCAG AA)', () => {
  it.each([
    ['ink', 'canvas'],
    ['ink', 'line'],
    ['ink-secondary', 'canvas'],
    ['ink-secondary', 'surface'],
    ['accent-strong', 'canvas'],
    ['accent-strong', 'accent-soft'],
    ['success-strong', 'success-soft'],
    ['danger', 'canvas'],
    ['danger', 'danger-soft'],
    ['surface', 'accent-strong'],
    ['surface', 'accent-hover'],
    ['surface', 'danger'],
    ['surface', 'danger-hover'],
  ])('%s text on %s is at least 4.5:1', (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5)
  })

  it('form control borders are at least 3:1', () => {
    expect(contrast('line-control', 'surface')).toBeGreaterThanOrEqual(3)
  })
})
