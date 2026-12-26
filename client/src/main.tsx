import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found');
}

// Providers and routes are added in the next Phase 8 steps.
createRoot(rootElement).render(<StrictMode />);
