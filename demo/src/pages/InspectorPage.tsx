import {
  type CookieInfo,
  useConsent,
  useCookieBudget,
  useCookieList,
  useCookieManager,
} from '@blackbyte7/react-cookie-manager';
import { Cookie, Gauge, Radio, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { CookieForm } from '../components/CookieForm';
import { CookieTable } from '../components/CookieTable';
import { EditDialog } from '../components/EditDialog';
import { Badge, Card, Meter, Stat } from '../components/ui';
import { formatBytes } from '../lib/format';
import { href } from '../lib/router';

const syncSource = () =>
  'cookieStore' in globalThis
    ? 'Cookie Store API + BroadcastChannel'
    : 'BroadcastChannel + focus checks';

export function InspectorPage() {
  const list = useCookieList();
  const budget = useCookieBudget();
  const consent = useConsent();
  const manager = useCookieManager();
  const [editing, setEditing] = useState<CookieInfo | null>(null);

  const managed = list.filter((c) => c.managed || c.internal).length;
  const enabled = (['functional', 'analytics', 'marketing'] as const).filter(
    (c) => consent.categories[c],
  );

  return (
    <>
      <div className="page-head">
        <h1>Cookie inspector</h1>
        <p className="muted">
          Everything this page can see in its cookie jar. It updates live when the server, another
          tab or another script changes a cookie.
        </p>
      </div>

      <div className="stats">
        <Stat
          label="Cookies"
          icon={<Cookie size={16} />}
          value={list.length}
          hint={`${managed} written by this app · ${list.length - managed} external`}
        />
        <Stat
          label="Request header"
          icon={<Gauge size={16} />}
          value={
            <>
              {formatBytes(budget.headerBytes)}{' '}
              <span className="stat-of">/ {formatBytes(budget.limit)}</span>
            </>
          }
          hint={
            budget.duplicated.length
              ? `Sent more than once: ${budget.duplicated.join(', ')}`
              : budget.level === 'ok'
                ? 'Sent with every request to this site.'
                : budget.level === 'warn'
                  ? 'Getting close to the common 8 KB server limit.'
                  : 'Over budget: servers may answer 431 Request Header Fields Too Large.'
          }
        >
          <Meter
            value={budget.headerBytes}
            max={budget.limit}
            level={budget.level}
            label="Cookie header budget"
          />
        </Stat>
        <Stat
          label="Consent"
          icon={<ShieldCheck size={16} />}
          value={
            consent.status === 'pending'
              ? 'Not decided'
              : enabled.length
                ? `${enabled.length} of 3 allowed`
                : 'Essential only'
          }
          hint={
            <>
              <a href={href('consent')}>Manage consent</a>
              {consent.gpc && (
                <>
                  {' '}
                  · <Badge tone="success">GPC on</Badge>
                </>
              )}
            </>
          }
        />
        <Stat
          label="Storage & sync"
          icon={<Radio size={16} />}
          value={
            manager.storage === 'cookies'
              ? 'Cookies'
              : manager.storage === 'localStorage'
                ? 'localStorage fallback'
                : 'In memory'
          }
          hint={syncSource()}
        />
      </div>

      <div className="inspector">
        <Card
          title="Set a cookie"
          description="Checked live against the rules browsers enforce silently."
          className="inspector-form"
        >
          <CookieForm />
        </Card>
        <Card
          title="Cookie jar"
          description={`${list.length} cookie${list.length === 1 ? '' : 's'} visible to JavaScript`}
        >
          <CookieTable onEdit={setEditing} />
        </Card>
      </div>

      <EditDialog
        cookie={editing}
        onClose={() => {
          setEditing(null);
        }}
      />
    </>
  );
}
