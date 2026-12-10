import { Component } from 'react';
import api from '../../api/axios';
import { captureException } from '../../services/monitoring';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) {
    captureException(error, {
      path: window.location.pathname,
      componentStack: info?.componentStack,
    });
    api.post('/v1/operations/client-error', {
      message: error?.message || 'Page failed to render',
      path: window.location.pathname,
      componentStack: info?.componentStack,
    }).catch(() => {});
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <main className="error-fallback" role="alert">
      <img src="/iqas-training-mark.svg" alt="IQAS" />
      <p className="eyebrow">Something went wrong</p>
      <h1>This page could not be displayed.</h1>
      <p>Your information is safe. Reload the page, or return to the IQAS home page.</p>
      <div className="hero-actions">
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
        <a className="btn btn-secondary" href="/">Return home</a>
      </div>
    </main>;
  }
}
