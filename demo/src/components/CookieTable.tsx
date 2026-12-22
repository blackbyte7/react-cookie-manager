import {
  type CookieCategory,
  type CookieInfo,
  useCookieList,
  useCookieManager,
} from '@blackbyte7/react-cookie-manager';
import { Download, KeyRound, Pencil, Search, Trash, Upload } from 'lucide-react';
import { useDeferredValue, useId, useRef, useState } from 'react';
import { formatBytes, formatDate, formatRelative } from '../lib/format';
import { useToast } from '../lib/toast';
import { CATEGORY_LABEL } from '../lib/categories';
import { Badge, CategoryBadge } from './ui';

type Filter = CookieCategory | 'unclassified' | 'all';

export function CookieTable({ onEdit }: { onEdit: (cookie: CookieInfo) => void }) {
  const list = useCookieList();
  const manager = useCookieManager();
  const notify = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const fileInput = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);
  const searchId = useId();
  const filterId = useId();

  const rows = list.filter(
    (c) =>
      (filter === 'all' || c.category === filter) &&
      (!deferredQuery ||
        c.name.toLowerCase().includes(deferredQuery) ||
        (c.value ?? '').toLowerCase().includes(deferredQuery)),
  );

  const exportJson = () => {
    const blob = new Blob([manager.exportCookies()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'cookies.json' });
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    const results = manager.importCookies(await file.text());
    const failed = Object.entries(results).filter(([, r]) => !r.ok);
    const ok = Object.keys(results).length - failed.length;
    if (failed.length) {
      notify(
        'error',
        `Imported ${ok}, skipped ${failed.length}`,
        failed
          .slice(0, 3)
          .map(([n, r]) => `${n || 'file'}: ${r.ok ? '' : r.reason}`)
          .join(', '),
      );
    } else notify('success', `Imported ${ok} cookie${ok === 1 ? '' : 's'}`);
  };

  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Search size={16} aria-hidden />
          <label htmlFor={searchId} className="sr-only">
            Search cookies
          </label>
          <input
            id={searchId}
            type="search"
            placeholder="Search name or value"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
        </div>
        <label htmlFor={filterId} className="sr-only">
          Filter by category
        </label>
        <select
          id={filterId}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as Filter);
          }}
        >
          <option value="all">All categories</option>
          {(Object.keys(CATEGORY_LABEL) as (keyof typeof CATEGORY_LABEL)[]).map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <div className="toolbar-actions">
          <button
            className="btn btn-ghost btn-sm"
            onClick={exportJson}
            disabled={list.length === 0}
          >
            <Download size={15} aria-hidden /> Export
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => fileInput.current?.click()}>
            <Upload size={15} aria-hidden /> Import
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importJson(file);
              e.target.value = '';
            }}
          />
          <button
            className="btn btn-danger btn-sm"
            disabled={list.every((c) => c.internal)}
            onClick={() => confirmRef.current?.showModal()}
          >
            <Trash size={15} aria-hidden /> Clear
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="empty">
          <p>
            {list.length === 0 ? 'No cookies on this page yet.' : 'Nothing matches your search.'}
          </p>
          <p className="muted small">
            {list.length === 0
              ? 'Create one with the form, or try the Playground.'
              : 'Try another term or category.'}
          </p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table cookie-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Value</th>
                <th scope="col">Category</th>
                <th scope="col">Expires</th>
                <th scope="col" className="num">
                  Size
                </th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.name}>
                  <th scope="row">
                    <div className="cell-name">
                      <code>{c.name}</code>
                      <div className="badges">
                        {c.encrypted && (
                          <Badge tone="accent" title="AES-GCM encrypted at rest">
                            <KeyRound size={11} aria-hidden /> encrypted
                          </Badge>
                        )}
                        {c.internal && (
                          <Badge title="The manager's own consent record">consent record</Badge>
                        )}
                        {!c.managed && !c.internal && (
                          <Badge
                            tone="warn"
                            title="Not written by this app (server, other script or older code)"
                          >
                            {c.vendor ?? 'external'}
                          </Badge>
                        )}
                        {c.duplicates > 0 && (
                          <Badge
                            tone="danger"
                            title="The same name exists with another path or domain. All copies are sent, and which one a server reads is undefined."
                          >
                            {c.duplicates + 1} copies
                          </Badge>
                        )}
                        {c.secure && <Badge>Secure</Badge>}
                        {c.partitioned && <Badge>Partitioned</Badge>}
                        {c.sameSite && c.sameSite !== 'Lax' && <Badge>SameSite={c.sameSite}</Badge>}
                      </div>
                    </div>
                  </th>
                  <td data-label="Value">
                    <span className="cell-value mono" title={c.value}>
                      {c.pending ? (
                        'decrypting…'
                      ) : c.error ? (
                        'cannot decrypt'
                      ) : c.value === '' || c.value === undefined ? (
                        <em className="muted">empty</em>
                      ) : (
                        c.value
                      )}
                    </span>
                  </td>
                  <td data-label="Category">
                    <CategoryBadge category={c.category} />
                  </td>
                  <td data-label="Expires" className="nowrap">
                    {c.expiresAt === undefined ? (
                      <span className="muted">unknown</span>
                    ) : c.expiresAt === null ? (
                      'Session'
                    ) : (
                      <time
                        dateTime={new Date(c.expiresAt).toISOString()}
                        title={formatDate(c.expiresAt)}
                      >
                        {formatRelative(c.expiresAt)}
                      </time>
                    )}
                  </td>
                  <td data-label="Size" className="num nowrap">
                    {formatBytes(c.bytes)}
                  </td>
                  <td className="cell-actions">
                    <div className="row-actions">
                      <button
                        className="icon-btn"
                        aria-label={`Edit ${c.name}`}
                        disabled={c.internal || c.pending}
                        onClick={() => {
                          onEdit(c);
                        }}
                      >
                        <Pencil size={16} aria-hidden />
                      </button>
                      <button
                        className="icon-btn icon-btn-danger"
                        aria-label={`Delete ${c.name}`}
                        disabled={c.internal}
                        onClick={() => {
                          const result = manager.remove(c.name);
                          if (result.ok) notify('success', `Deleted "${c.name}"`);
                          else notify('error', `Could not delete "${c.name}"`, result.message);
                        }}
                      >
                        <Trash size={16} aria-hidden />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dialog ref={confirmRef} className="dialog dialog-sm" aria-label="Confirm clear">
        <form method="dialog">
          <h2>Delete all cookies?</h2>
          <p className="muted">
            Removes every cookie this page can see, including ones set by other scripts. Your
            consent decision is kept.
          </p>
          <footer className="dialog-footer">
            <button className="btn btn-ghost" value="cancel" autoFocus>
              Cancel
            </button>
            <button
              className="btn btn-danger"
              value="confirm"
              onClick={() => {
                const kept = Object.entries(manager.clear()).filter(([, r]) => !r.ok);
                if (kept.length === 0) notify('success', 'Cleared all cookies');
                else
                  notify(
                    'error',
                    `${kept.length} could not be deleted`,
                    kept.map(([name]) => name).join(', '),
                  );
              }}
            >
              Delete all
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
