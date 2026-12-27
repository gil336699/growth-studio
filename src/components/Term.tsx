import type { ReactNode } from 'react'

// A word with a dotted underline that explains itself: on hover, when Tab reaches it, and when it's clicked or tapped.
export function Term({ tip, id, children }: { tip: string; id?: string; children: ReactNode }) {
  return <button type="button" className="term" id={id} data-tip={tip}>{children}</button>
}
