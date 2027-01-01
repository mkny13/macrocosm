import { Component, type ErrorInfo, type ReactNode } from 'react';
import { recordError } from '../feedback/errors.ts';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReload?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** Catches render errors around the game without clearing the player's save. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    recordError('error', [error], error.stack);
  }

  private handleReload = (): void => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <main className="title" role="alert">
          <h1>Something went wrong</h1>
          <p className="tagline">
            The council hit an unexpected error. Your save is still in storage.
          </p>
          <button type="button" className="primary" onClick={this.handleReload}>
            Reload
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
