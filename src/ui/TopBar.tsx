import { useEffect, useState } from 'react';
import { project } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { useCompact, useFullscreen } from './hooks.ts';
import { IconBack, IconFull, IconMoon, IconShrink, IconSun } from './icons.tsx';
import { Wordmark } from './Wordmark.tsx';

function Tools() {
  const { t, lang } = useTexts();
  const night = useApp((s) => s.night);
  const home = useApp((s) => s.view === 'home');
  const { toggleNight, setLang } = useApp.getState();
  const full = useFullscreen();
  return (
    <div className="tools">
      <button type="button" className="tool tool--text" onClick={toggleNight} aria-label={night ? t.tools.toDay : t.tools.toNight}>
        {night ? <IconSun /> : <IconMoon />}
        <span>{night ? t.tools.day : t.tools.night}</span>
      </button>
      <div className="langs" role="group" aria-label={t.tools.language}>
        {project.languages.map((code) => (
          <button key={code} type="button" className="tool" lang={code} aria-pressed={code === lang} onClick={() => setLang(code)}>
            {code.toUpperCase()}
          </button>
        ))}
      </div>
      {(!home || full.on) && full.supported && (
        <button type="button" className="tool" onClick={full.toggle} aria-label={full.on ? t.tools.exitFullscreen : t.tools.fullscreen} title={full.on ? t.tools.exitFullscreen : t.tools.fullscreen}>
          {full.on ? <IconShrink /> : <IconFull />}
        </button>
      )}
    </div>
  );
}

function BackButton() {
  const { t } = useTexts();
  const view = useApp((s) => s.view);
  const { goHome, closeFloor, leaveTour } = useApp.getState();
  const compact = useCompact();
  const [label, short, act] =
    view === 'tour' ? [t.tour.leave, t.tour.leaveShort, leaveTour] : view === 'floor' ? [t.floor.back, t.floor.backShort, closeFloor] : [t.explorer.back, t.explorer.backShort, goHome];
  return (
    <button type="button" className="back" aria-label={label} onClick={act}>
      <IconBack />
      <span>{compact ? short : label}</span>
    </button>
  );
}

export function TopBar() {
  const { t } = useTexts();
  const view = useApp((s) => s.view);
  const [solid, setSolid] = useState(false);

  // Transparent over the opening picture, plain paper over the rest of the page.
  useEffect(() => {
    const measure = () => setSolid(window.scrollY > window.innerHeight * 0.7);
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    return () => window.removeEventListener('scroll', measure);
  }, []);

  return (
    <header className="bar" data-view={view} data-solid={(view === 'home' && solid) || undefined}>
      {view === 'home' ? (
        <>
          <a className="bar__brand" href="#top" aria-label={`${project.brand.name}, ${t.nav.top}`}>
            <Wordmark />
          </a>
          <nav aria-label={t.nav.label}>
            <a href="#floors">{t.nav.floors}</a>
            <a href="#apartment">{t.nav.apartment}</a>
            <a href="#grounds">{t.nav.grounds}</a>
            <a href="#viewing">{t.nav.viewing}</a>
          </nav>
        </>
      ) : (
        <BackButton />
      )}
      <Tools />
    </header>
  );
}
