import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#10151D] text-[#D9DDE4] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#D9DDE4]">
              Terminal Runtime Recovery
            </h2>
            <p className="text-sm text-[#8D99AE] leading-relaxed">
              An unexpected error occurred while processing data or permissions.
            </p>
            <pre className="text-xs font-mono bg-[#10151D] border border-[#253447] rounded p-3 overflow-x-auto text-[#D66D72]">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] transition-colors"
            >
              Reset View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
