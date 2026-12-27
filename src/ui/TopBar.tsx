import { useEffect, useState } from 'react';
import { mainBuilding, project, tour } from '../config/index.ts';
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
  const webgl = useApp((s) => s.webgl);
  const { goHome, closeFloor, leaveTour } = useApp.getState();
  const compact = useCompact();
  // Without the model a floor is opened from the page and leads back there.
  const [label, short, act] =
    view === 'tour' ? [t.tour.leave, t.tour.leaveShort, leaveTour] : view === 'floor' && webgl ? [t.floor.back, t.floor.backShort, closeFloor] : [t.explorer.back, t.explorer.backShort, goHome];
  return (
    <button type="button" className="back" aria-label={label} onClick={act}>
      <IconBack />
      <span>{compact ? short : label}</span>
    </button>
  );
}

/** Where the visitor is: the block, the opened floor or the room they are standing in. */
function Where() {
  const { t, say } = useTexts();
  const view = useApp((s) => s.view);
  const level = useApp((s) => s.level);
  const room = useApp((s) => (s.view === 'tour' && !s.moving ? tour.rooms.find((r) => r.id === s.room) : undefined));
  const [title, detail] =
    view === 'tour'
      ? [room ? say(room.label) : t.floor.unit(tour.unit), t.apartment.homeValue(room ? tour.unit : say(mainBuilding.name), tour.level)]
      : [say(mainBuilding.name), level === null ? project.brand.name : t.floors.floor(level)];
  return (
    <p className="where" key={title}>
      <strong>{title}</strong>
      <span>{detail}</span>
    </p>
  );
}

/** Part of the page that stands in the middle of the window. */
function useSection(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setId(e.target.id)), { rootMargin: '-45% 0px -45% 0px' });
    document.querySelectorAll('.page > section[id]').forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return id;
}

function Nav() {
  const { t } = useTexts();
  const here = useSection();
  return (
    <nav aria-label={t.nav.label}>
      {(['floors', 'apartment', 'grounds', 'viewing'] as const).map((id) => (
        <a key={id} href={`#${id}`} aria-current={here === id ? 'true' : undefined}>
          {t.nav[id]}
        </a>
      ))}
    </nav>
  );
}

export function TopBar() {
  const { t } = useTexts();
  const view = useApp((s) => s.view);
  const [solid, setSolid] = useState(false);

  // Transparent over the opening picture, plain paper as soon as the headline reaches it.
  useEffect(() => {
    const measure = () => {
      const text = document.querySelector('.hero__text');
      const bar = document.querySelector('.bar');
      setSolid(!!text && !!bar && text.getBoundingClientRect().top < bar.clientHeight - 1);
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, []);

  return (
    <header className="bar" data-view={view} data-solid={(view === 'home' && solid) || undefined}>
      {view === 'home' ? (
        <>
          <a className="bar__brand" href="#top" aria-label={`${project.brand.name}, ${t.nav.top}`}>
            <Wordmark />
          </a>
          <Nav />
        </>
      ) : (
        <div className="place">
          <BackButton />
          <Where />
        </div>
      )}
      <Tools />
    </header>
  );
}
