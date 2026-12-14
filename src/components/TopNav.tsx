import type { NavTabId } from './BottomDockNav';
import { HomeIcon, HomeSolidIcon, PlayerIcon, PlayerSolidIcon } from './icons/ui';
import { VsEmblemIcon } from './VsEmblemIcon';

interface TopNavProps {
  /** Null on a page the navigation does not list (the styleguide). */
  activeTab: NavTabId | null;
  onSelectTab: (tab: NavTabId) => void;
  className?: string;
}

const TABS: ReadonlyArray<{ id: NavTabId; label: string }> = [
  { id: 'index', label: 'Home' },
  { id: 'profile', label: 'Profile' },
  { id: 'vs', label: 'VS' },
];

function TabIcon({ id, active }: { id: NavTabId; active: boolean }) {
  if (id === 'vs') return <VsEmblemIcon className="nav-vs-mark" />;
  if (id === 'profile') return active ? <PlayerSolidIcon /> : <PlayerIcon />;
  return active ? <HomeSolidIcon /> : <HomeIcon />;
}

/**
 * The main navigation on a desktop (1024px and up): named tabs in one sunken track in the header, between the brand
 * mark and the search. Below that the bottom dock does the same job; the two are never shown
 * together (the caller hides this one with `hidden lg:flex`).
 */
export function TopNav({ activeTab, onSelectTab, className = '' }: TopNavProps) {
  return (
    <nav aria-label="Primary navigation" className={`top-nav ${className}`}>
      <div className="tabs">
        {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            className="tab"
            aria-current={isActive ? 'page' : undefined}
            onClick={(e) => {
              // A mouse click gives the focus back; a keyboard press keeps it on the tab.
              if (e.detail > 0) e.currentTarget.blur();
              onSelectTab(tab.id);
            }}
          >
            <TabIcon id={tab.id} active={isActive} />
            {/* The VS emblem already spells its name. */}
            <span className={tab.id === 'vs' ? 'sr-only' : undefined}>{tab.label}</span>
          </button>
        );
        })}
      </div>
    </nav>
  );
}
