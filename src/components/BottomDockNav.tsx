import type { ReactNode } from 'react';
import { VsEmblemIcon } from './VsEmblemIcon';

export type NavTabId = 'index' | 'profile' | 'vs';

interface BottomDockNavProps {
  activeTab: NavTabId;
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

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40"
    >
      <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-surface border border-line shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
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
              className={`group relative ${item.widthClass} h-11 rounded-full border inline-flex items-center justify-center transition-colors duration-150 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/80 ${
                isActive
                  ? 'border-signal/80 bg-signal/10 text-signal'
                  : 'border-line bg-transparent text-ink-3 hover:text-ink hover:border-line-strong'
              }`}
            >
              {item.renderIcon(isActive)}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
