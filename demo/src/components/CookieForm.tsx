import {
  type CookieCategory,
  type CookieOptions,
  type SameSite,
  useConsent,
  useCookieManager,
} from '@blackbyte7/react-cookie-manager';
import { CircleExclamationPoint, Lock, Plus, TriangleExclamationPoint } from 'lucide-react';
import { type SubmitEvent, useId, useState } from 'react';
import { useToast } from '../lib/toast';
import { CATEGORY_LABEL } from '../lib/categories';
import { Segmented } from './ui';

const LIFETIMES = [
  { value: 'session', label: 'Session (until the browser closes)', seconds: undefined },
  { value: '3600', label: '1 hour', seconds: 3600 },
  { value: '86400', label: '1 day', seconds: 86400 },
  { value: '2592000', label: '30 days', seconds: 2592000 },
  { value: '31536000', label: '1 year', seconds: 31536000 },
  { value: '40000000', label: '463 days (over the 400-day browser cap)', seconds: 40000000 },
] as const;

const CATEGORIES: CookieCategory[] = ['essential', 'functional', 'analytics', 'marketing'];

interface FormState {
  name: string;
  value: string;
  category: CookieCategory;
  lifetime: (typeof LIFETIMES)[number]['value'];
  path: string;
  domain: string;
  sameSite: SameSite;
  secure: 'auto' | 'on' | 'off';
  partitioned: boolean;
  httpOnly: boolean;
  encrypt: boolean;
}

const INITIAL: FormState = {
  name: '',
  value: '',
  category: 'essential',
  lifetime: '86400',
  path: '/',
  domain: '',
  sameSite: 'Lax',
  secure: 'auto',
  partitioned: false,
  httpOnly: false,
  encrypt: false,
};

