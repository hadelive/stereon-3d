import React from 'react';
import { Locale } from '../i18n';

interface StudioErrorBoundaryProps {
  locale: Locale;
  resetKey: string;
  children: React.ReactNode;
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class StudioErrorBoundary extends React.Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  state: StudioErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): StudioErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error'
    };
  }

  componentDidUpdate(prevProps: StudioErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      const vi = this.props.locale === 'vi';
      return (
        <main className="studio-loading" role="alert">
          <div className="error-boundary-box">
            <h2 className="section-heading">
              {vi ? 'Khung hiển thị 3D gặp sự cố' : '3D Studio encountered an error'}
            </h2>
            <p className="body-copy-sm">{this.state.message}</p>
            <button
              type="button"
              className="btn-vermilion"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              {vi ? 'Thử tải lại khung 3D' : 'Reload 3D Studio'}
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
