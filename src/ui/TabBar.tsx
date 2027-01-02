export type Tab = 'dashboard' | 'workout' | 'food' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'M5 20V11M12 20V4M19 20v-6' },
  { id: 'workout', label: 'Workout', icon: 'M7 6v12M17 6v12M7 12h10M3.5 9v6M20.5 9v6' },
  { id: 'food', label: 'Food', icon: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1.5-3.5 4.5-3.5 7.5V14H17' },
  { id: 'settings', label: 'Settings', icon: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5' },
];

/** The four main sections, always one tap away. Hidden during a workout and a form check. */
export function TabBar({ current, onOpen }: { current: Tab; onOpen: (t: Tab) => void }) {
  return (
    <nav className="tab-bar" aria-label="Sections">
      {TABS.map((t) => (
        <button key={t.id} aria-current={t.id === current ? 'page' : undefined} onClick={() => onOpen(t.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          {t.label}
        </button>
      ))}
    </nav>
  );
}
