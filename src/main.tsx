import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LANG } from './i18n';
import './styles/global.css';
import './styles/paper.css';

// (also decides how CSS upper-cases i: İ in Turkish, I in English)
document.documentElement.lang = LANG;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
