import { Component, type ReactNode } from 'react';

/** Stands in for the page if it cannot be shown, with a way back to an artwork that can. */
export class Mishap extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mishap">
        <h1>Moiré stopped</h1>
        <p>
          This artwork could not be shown. The link may be damaged. Artworks that you kept in the
          library are still there.
        </p>
        <button
          type="button"
          className="button solid"
          onClick={() => {
            window.history.replaceState(null, '', window.location.pathname);
            window.location.reload();
          }}
        >
          Open the first study
        </button>
      </main>
    );
  }
}
