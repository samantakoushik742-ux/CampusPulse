import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error) {
    console.error('CampusPulse ErrorBoundary caught:', error);
  }

  private handleResetAndReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // ignore cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--cp-bg)', color: 'var(--cp-text)' }}
      >
        <div className="cp-card max-w-md w-full p-6 space-y-4">
          <div className="flex items-start gap-3">
            <span
              className="p-2 rounded-lg shrink-0"
              style={{ backgroundColor: 'var(--cp-err-bg)', color: 'var(--cp-err-text)' }}
            >
              <AlertTriangle size={18} strokeWidth={1.5} />
            </span>
            <div>
              <h1 className="text-base font-semibold">CampusPulse ran into an error</h1>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--cp-muted)' }}>
                Instead of showing a blank screen, here is what happened. Clearing the offline cache usually fixes stale deploys.
              </p>
            </div>
          </div>

          <pre
            className="font-mono-num text-[11px] p-3 rounded-lg border overflow-x-auto whitespace-pre-wrap"
            style={{
              backgroundColor: 'var(--cp-surface-2)',
              borderColor: 'var(--cp-border)',
              color: 'var(--cp-err-text)',
            }}
          >
            {this.state.message}
          </pre>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cp-btn cp-btn-secondary flex-1 py-2 text-xs flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={13} strokeWidth={1.5} />
              <span>Reload Page</span>
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="cp-btn cp-btn-primary flex-1 py-2 text-xs"
            >
              Clear Cache &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
