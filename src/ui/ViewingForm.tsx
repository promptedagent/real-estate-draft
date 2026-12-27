import { useEffect, useRef, useState, type FormEvent } from 'react';
import { allUnits, project, tour } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { isReachable } from './validate.ts';

type Outcome = 'writing' | 'sending' | 'demo' | 'sent' | 'failed';

const offered = allUnits.filter((u) => u.status !== 'sold' || u.id === tour.unit);

/** Sends to `contact.endpoint` when one is configured. Without it nothing leaves the browser. */
export function ViewingForm() {
  const { t } = useTexts();
  const unit = useApp((s) => s.contactUnit) ?? '';
  const [name, setName] = useState('');
  const [reach, setReach] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<{ name?: boolean; reach?: boolean }>({});
  const [outcome, setOutcome] = useState<Outcome>('writing');
  const result = useRef<HTMLDivElement>(null);
  const { set } = useApp.getState();
  const { endpoint } = project.contact;

  useEffect(() => {
    if (outcome === 'demo' || outcome === 'sent') result.current?.focus();
  }, [outcome]);

  // Whoever comes back from the model finds the form again, not the answer to the last request.
  const home = useApp((s) => s.view === 'home');
  useEffect(() => {
    if (!home) setOutcome((now) => (now === 'sending' ? now : 'writing'));
  }, [home]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const wrong = { name: name.trim().length < 2, reach: !isReachable(reach) };
    setErrors(wrong);
    if (wrong.name || wrong.reach) {
      form.querySelector<HTMLInputElement>(wrong.name ? '#v-name' : '#v-reach')?.focus();
      return;
    }
    if (!endpoint) return setOutcome('demo');
    setOutcome('sending');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project: project.id, name: name.trim(), reach: reach.trim(), unit: unit || null, message: message.trim() }),
      });
      setOutcome(response.ok ? 'sent' : 'failed');
    } catch {
      setOutcome('failed');
    }
  };

  if (outcome === 'demo' || outcome === 'sent') {
    return (
      <div className="form form--done" ref={result} tabIndex={-1} role="status">
        <h3>{outcome === 'demo' ? t.viewing.demoTitle : t.viewing.sentTitle}</h3>
        <p>{outcome === 'demo' ? t.viewing.demo : t.viewing.sent}</p>
        <button type="button" className="button button--quiet" onClick={() => setOutcome('writing')}>
          {t.viewing.again}
        </button>
      </div>
    );
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label htmlFor="v-name">{t.viewing.name}</label>
        <input id="v-name" name="name" autoComplete="name" required value={name} aria-invalid={errors.name || undefined} aria-describedby={errors.name ? 'v-name-help' : undefined} onChange={(e) => { setName(e.target.value); if (errors.name) setErrors({ ...errors, name: false }); }} />
        {errors.name && <p className="field__error" id="v-name-help">{t.viewing.nameError}</p>}
      </div>
      <div className="field">
        <label htmlFor="v-reach">{t.viewing.reach}</label>
        <input id="v-reach" name="reach" autoComplete="email" required value={reach} aria-invalid={errors.reach || undefined} aria-describedby={errors.reach ? 'v-reach-help' : undefined} onChange={(e) => { setReach(e.target.value); if (errors.reach) setErrors({ ...errors, reach: false }); }} />
        {errors.reach && <p className="field__error" id="v-reach-help">{t.viewing.reachError}</p>}
      </div>
      <div className="field">
        <label htmlFor="v-unit">{t.viewing.unit}</label>
        <select id="v-unit" name="unit" value={unit} onChange={(e) => set({ contactUnit: e.target.value || null })}>
          <option value="">{t.viewing.anyUnit}</option>
          {offered.map((u) => (
            <option key={u.id} value={u.id}>
              {`${u.id}, ${t.layout[u.layout]}`}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="v-message">{t.viewing.message}</label>
        <textarea id="v-message" name="message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
      </div>
      <button type="submit" className="button" aria-busy={outcome === 'sending' || undefined} disabled={outcome === 'sending'}>
        {outcome === 'sending' ? t.viewing.sending : t.viewing.send}
      </button>
      <p className="form__note" aria-live="polite">{outcome === 'failed' ? t.viewing.failed : ''}</p>
    </form>
  );
}

export function WhatsApp() {
  const { t } = useTexts();
  const unit = useApp((s) => s.contactUnit) ?? tour.unit;
  const [asked, setAsked] = useState(false);
  const { whatsapp } = project.contact;
  const text = encodeURIComponent(t.viewing.whatsappMessage(unit, project.brand.name));
  return (
    <aside className="whatsapp">
      <h3>{t.viewing.whatsapp}</h3>
      <p>{t.viewing.whatsappText}</p>
      {whatsapp ? (
        <a className="button button--quiet" href={`https://wa.me/${whatsapp}?text=${text}`} target="_blank" rel="noreferrer">
          {t.viewing.whatsappOpen}
        </a>
      ) : (
        <button type="button" className="button button--quiet" onClick={() => setAsked(true)}>
          {t.viewing.whatsappOpen}
        </button>
      )}
      <p className="form__note" aria-live="polite">{asked && !whatsapp ? t.viewing.whatsappDemo : ''}</p>
    </aside>
  );
}
