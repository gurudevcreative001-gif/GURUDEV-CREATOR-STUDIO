import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gradient-to-b from-[#ACC0ED] via-[#C9D7F6] to-[#DBE6FB] text-[#000000] flex items-center justify-center p-6">
          <div className="bg-white border border-[#ACC0ED] rounded-3xl max-w-lg w-full p-6 text-center space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.1)]">
            <div className="mx-auto w-12 h-12 rounded-full bg-[#ACC0ED]/35 border border-[#4975B9]/35 flex items-center justify-center text-[#4975B9]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-[#000000]">Something went wrong</h2>
            <p className="text-sm text-[#000000]/75 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="gd-glow-btn-royal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
