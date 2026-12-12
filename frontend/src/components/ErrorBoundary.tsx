import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level React error boundary that turns unexpected runtime errors into a
 * calm recovery screen rather than a blank viewport.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error details intentionally withheld from client console logs to avoid leaking user state.
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-12">
          <Card className="w-full max-w-md p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-600">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-neutral-900">Something went wrong</h1>
            <p className="mt-2 text-sm text-neutral-600">
              An unexpected error interrupted this page. Reloading usually resolves it.
            </p>
            <div className="mt-6">
              <Button onClick={this.handleReload}>Reload page</Button>
            </div>
          </Card>
        </main>
      );
    }

    return this.props.children;
  }
}
