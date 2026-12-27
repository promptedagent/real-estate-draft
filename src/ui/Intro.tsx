import { useEffect, useState } from 'react';
import { project } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { Wordmark } from './Wordmark.tsx';

/** Name, real loading progress and a way past it. Lifts as soon as the model is ready. */
export function Intro() {
  const { t } = useTexts();
  const ready = useApp((s) => s.ready);
  const progress = useApp((s) => s.progress);
  const skipped = useApp((s) => s.skipIntro);
  const home = useApp((s) => s.view === 'home');
  // Behind a link into the model there is no page to show in the meantime.
  const open = ready || (skipped && home);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!open) return setGone(false);
    const timer = window.setTimeout(() => setGone(true), 1100);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (gone) return null;
  return (
    <div className="intro" data-open={open || undefined} role="status" aria-label={project.brand.name}>
      <Wordmark className="intro__word" weight={5} />
      <div className="intro__load">
        <span>{t.intro.loading}</span>
        <span className="intro__track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label={t.intro.loading}>
          <i style={{ transform: `scaleX(${progress})` }} />
        </span>
      </div>
      {home && (
        <button type="button" className="link intro__skip" onClick={() => useApp.getState().set({ skipIntro: true })}>
          {t.intro.skip}
        </button>
      )}
    </div>
  );
}

/** The camera is still coming down after the curtain has lifted. */
export function SkipFlight() {
  const { t } = useTexts();
  const flying = useApp((s) => s.ready && !s.introDone && !s.skipIntro);
  if (!flying) return null;
  return (
    <button type="button" className="link skip-flight" onClick={() => useApp.getState().set({ skipIntro: true })}>
      {t.intro.skip}
    </button>
  );
}
