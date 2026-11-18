import { type CookieInfo, useCookieManager } from '@blackbyte7/react-cookie-manager';
import { X } from 'lucide-react';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { formatDate } from '../lib/format';
import { useToast } from '../lib/toast';
import { CategoryBadge } from './ui';

/** Native <dialog>: focus trapping, Escape and background inertness come for free. */
export function EditDialog({
  cookie,
  onClose,
}: {
  cookie: CookieInfo | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (cookie && !dialog.open) dialog.showModal();
    else if (!cookie && dialog.open) dialog.close();
  }, [cookie]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {cookie && <EditForm key={cookie.name} cookie={cookie} titleId={titleId} onClose={onClose} />}
    </dialog>
  );
}

function EditForm({
  cookie,
  titleId,
  onClose,
}: {
  cookie: CookieInfo;
  titleId: string;
  onClose: () => void;
}) {
  const manager = useCookieManager();
  const notify = useToast();
  const [value, setValue] = useState(cookie.value ?? '');
  const valueId = useId();

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = cookie.encrypted
      ? await manager.setEncrypted(cookie.name, value)
      : manager.update(cookie.name, value);
    if (result.ok) {
      notify(
        'success',
        `Updated "${cookie.name}"`,
        cookie.managed ? 'Kept its path, expiry and flags.' : undefined,
      );
      onClose();
    } else {
      notify('error', `"${cookie.name}" was not updated`, `${result.reason}: ${result.message}`);
    }
  };

  return (
    <form method="dialog" onSubmit={(e) => void onSubmit(e)}>
      <header className="dialog-header">
        <h2 id={titleId}>
          Edit <code>{cookie.name}</code>
        </h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </header>
      <div className="field">
        <label htmlFor={valueId}>Value</label>
        <textarea
          id={valueId}
          className="mono"
          rows={4}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
          autoFocus
          spellCheck={false}
        />
      </div>
      <dl className="props">
        <dt>Category</dt>
        <dd>
          <CategoryBadge category={cookie.category} />
        </dd>
        <dt>Expires</dt>
        <dd>
          {cookie.expiresAt === undefined
            ? 'Unknown (not set by this app)'
            : cookie.expiresAt === null
              ? 'End of session'
              : formatDate(cookie.expiresAt)}
        </dd>
        {cookie.managed && (
          <>
            <dt>Path</dt>
            <dd>
              <code>{cookie.path}</code>
            </dd>
            <dt>Flags</dt>
            <dd>
              SameSite={cookie.sameSite}
              {cookie.secure && ' · Secure'}
              {cookie.partitioned && ' · Partitioned'}
              {cookie.encrypted && ' · Encrypted'}
            </dd>
          </>
        )}
      </dl>
      {!cookie.managed && (
        <p className="hint hint-warn">
          This cookie wasn&apos;t written through the manager, so its attributes are unknown. Saving
          rewrites it with defaults (path=/, session).
        </p>
      )}
      <footer className="dialog-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary">
          Save
        </button>
      </footer>
    </form>
  );
}
