import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { shouldRegisterServiceWorker } from './utils/serviceWorkerPolicy';

createRoot(document.getElementById('root')!).render(<App />);

if (
  'serviceWorker' in navigator
  && shouldRegisterServiceWorker(import.meta.env.PROD, import.meta.env.MODE)
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
    }).catch((error: unknown) => {
      console.warn('Wordloom could not register its offline app shell.', error);
    });
  });
}
