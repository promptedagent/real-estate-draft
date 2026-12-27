import { useEffect, useRef } from 'react';
import { mainBuilding, project, tour, tourUnit } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { isCompact, useCompact } from './hooks.ts';
import { FloorPicker, StatusLegend } from './FloorPicker.tsx';
import { NAMES, PlanDrawing, planPoint } from './PlanDrawing.tsx';
import { ViewingForm, WhatsApp } from './ViewingForm.tsx';
import { Mark } from './Wordmark.tsx';

function Hero() {
  const { t } = useTexts();
  const webgl = useApp((s) => s.webgl);
  const broken = useApp((s) => s.broken);
  const { explore, enterTour } = useApp.getState();
  return (
    <section className="hero" id="top" data-scene={project.scenes.hero} data-scene-narrow={project.scenes.heroNarrow}>
      <div className="open" data-stage="" />
      <div className="hero__text">
        <h1>{t.hero.title}</h1>
        {webgl ? (
          <>
            <p className="lede">{t.hero.lede}</p>
            <div className="actions">
              <button type="button" className="button" onClick={() => explore()}>
                {t.hero.explore}
              </button>
              <button type="button" className="button button--quiet" onClick={() => enterTour()}>
                {t.hero.tour}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="lede">
              {broken ? t.fallback.brokenTitle : t.fallback.title}. {broken ? t.fallback.broken : t.fallback.text}
            </p>
            {broken && (
              <div className="actions">
                <button type="button" className="button" onClick={() => location.reload()}>
                  {t.fallback.reload}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      <p className="hero__note">{t.hero.note}</p>
    </section>
  );
}

function Floors() {
  const { t, say } = useTexts();
  return (
    <section className="split" id="floors" data-scene={project.scenes.floors}>
      <div className="open" data-stage="" />
      <div className="split__panel">
        <h2>{t.floors.title(mainBuilding.floors.length)}</h2>
        <p className="lede">{say(project.about)}</p>
        <FloorPicker />
        <div className="split__foot">
          <StatusLegend />
          <p className="note">
            {t.floors.lede} {t.floors.note}
          </p>
        </div>
      </div>
    </section>
  );
}

/** What the rooms look like, taken in the tour itself. Each picture is a way in. */
function Pictures() {
  const { t, say } = useTexts();
  const webgl = useApp((s) => s.webgl);
  const time = useApp((s) => (s.night ? 'night' : 'day'));
  return (
    <ul className="pictures">
      {tour.pictures.map((id) => {
        const label = say(tour.rooms.find((r) => r.id === id)!.label);
        const picture = <img src={`/rooms/${id}-${time}.webp`} alt="" loading="lazy" decoding="async" />;
        return (
          <li key={id}>
            {webgl ? (
              <button type="button" aria-label={t.apartment.startIn(label)} onClick={() => useApp.getState().enterTour(id)}>
                {picture}
                <span>{label}</span>
              </button>
            ) : (
              <div>
                {picture}
                <span>{label}</span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Listing() {
  const { t, say, money } = useTexts();
  const { listing } = tour;
  if (!listing) return null;
  return (
    <div className="listing">
      <h3>{t.apartment.listing}</h3>
      <p className="listing__price">{money(listing.price)}</p>
      <dl>
        {listing.approx && (
          <div>
            <dt>{listing.approx.currency}</dt>
            <dd>{t.apartment.approx(money(listing.approx))}</dd>
          </div>
        )}
        {listing.monthlyRent && (
          <div>
            <dt>{t.apartment.rent}</dt>
            <dd>{money(listing.monthlyRent)}</dd>
          </div>
        )}
        <div>
          <dt>{t.apartment.home}</dt>
          <dd>{t.apartment.homeValue(say(listing.block), listing.floor)}</dd>
        </div>
        <div>
          <dt>{t.apartment.location}</dt>
          <dd>{say(listing.location)}</dd>
        </div>
        <div>
          <dt>{t.apartment.furnishing}</dt>
          <dd>{listing.furnished ? t.apartment.furnished : t.apartment.unfurnished}</dd>
        </div>
      </dl>
      <p className="note">{t.apartment.listingNote}</p>
    </div>
  );
}

function Apartment() {
  const { t, say, area } = useTexts();
  const webgl = useApp((s) => s.webgl);
  const compact = useCompact();
  const { enterTour } = useApp.getState();
  const position = compact ? 'upright' : 'turned';
  const at = (id: string) => {
    const [left, top] = planPoint(...NAMES[position][id], position);
    return { left: `${left * 100}%`, top: `${top * 100}%` };
  };
  return (
    <section className="solid apartment" id="apartment">
      <header>
        <h2>{t.apartment.title(tour.unit, tour.level)}</h2>
        <p className="lede">
          {t.apartment.lede}
          {webgl && ` ${t.apartment.pick}`}
        </p>
      </header>
      <div className="planner" data-position={position}>
        <PlanDrawing position={position} />
        <span className="planner__side" style={at('side')}>
          {t.apartment.sideBalcony}
        </span>
        {tour.rooms.map((room) =>
          webgl ? (
            <button key={room.id} type="button" className="planner__room" style={at(room.id)} aria-label={t.apartment.startIn(say(room.label))} onClick={() => enterTour(room.id)}>
              {say(room.label)}
            </button>
          ) : (
            <span key={room.id} className="planner__room" style={at(room.id)}>
              {say(room.label)}
            </span>
          ),
        )}
      </div>
      <Pictures />
      <div className="apartment__facts">
        <div>
          <p className="figures">
            <span>
              <b>{area(tourUnit.area)}</b> {t.apartment.area}
            </span>
            <span>
              <b>{tourUnit.bedrooms}</b> {t.apartment.bedrooms(tourUnit.bedrooms)}
            </span>
            <span>
              <b>{tourUnit.bathrooms}</b> {t.apartment.bathrooms(tourUnit.bathrooms)}
            </span>
          </p>
          <ul className="features">
            {tourUnit.features.map((key) => (
              <li key={key}>{t.features[key]}</li>
            ))}
          </ul>
          {webgl && (
            <button type="button" className="button" onClick={() => enterTour()}>
              {t.apartment.start}
            </button>
          )}
        </div>
        <Listing />
      </div>
    </section>
  );
}

function Grounds() {
  const { t, say } = useTexts();
  const scene = useApp((s) => s.scene);
  const webgl = useApp((s) => s.webgl);
  const section = useRef<HTMLElement>(null);
  const show = (camera: string) => {
    useApp.getState().set({ scene: camera });
    // On a phone the model is above the list.
    if (isCompact()) section.current?.scrollIntoView();
  };
  return (
    <section className="split split--right" id="grounds" ref={section} data-scene={project.scenes.grounds}>
      <div className="open" data-stage="" />
      <div className="split__panel">
        <h2>{t.grounds.title}</h2>
        {webgl && <p className="lede">{t.grounds.lede}</p>}
        <ul className="amenities">
          {project.amenities.map(({ id, title, text, camera }) => (
            <li key={id}>
              {camera && webgl ? (
                <button type="button" aria-pressed={scene === camera} onClick={() => show(camera)}>
                  <strong>{say(title)}</strong>
                  <span>{say(text)}</span>
                </button>
              ) : (
                <div>
                  <strong>{say(title)}</strong>
                  <span>{say(text)}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <h3>{t.grounds.nearby}</h3>
        <ul className="nearby">
          {project.nearby.map(({ id, name, distance }) => (
            <li key={id}>
              <span>{say(name)}</span>
              <span>{say(distance)}</span>
            </li>
          ))}
        </ul>
        <p className="note">{t.grounds.note}</p>
      </div>
    </section>
  );
}

function Viewing() {
  const { t } = useTexts();
  return (
    <section className="solid viewing" id="viewing">
      <header>
        <h2 tabIndex={-1}>{t.viewing.title}</h2>
        {!project.contact.endpoint && <p className="lede">{t.viewing.lede}</p>}
      </header>
      <ViewingForm />
      <WhatsApp />
    </section>
  );
}

function Footer() {
  const { t } = useTexts();
  const { name, url } = project.brand.agency;
  return (
    <footer className="footer">
      <Mark className="footer__mark" />
      <p>
        {t.footer.about} {t.footer.limits}
      </p>
      <p className="footer__by">
        {t.footer.by} {url ? <a href={url}>{name}</a> : <strong>{name}</strong>}
      </p>
    </footer>
  );
}

export function Page() {
  const main = useRef<HTMLElement>(null);
  const home = useApp((s) => s.view === 'home');
  const compact = useCompact();

  // The section in the middle of the window decides where the camera stands.
  useEffect(() => {
    if (!home) return;
    const sections = main.current!.querySelectorAll<HTMLElement>('[data-scene]');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          const { scene, sceneNarrow } = (target as HTMLElement).dataset;
          useApp.getState().set({ scene: (isCompact() && sceneNarrow) || scene! });
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [home, compact]);

  return (
    <main ref={main} className="page" id="content" inert={!home} aria-hidden={!home || undefined}>
      <Hero />
      <Floors />
      <Apartment />
      <Grounds />
      <Viewing />
      <Footer />
    </main>
  );
}

/** Leaves the model and brings the request form into view with the apartment filled in. */
export function askAbout(unit: string | null): void {
  useApp.getState().askAbout(unit);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const section = document.getElementById('viewing');
      section?.scrollIntoView();
      section?.querySelector('h2')?.focus({ preventScroll: true });
    }),
  );
}
