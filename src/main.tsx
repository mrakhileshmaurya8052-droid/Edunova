import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker immediately so Android Chrome enables app install prompt
registerSW({immediate: true});

createRoot(document.getElementById('root')!).render(<App />);
