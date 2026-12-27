// A finger that lands on a slider may be there to scroll the page. The browser moves the slider at once, so scrolling a
// long panel changed settings on the way. Here a slider's change waits until the finger has gone sideways, or left again
// as in a tap; once the page scrolls instead, the change is dropped.
const SIDEWAYS = 8

// One finger's touch of a slider, without the page: whether a change may go through yet.
export function sliderTouch() {
  let start: { x: number; y: number; wanted: string | null } | null = null, sliding = false
  return {
    down(x: number, y: number) { start = { x, y, wanted: null }; sliding = false },
    move(x: number, y: number) {
      const across = start ? Math.abs(x - start.x) : 0
      if (start && across >= SIDEWAYS && across > Math.abs(y - start.y)) sliding = true
    },
    // False holds the change back and remembers what the finger pointed at.
    change(value: string) {
      if (!start || sliding) return true
      start.wanted = value
      return false
    },
    // The finger left: what a tap asked for, or null after a drag.
    up(x: number, y: number) {
      const wanted = start && !sliding && Math.hypot(x - start.x, y - start.y) < SIDEWAYS ? start.wanted : null
      start = null
      return wanted
    },
    cancel() { start = null },
  }
}

const sliderOf = (event: Event) => event.target instanceof HTMLInputElement && event.target.type === 'range' ? event.target : null
// Past React's own record of the value, so that React sees the next change as one.
const setValue = (slider: HTMLInputElement, value: string) => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, value)

// Guards every slider on the page. Returns how to stop.
export function guardTouchSliders(page: Document) {
  const touch = sliderTouch()
  let held: { slider: HTMLInputElement; value: string } | null = null
  const down = (event: PointerEvent) => {
    const slider = sliderOf(event)
    if (event.pointerType !== 'touch' || !slider) return
    held = { slider, value: slider.value }
    touch.down(event.clientX, event.clientY)
  }
  const move = (event: PointerEvent) => { if (event.pointerType === 'touch') touch.move(event.clientX, event.clientY) }
  const input = (event: Event) => {
    if (!held || sliderOf(event) !== held.slider || touch.change(held.slider.value)) return
    event.stopImmediatePropagation()
    setValue(held.slider, held.value)
  }
  const up = (event: PointerEvent) => {
    if (event.pointerType !== 'touch' || !held) return
    const { slider } = held, wanted = touch.up(event.clientX, event.clientY)
    held = null
    if (wanted !== null && wanted !== slider.value) { setValue(slider, wanted); slider.dispatchEvent(new Event('input', { bubbles: true })) }
  }
  const cancel = () => { touch.cancel(); held = null }
  const listeners: [string, (event: never) => void][] = [['pointerdown', down], ['pointermove', move], ['input', input], ['change', input], ['pointerup', up], ['pointercancel', cancel]]
  for (const [name, listener] of listeners) page.addEventListener(name, listener as EventListener, true)
  return () => { for (const [name, listener] of listeners) page.removeEventListener(name, listener as EventListener, true) }
}
