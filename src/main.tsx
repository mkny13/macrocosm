import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/styles/base.css';
import './ui/styles/layout.css';
import { App } from './ui/App.tsx';
import { ErrorBoundary } from './ui/components/ErrorBoundary.tsx';
import { FeedbackButton } from './ui/components/FeedbackButton.tsx';
import { installErrorLog } from './ui/feedback/errors.ts';

installErrorLog();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <FeedbackButton />
    </StrictMode>,
  );
}
