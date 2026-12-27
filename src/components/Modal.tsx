import { type ReactNode, useEffect, useRef } from 'react'
import { focusWhenOn } from '../lib/keepFocus'

// A modal dialog that takes focus, keeps Tab inside, and returns focus to where it was opened. Everything beside it is
// inert while it's open, so neither a pointer nor a key nor a screen reader reaches the page behind.
export function Modal({ role = 'dialog', labelledBy, describedBy, label, onClose, children }: {
  role?: 'dialog' | 'alertdialog'
  labelledBy?: string
  describedBy?: string
  label?: string
  onClose: () => void
  children: ReactNode
}) {
  const card = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const behind = [...backdrop.current!.parentElement!.children].filter((each): each is HTMLElement => each instanceof HTMLElement && each !== backdrop.current && !each.inert)
    for (const each of behind) each.inert = true
    // Prefer the marked control, even when other buttons come first in the dialog.
    const first = card.current?.querySelector<HTMLElement>('[data-autofocus]') ?? card.current?.querySelector<HTMLElement>('button')
    first?.focus()
    return () => {
      for (const each of behind) each.inert = false
      // Where it was opened can be off for a moment, while what was chosen here runs.
      if (opener && opener !== document.body) focusWhenOn(opener)
    }
  }, [])
  // Every Tab, not only the one at the end: Safari's own Tab skips buttons, and left the dialog for the browser.
  const moveFocus = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab' || !card.current) return
    event.preventDefault()
    const items = [...card.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')].filter(item => !item.matches(':disabled'))
    const at = items.findIndex(item => item === document.activeElement)
    items[event.shiftKey ? (at > 0 ? at : items.length) - 1 : (at + 1) % items.length]?.focus()
  }
  return <div ref={backdrop} className="help-backdrop" role="presentation" onClick={onClose}>
    <div ref={card} className="help-card" role={role} aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}
      aria-label={label} tabIndex={-1} onKeyDown={moveFocus} onClick={event => event.stopPropagation()}>
      {children}
    </div>
  </div>
}
