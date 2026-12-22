import type { CookieCategory } from '@blackbyte7/react-cookie-manager';
import { CATEGORY_LABEL } from '../lib/categories';
import { useToast } from '../lib/toast';
import { Check, Copy } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';

export function Card({
  title,
  description,
  actions,
  children,
  className = '',
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section className={`card ${className}`} aria-labelledby={title ? headingId : undefined}>
      {(title ?? actions) && (
        <header className="card-header">
          <div>
            {title && <h2 id={headingId}>{title}</h2>}
            {description && <p className="muted">{description}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Badge({
  tone = 'neutral',
  children,
  title,
}: {
  tone?: 'neutral' | 'accent' | 'success' | 'warn' | 'danger';
  children: ReactNode;
  title?: string;
}) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {children}
    </span>
  );
}

export function CategoryBadge({ category }: { category: CookieCategory | 'unclassified' }) {
  return <span className={`cat cat-${category}`}>{CATEGORY_LABEL[category]}</span>;
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: ReactNode;
  description?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="switch-row">
      <div>
        <label htmlFor={id} className="switch-label">
          {label}
        </label>
        {description && (
          <p className="muted small" id={`${id}-desc`}>
            {description}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        className="switch"
        onClick={() => {
          onChange(!checked);
        }}
      >
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

export function Meter({
  value,
  max,
  level,
  label,
}: {
  value: number;
  max: number;
  level: 'ok' | 'warn' | 'critical';
  label: string;
}) {
  return (
    <div
      className={`meter meter-${level}`}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
    >
      <span style={{ inlineSize: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="stat">
      <div className="stat-head">
        <span className="stat-icon" aria-hidden>
          {icon}
        </span>
        <span className="stat-label">{label}</span>
      </div>
      <div className="stat-value">{value}</div>
      {children}
      {hint && <div className="muted small">{hint}</div>}
    </div>
  );
}

/** Native radio buttons, so arrow keys and the single tab stop work as people expect. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  const name = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} title={o.title}>
          <input
            type="radio"
            className="sr-only"
            name={name}
            checked={value === o.value}
            aria-label={o.title}
            onChange={() => {
              onChange(o.value);
            }}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const notify = useToast();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => {
      setCopied(false);
    }, 1500);
    return () => {
      window.clearTimeout(t);
    };
  }, [copied]);
  return (
    <div className="code">
      {label && <span className="code-label">{label}</span>}
      <button
        type="button"
        className="icon-btn code-copy"
        aria-label={copied ? 'Copied' : 'Copy code'}
        onClick={() => {
          navigator.clipboard.writeText(code).then(
            () => {
              setCopied(true);
            },
            () => {
              notify('error', 'Could not copy', 'The browser blocked clipboard access.');
            },
          );
        }}
      >
        {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      </button>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}
