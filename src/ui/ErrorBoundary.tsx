import { Component, type ReactNode } from 'react';
import { downloadBackup } from '../data/backup';

/** If any screen throws while rendering, show a way out instead of a blank page. Your data is untouched. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('Planner crashed while rendering', error);
  }
  private exportData = () => void downloadBackup();
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="center">
        <div className="auth" role="alert">
          <h1>Something went wrong</h1>
          <p className="muted">Planner hit an error while drawing this screen. Your tasks are safe: they're saved on this device and synced.</p>
          <pre className="crash">{this.state.error.message}</pre>
          <div className="row">
            <button className="btn primary" onClick={() => location.reload()}>Reload</button>
            <button className="btn" onClick={this.exportData}>Download a backup</button>
          </div>
        </div>
      </div>
    );
  }
}
