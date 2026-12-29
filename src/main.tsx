import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from './lib/state';
import App from './App';
import { initializeNativeExperience } from './lib/native';
import './styles.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  initializeNativeExperience();
  createRoot(rootEl).render(
    <React.StrictMode>
      <BrowserRouter>
        <AppProvider>
          <App />
        </AppProvider>
      </BrowserRouter>
    </React.StrictMode>,
  );
}
