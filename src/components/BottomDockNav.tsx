import type { ReactNode } from 'react';
import { HomeIcon, HomeSolidIcon, PlayerIcon, PlayerSolidIcon } from './icons/ui';
import { VsEmblemIcon } from './VsEmblemIcon';

export type NavTabId = 'index' | 'profile' | 'vs';

interface BottomDockNavProps {
  /** Null on a page the dock does not list (the styleguide). */
  activeTab: NavTabId | null;
  onSelectTab: (tab: NavTabId) => void;
  className?: string;
}

/** Slot widths (px) so the active marker can slide between tabs. */
const SLOT_W: Record<NavTabId, number> = { index: 52, profile: 52, vs: 64 };
const GAP = 4;

const ITEMS: ReadonlyArray<{
  id: NavTabId;
  label: string;
  renderIcon: (active: boolean) => ReactNode;
}> = [
  {
    id: 'index',
    label: 'Home',
    renderIcon: (active) => (active ? <HomeSolidIcon size={22} /> : <HomeIcon size={22} />),
  },
  {
    id: 'profile',
    label: 'Profile',
    renderIcon: (active) => (active ? <PlayerSolidIcon size={22} /> : <PlayerIcon size={22} />),
  },
  {
    id: 'vs',
    label: 'VS',
    renderIcon: () => <VsEmblemIcon />,
  },
];

/**
 * The main navigation below 1024px: a floating pill at the bottom of the screen. From 1024px the
 * header's tabs (TopNav) take over; the caller hides this one with `lg:hidden`.
 */
export function BottomDockNav({ activeTab, onSelectTab, className = '' }: BottomDockNavProps) {
  let markerLeft = 0;
  for (const item of ITEMS) {
    if (item.id === activeTab) break;
    markerLeft += SLOT_W[item.id] + GAP;
  }

  return (
    <nav
      aria-label="Primary navigation"
      className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 ${className}`}
    >
      <div className="dock">
        <div className="dock-track" style={{ gap: GAP }}>
          {activeTab && (
            <span
              aria-hidden="true"
              className="dock-marker"
              style={{ width: SLOT_W[activeTab], transform: `translateX(${markerLeft}px)` }}
            />
          )}

          {ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  if (e.detail > 0) e.currentTarget.blur();
                  onSelectTab(item.id);
                }}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                style={{ width: SLOT_W[item.id] }}
                className="dock-item"
              >
                {item.renderIcon(isActive)}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
