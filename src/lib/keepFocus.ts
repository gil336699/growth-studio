// A control that starts something, such as Step or Built-in brain, is off while that runs, and a browser moves the
// keyboard away from a control that turns off. Someone pressing Step again and again had to start from the top of the
// page each time. This gives the focus back when the control is on again, unless they went elsewhere meanwhile. After a
// click it stays away, so Space still plays rather than pressing Step again.
let watch: MutationObserver | null = null
let waiting: HTMLElement | null = null
let byKey = false

const isOff = (control: HTMLElement) => control.matches(':disabled')
const forget = () => { watch?.disconnect(); watch = waiting = null }

// Focus a control now, or as soon as it's on. A click or a tap, or focus on another control, calls the wait off.
export function focusWhenOn(control: HTMLElement) {
  if (!isOff(control)) control.focus()
  follow(control)
}

function follow(control: HTMLElement) {
  forget()
  let off = isOff(control)
  waiting = control
  watch = new MutationObserver(() => {
    if (isOff(control)) { off = true; return }
    if (off && byKey && document.activeElement === document.body) control.focus()
    off = false
  })
  watch.observe(control, { attributes: true, attributeFilter: ['disabled'] })
}

// Follows whichever control has the focus. Returns the undo.
export function keepFocus() {
  const onFocus = (event: FocusEvent) => {
    if (event.target === waiting) return
    forget()
    if (event.target instanceof HTMLButtonElement) follow(event.target)
  }
  const onKey = () => { byKey = true }
  const onPointer = () => { byKey = false; forget() }
  document.addEventListener('focusin', onFocus)
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('pointerdown', onPointer, true)
  return () => {
    forget()
    document.removeEventListener('focusin', onFocus)
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('pointerdown', onPointer, true)
  }
}
