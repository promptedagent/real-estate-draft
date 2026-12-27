import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { project } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { attachRoute } from '../state/route.ts';
import { useApp } from '../state/store.ts';
import { FloorPanel } from './FloorPanel.tsx';
import { Intro, SkipFlight } from './Intro.tsx';
import { Page } from './Page.tsx';
import { TopBar } from './TopBar.tsx';

const Experience = lazy(() => import('../three/Experience.tsx'));
const Hud = lazy(() => import('./Hud.tsx'));

const withoutModel = () => {
  const s = useApp.getState();
  s.set({ webgl: false, broken: true, ready: true, introDone: true, skipIntro: true });
  // Explorer and tour consist of the model alone.
  if (s.view === 'tour') s.enterTour();
  else if (s.view === 'explore') s.goHome();
};

/** The page stays usable when the 3D code cannot start. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error(error);
    withoutModel();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Scene() {
  const { t } = useTexts();
  const webgl = useApp((s) => s.webgl);
  const view = useApp((s) => s.view);
  const ready = useApp((s) => s.ready);
  const element = useRef<HTMLDivElement>(null);
  const model = webgl && view !== 'home';
  useEffect(() => {
    if (view === 'explore' || view === 'tour') element.current?.focus({ preventScroll: true });
  }, [view]);
  return (
    <div
      ref={element}
      className="scene"
      data-ready={(webgl && ready) || undefined}
      data-stage={model ? '' : undefined}
      role={model ? 'application' : undefined}
      tabIndex={model ? 0 : undefined}
      aria-label={model ? (view === 'tour' ? t.tour.stage : t.explorer.stage) : undefined}
      aria-hidden={model ? undefined : true}
    >
      {webgl && (
        <Guard>
          <Suspense fallback={null}>
            <Experience />
          </Suspense>
        </Guard>
      )}
    </div>
  );
}

/** Says so when the graphics card gives up, instead of leaving an empty window. */
function Lost() {
  const { t } = useTexts();
  const lost = useApp((s) => s.lost && s.webgl);
  if (!lost) return null;
  return (
    <div className="lost" role="alert">
      <p>{t.fallback.lost}</p>
      <button type="button" className="button" autoFocus onClick={() => location.reload()}>
        {t.fallback.reload}
      </button>
    </div>
  );
}

/** Escape always leads one step back out. */
function useEscape(): void {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || document.pointerLockElement || document.fullscreenElement) return;
      const s = useApp.getState();
      if (s.view === 'tour') s.leaveTour();
      else if (s.view === 'floor') s.unit ? s.selectUnit(null) : s.closeFloor();
      else if (s.view === 'explore') s.goHome();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
}

/** Language, theme and view are also written on the document, where the styles read them. */
function useDocument(): void {
  const { t, lang } = useTexts();
  const night = useApp((s) => s.night);
  const view = useApp((s) => s.view);
  const intro = useApp((s) => (s.introDone ? 'done' : s.landing || s.skipIntro ? 'landing' : s.ready ? 'opening' : 'loading'));
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    document.title = t.title(project.brand.name);
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description(project.brand.name));
  }, [lang, t]);
  const flat = useApp((s) => !s.webgl);
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    Object.assign(dataset, { time: night ? 'night' : 'day', view, intro });
    if (flat) dataset.flat = '';
  }, [night, view, intro, flat]);
}

export function App() {
  const { t } = useTexts();
  const webgl = useApp((s) => s.webgl);
  useDocument();
  useEscape();
  useEffect(attachRoute, []);
  return (
    <>
      <Intro />
      <SkipFlight />
      <a className="skip-link" href="#content">
        {t.nav.skipToContent}
      </a>
      <Scene />
      <TopBar />
      <Page />
      <FloorPanel />
      {webgl && (
        <Guard>
          <Suspense fallback={null}>
            <Hud />
          </Suspense>
        </Guard>
      )}
      <Lost />
    </>
  );
}
