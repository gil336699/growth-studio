import { Component, type ReactNode } from 'react'

// If drawing the 3D view ever fails, only the view gives way. Without this, an error there takes the whole page down,
// unsaved model and all: in 0.20.0 the cells of a disk of about 8,000 vertices did.
export class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <div className="view-failed glass" role="alert">
      <p>The 3D view stopped because of an error. Your model is safe: save the project, then show the view again. If it stops again, reload the page and open the project.</p>
      <button type="button" onClick={() => this.setState({ failed: false })}>Show the view again</button>
    </div>
  }
}
