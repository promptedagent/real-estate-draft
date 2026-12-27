import { createRoot } from 'react-dom/client';
import Experience from './three/Experience.tsx';

createRoot(document.getElementById('root')!).render(
  <div style={{ position: 'fixed', inset: 0 }} data-stage>
    <Experience />
  </div>,
);
