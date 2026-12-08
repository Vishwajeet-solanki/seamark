import { Component, type ReactNode } from 'react';

interface Props {
  /** Told once, with the error's message, when drawing the document fails. */
  onError: (message: string) => void;
  children: ReactNode;
}

interface State {
  message: string | null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/**
 * Keeps a crash while drawing a document from leaving a blank page: the page
 * says what failed, and the app is told so it can offer the plain text.
 */
export class PageBoundary extends Component<Props, State> {
  state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    return { message: messageOf(error) };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(messageOf(error));
  }

  render() {
    if (this.state.message === null) return this.props.children;
    return (
      <div className="smk-page-error" role="alert">
        <p>
          <strong>Seamark couldn’t draw this document.</strong>
        </p>
        <p>{this.state.message}</p>
      </div>
    );
  }
}
