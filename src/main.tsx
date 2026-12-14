import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { DesktopProvider } from './lib/store';

createRoot(document.getElementById('root') as HTMLElement).render(
  <DesktopProvider>
    <App />
  </DesktopProvider>,
);
