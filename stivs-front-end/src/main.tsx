import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import './styles/motion.css';
import App from './App';
import { RegionProvider } from './context/RegionContext.tsx';
import { AccessProvider } from './context/AccessContext';
import './i18n';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AccessProvider>
        <RegionProvider>
          <App />
        </RegionProvider>
      </AccessProvider>
    </BrowserRouter>
  </StrictMode>,
);
