import { Component, type ReactNode } from 'react';
import { bg } from '../i18n/bg';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fatal">
        <h1>{bg.app.errorTitle}</h1>
        <p>{bg.app.errorBody}</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          {bg.app.reload}
        </button>
      </div>
    );
  }
}
