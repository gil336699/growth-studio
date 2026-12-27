import { describe, expect, it } from 'vitest'
import { sliderTouch } from './touchSliders'

describe('a finger on a slider', () => {
  it('changes nothing while it scrolls the page', () => {
    const touch = sliderTouch()
    touch.down(100, 300)
    // The browser has already moved the slider to where the finger landed.
    expect(touch.change('0.5')).toBe(false)
    // Up the page, drifting sideways as a thumb does.
    for (const [x, y] of [[102, 285], [106, 260], [112, 220]]) { touch.move(x, y); expect(touch.change('0.6')).toBe(false) }
    touch.cancel()
    // The next change, by key or mouse, is an ordinary one.
    expect(touch.change('0.7')).toBe(true)
  })

  it('changes it from 8 px sideways on, and to the end of the drag', () => {
    const touch = sliderTouch()
    touch.down(100, 300)
    touch.move(107, 301)
    expect(touch.change('0.52')).toBe(false)
    touch.move(108, 302)
    expect(touch.change('0.53')).toBe(true)
    // Once it slides, it follows the finger wherever it goes.
    touch.move(110, 360)
    expect(touch.change('0.54')).toBe(true)
    expect(touch.up(110, 360)).toBeNull()
  })

  it('sets what a tap points at', () => {
    const touch = sliderTouch()
    touch.down(100, 300)
    expect(touch.change('0.9')).toBe(false)
    expect(touch.up(101, 302)).toBe('0.9')
    // A drag that ends where it began isn't one: the slider is where the drag left it.
    touch.down(100, 300)
    expect(touch.change('0.9')).toBe(false)
    touch.move(130, 300)
    expect(touch.change('1')).toBe(true)
    touch.move(101, 300)
    expect(touch.change('0.91')).toBe(true)
    expect(touch.up(101, 300)).toBeNull()
    // A tap that changed nothing asks for nothing.
    touch.down(100, 300)
    expect(touch.up(100, 300)).toBeNull()
  })
})
