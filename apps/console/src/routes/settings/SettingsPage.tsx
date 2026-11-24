import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { SETTINGS_SECTIONS, type SettingsSection } from '@outpost/fixtures/types';
import { settingsQuery } from '../../api/settings';
import { panelStatus } from '../../app/panelStatus';

const route = getRouteApi('/_app/settings/$section');

// Stub: section nav + one panel. console-settings lane builds every section.
export function SettingsPage() {
  const { section } = route.useParams();
  const q = useQuery(settingsQuery);
  return (
    <main>
      <h1>Settings</h1>
      <nav aria-label="Settings">
        {SETTINGS_SECTIONS.map((s) => (
          <Link key={s} to="/settings/$section" params={{ section: s }}>{s}</Link>
        ))}
      </nav>
      <Panel title={section} status={panelStatus(q)}>
        <p>{q.data ? Object.keys(q.data[section as SettingsSection] ?? {}).length : null}</p>
      </Panel>
    </main>
  );
}
