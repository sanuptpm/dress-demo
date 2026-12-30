import { Component, type ErrorInfo, type ReactNode } from 'react'

/** If a page crashes, show a way back instead of a blank screen (and log it for whoever looks at the console). */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed:', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    // A new version of the site was published while this tab was open: its old files are gone, so reload
    const stale = /dynamically imported module|Loading chunk|Importing a module script failed/i.test(String(this.state.error?.message))
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center">
        <div className="max-w-sm">
          <p className="font-display text-3xl font-semibold">Something went wrong</p>
          <p className="mt-2 text-stone-600">{stale ? 'The shop was just updated. Reload to get the new version.' : 'Sorry, this page ran into a problem. Reloading usually fixes it.'}</p>
          <div className="mt-6 flex justify-center gap-2">
            <button type="button" onClick={() => window.location.reload()} className="h-11 rounded-full bg-ink px-5 text-sm font-medium text-white">Reload</button>
            <a href="#/" className="inline-flex h-11 items-center rounded-full border border-stone-300 px-5 text-sm font-medium">Home</a>
          </div>
        </div>
      </div>
    )
  }
}
