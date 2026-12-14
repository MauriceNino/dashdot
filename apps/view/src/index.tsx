import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { App } from './App';
import { PageDataProvider } from './services/page-data';
import './index.css';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement,
);
root.render(
  <StrictMode>
    <PageDataProvider>
      <App />
    </PageDataProvider>
  </StrictMode>,
);
