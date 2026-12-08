import type { ReactNode } from 'react';
import { VsEmblemIcon } from './VsEmblemIcon';

export type NavTabId = 'index' | 'profile' | 'vs';

interface BottomDockNavProps {
  /** Null on a page the dock does not list (the styleguide). */
  activeTab: NavTabId | null;
  onSelectTab: (tab: NavTabId) => void;
}

function HomeShapeIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11.36 3.23a1 1 0 0 1 1.28 0l7.75 6.46A1 1 0 0 1 20.75 10.46V19.5A1.5 1.5 0 0 1 19.25 21H4.75a1.5 1.5 0 0 1-1.5-1.5v-9.04a1 1 0 0 1 .36-.77l7.75-6.46ZM9.75 19.5v-5a1.25 1.25 0 0 1 1.25-1.25h2a1.25 1.25 0 0 1 1.25 1.25v5h-4.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ProfileShapeIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="12" cy="7.75" r="3.75" fill="currentColor" />
      <path
        d="M4.75 19.25c0-3.31 3.25-5.75 7.25-5.75s7.25 2.44 7.25 5.75a1.25 1.25 0 0 1-1.25 1.25H6a1.25 1.25 0 0 1-1.25-1.25Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function BottomDockNav({ activeTab, onSelectTab }: BottomDockNavProps) {
  const items: Array<{
    id: NavTabId;
    label: string;
    widthClass: string;
    renderIcon: (active: boolean) => ReactNode;
  }> = [
    {
      id: 'index',
      label: 'Index',
      widthClass: 'w-13',
      renderIcon: () => <HomeShapeIcon />,
    },
    {
      id: 'profile',
      label: 'Profile',
      widthClass: 'w-13',
      renderIcon: () => <ProfileShapeIcon />,
    },
    {
      id: 'vs',
      label: 'VS',
      widthClass: 'w-16',
      renderIcon: () => <VsEmblemIcon />,
    },
  ];

  // Slot geometry (px) so the active marker can slide between tabs.
  const SLOT_W: Record<NavTabId, number> = { index: 52, profile: 52, vs: 64 };
  const GAP = 4;
  let dropletLeft = 0;
  for (const item of items) {
    if (item.id === activeTab) break;
    dropletLeft += SLOT_W[item.id] + GAP;
  }

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40"
    >
      {/* Solid pill: the one fully rounded object in the interface */}
      <div className="relative p-1.5 rounded-full bg-raised border border-line-strong shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
        <div className="relative flex items-center" style={{ gap: GAP }}>
          {/* Active marker: one surface step up with a hairline */}
          {activeTab && (
            <span
              aria-hidden="true"
              className="absolute top-0 h-11 rounded-full bg-hover border border-line-strong transition-transform duration-200 ease-out"
              style={{ width: SLOT_W[activeTab], transform: `translateX(${dropletLeft}px)` }}
            />
          )}

          {items.map((item) => {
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
                className={`relative h-11 rounded-full inline-flex items-center justify-center transition-colors duration-200 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50 ${
                  isActive ? 'text-signal' : 'text-ink-2 hover:text-ink'
                }`}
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
