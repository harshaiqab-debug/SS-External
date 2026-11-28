import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/** Last-resort screen so a bug never leaves a blank page in the gym. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen sub" role="alert">
        <h1 className="display small">Something went wrong</h1>
        <p className="lede">The app hit a problem. Your saved workouts are still on this phone.</p>
        <p className="muted">{this.state.error.message}</p>
        <div className="actions-row">
          <button className="primary-button" onClick={() => location.reload()}>
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