export function CookieForm() {
  const manager = useCookieManager();
  const consent = useConsent();
  const notify = useToast();
  const [form, setForm] = useState<FormState>(INITIAL);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const issuesId = useId();
  const ids = {
    name: useId(),
    value: useId(),
    category: useId(),
    lifetime: useId(),
    path: useId(),
    domain: useId(),
  };

  const patch = (p: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...p }));
  };

  const options: CookieOptions & { httpOnly?: boolean } = {
    category: form.category,
    maxAge: LIFETIMES.find((l) => l.value === form.lifetime)?.seconds,
    path: form.path || '/',
    domain: form.domain.trim() || undefined,
    sameSite: form.sameSite,
    secure: form.secure === 'auto' ? undefined : form.secure === 'on',
    partitioned: form.partitioned || undefined,
    httpOnly: form.httpOnly || undefined,
  };

  // Live validation with the same rules the manager enforces on write.
  const issues = manager.validate(form.name, form.value, options);
  const visibleIssues = touched || form.name ? issues : [];
  const errors = issues.filter((i) => i.severity === 'error');
  const invalid = (field: (typeof issues)[number]['field']) =>
    visibleIssues.some((i) => i.field === field && i.severity === 'error')
      ? ({ 'aria-invalid': true, 'aria-describedby': issuesId } as const)
      : undefined;
  const needsConsent = form.category !== 'essential' && !consent.categories[form.category];

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    if (errors.length) return;
    setBusy(true);
    const result = form.encrypt
      ? await manager.setEncrypted(form.name, form.value, options)
      : manager.set(form.name, form.value, options);
    setBusy(false);
    if (result.ok) {
      notify(
        'success',
        `Saved "${form.name}"`,
        form.encrypt ? 'Stored as AES-GCM ciphertext.' : undefined,
      );
      setForm((f) => ({ ...INITIAL, category: f.category, lifetime: f.lifetime }));
      setTouched(false);
    } else {
      notify('error', `"${form.name}" was not saved`, `${result.reason}: ${result.message}`);
    }
  };

  return (
    <form className="form" onSubmit={(e) => void onSubmit(e)} noValidate>
      <div className="field">
        <label htmlFor={ids.name}>Name</label>
        <input
          id={ids.name}
          {...invalid('name')}
          value={form.name}
          onChange={(e) => {
            patch({ name: e.target.value });
          }}
          placeholder="e.g. functional_language"
          autoComplete="off"
          spellCheck={false}
          className="mono"
        />
      </div>
      <div className="field">
        <label htmlFor={ids.value}>Value</label>
        <textarea
          id={ids.value}
          {...invalid('value')}
          value={form.value}
          onChange={(e) => {
            patch({ value: e.target.value });
          }}
          rows={2}
          placeholder="Any text, JSON is fine"
          spellCheck={false}
          className="mono"
        />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor={ids.category}>Category</label>
          <select
            id={ids.category}
            value={form.category}
            onChange={(e) => {
              patch({ category: e.target.value as CookieCategory });
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
                {c !== 'essential' && !consent.categories[c] ? ' (no consent)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={ids.lifetime}>Lifetime</label>
          <select
            id={ids.lifetime}
            value={form.lifetime}
            onChange={(e) => {
              patch({ lifetime: e.target.value as FormState['lifetime'] });
            }}
          >
            {LIFETIMES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {needsConsent && (
        <p className="hint hint-warn">
          <Lock size={14} aria-hidden /> Writes in this category are refused until the visitor
          consents. Try it to see the result.
        </p>
      )}

      <details className="advanced">
        <summary>Attributes</summary>
        <div className="field-row">
          <div className="field">
            <label htmlFor={ids.path}>Path</label>
            <input
              id={ids.path}
              {...invalid('path')}
              value={form.path}
              onChange={(e) => {
                patch({ path: e.target.value });
              }}
              className="mono"
            />
          </div>
          <div className="field">
            <label htmlFor={ids.domain}>Domain</label>
            <input
              id={ids.domain}
              {...invalid('domain')}
              value={form.domain}
              onChange={(e) => {
                patch({ domain: e.target.value });
              }}
              placeholder="host-only"
              className="mono"
            />
          </div>
        </div>
        <div className="field">
          <span className="label">SameSite</span>
          <Segmented<SameSite>
            label="SameSite"
            value={form.sameSite}
            onChange={(sameSite) => {
              patch({ sameSite });
            }}
            options={[
              { value: 'Strict', label: 'Strict' },
              { value: 'Lax', label: 'Lax' },
              { value: 'None', label: 'None' },
            ]}
          />
        </div>
        <div className="field">
          <span className="label">Secure</span>
          <Segmented<FormState['secure']>
            label="Secure"
            value={form.secure}
            onChange={(secure) => {
              patch({ secure });
            }}
            options={[
              { value: 'auto', label: 'Auto (on for HTTPS)' },
              { value: 'on', label: 'On' },
              { value: 'off', label: 'Off' },
            ]}
          />
        </div>
        <div className="checks">
          <label>
            <input
              type="checkbox"
              checked={form.partitioned}
              onChange={(e) => {
                patch({ partitioned: e.target.checked });
              }}
            />
            Partitioned (CHIPS)
          </label>
          <label>
            <input
              type="checkbox"
              checked={form.httpOnly}
              onChange={(e) => {
                patch({ httpOnly: e.target.checked });
              }}
            />
            HttpOnly
          </label>
          <label>
            <input
              type="checkbox"
              checked={form.encrypt}
              onChange={(e) => {
                patch({ encrypt: e.target.checked });
              }}
            />
            Encrypt (AES-GCM)
          </label>
        </div>
      </details>

      {/* Always rendered: a live region that appears together with its text isn't announced. */}
      <div id={issuesId} aria-live="polite">
        <ul className="issues">
          {visibleIssues.map((issue) => (
            <li key={issue.message} className={`issue issue-${issue.severity}`}>
              {issue.severity === 'error' ? (
                <CircleExclamationPoint size={15} aria-hidden />
              ) : (
                <TriangleExclamationPoint size={15} aria-hidden />
              )}
              <span>
                {issue.reason && <code>{issue.reason}</code>} {issue.message}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <button
        className="btn btn-primary"
        type="submit"
        disabled={busy || (touched && errors.length > 0)}
      >
        <Plus size={16} aria-hidden /> {busy ? 'Encrypting…' : 'Set cookie'}
      </button>
    </form>
  );
}
