import { Component, type ReactNode } from 'react'

// Stands in for the 3D view while it can't be drawn. Its button goes with it, so someone using the keyboard, whose click
// has no detail, goes on from the tools above the view rather than from the top of the page.
export function ViewCard({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  const toTools = () => document.querySelector<HTMLElement>('.viewport-bars [aria-pressed="true"]')?.focus()
  return <div className="view-failed glass" role="alert">
    <p>{children}</p>
    <button type="button" onClick={event => { onRetry(); if (!event.detail) setTimeout(toTools) }}>Show the view again</button>
  </div>
}

// Whether this browser can draw in 3D at all: WebGL can be switched off, or missing without graphics acceleration.
const canDraw = () => {
  const gl = document.createElement('canvas').getContext('webgl2')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return Boolean(gl)
}

type State = { failed: 'error' | 'no WebGL' | null }

// If drawing the 3D view ever fails, only the view gives way. Without this, an error there takes the whole page down,
// unsaved model and all: in 0.20.0 the cells of a disk of about 4,700 vertices did. onFail pauses growth, which nobody
// can see, so the project can be saved at once, and goes back to the plain surface, the simplest way to draw it, so an
// error in the cells doesn't come straight back, now or when the project is opened again.
export class ViewBoundary extends Component<{ children: ReactNode; onFail: () => void }, State> {
  state: State = { failed: null }
  static getDerivedStateFromError(): State { return { failed: canDraw() ? 'error' : 'no WebGL' } }
  componentDidCatch() { this.props.onFail() }
  render() {
    if (!this.state.failed) return this.props.children
    return <ViewCard onRetry={() => this.setState({ failed: null })}>{this.state.failed === 'no WebGL'
      ? "This browser can't draw the 3D view right now, because WebGL is off or unavailable. Your model is safe: save the project, then restart the browser, or turn on graphics acceleration in its settings."
      : 'The 3D view stopped because of an error, so growth is paused. Your model is safe: save the project, then show the view again, as a plain surface. If it stops again, reload the page and open the project.'}</ViewCard>
  }
}
