import { useRef, type CSSProperties } from 'react';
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
 * The main navigation on a desktop (1024px and up): three equal tabs in one pill-shaped track that
 * fills the middle of the header. The current page is marked by a pill that flows between the tabs
 * like a drop of liquid: its leading edge runs ahead, the trailing edge catches up, and it settles
 * with a small wobble (nav.css). Below 1024px the bottom dock does the same job; the two are never
 * shown together (the caller hides this one with `hidden lg:flex`).
 */
export function TopNav({ activeTab, onSelectTab, className = '' }: TopNavProps) {
  const index = TABS.findIndex((tab) => tab.id === activeTab);
  // Which way the marker last travelled, and a tick that restarts its wobble on every move.
  const last = useRef(index);
  const move = useRef({ dir: 'right' as 'left' | 'right', tick: 0 });
  if (index !== last.current) {
    if (index >= 0 && last.current >= 0) move.current = { dir: index > last.current ? 'right' : 'left', tick: move.current.tick + 1 };
    last.current = index;
  }

  return (
    <nav aria-label="Primary navigation" className={`top-nav ${className}`}>
      <div className="tabs top-nav-track" style={{ '--tab-count': TABS.length } as CSSProperties}>
        <span
          aria-hidden="true"
          className="top-nav-drop"
          data-dir={move.current.dir}
          data-wobble={move.current.tick % 2 ? 'a' : 'b'}
          hidden={index < 0}
          style={{ '--tab-at': Math.max(index, 0) } as CSSProperties}
        />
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
