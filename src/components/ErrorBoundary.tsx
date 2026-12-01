import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  title?: string;
}
interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[VITmap] render error', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const webgl = /webgl|context/i.test(error.message);
    return (
      <div className="fallback" role="alert">
        <div className="fallback-card">
          <div className="fallback-icon" aria-hidden>
            ⚠
          </div>
          <h1>{this.props.title ?? 'The map hit a snag'}</h1>
          <p>
            {webgl
              ? 'Your browser could not start 3D graphics (WebGL). Try enabling hardware acceleration or another browser.'
              : 'Something went wrong while drawing the campus. Reloading usually fixes it.'}
          </p>
          <code>{error.message.slice(0, 160)}</code>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload map
          </button>
        </div>
      </div>
    );
  }
}
