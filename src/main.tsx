import '@fontsource/tenor-sans/latin-400.css';
import '@fontsource/tenor-sans/latin-ext-400.css';
import '@fontsource-variable/hanken-grotesk/wght.css';
import './styles/index.css';
import { createRoot } from 'react-dom/client';
import { useApp } from './state/store.ts';
import { App } from './ui/App.tsx';
import { isCompact } from './ui/hooks.ts';
import { project } from './config/index.ts';

const hasWebgl = (): boolean => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
};

const { set } = useApp.getState();
if (isCompact()) set({ scene: project.scenes.heroNarrow });
if (new URLSearchParams(location.search).has('flat') || !hasWebgl()) set({ webgl: false, ready: true, introDone: true, skipIntro: true });

createRoot(document.getElementById('root')!).render(<App />);
