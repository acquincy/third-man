import type { ReactNode } from 'react';
import { BRAND_LOGO_COLOR } from '../lib/brandMark';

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

function VsEmblemIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="38"
      height="22"
      viewBox="0 0 38 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 transition-[filter] duration-150 ${
        active
          ? 'drop-shadow-[0_0_6px_rgba(245,213,0,0.45)]'
          : 'group-hover:drop-shadow-[0_0_6px_rgba(245,213,0,0.4)]'
      }`}
    >
      {/* Bold slanted V */}
      <path
        d="M2.2 4H5.2L7.5 13.5L10.4 4H13.4L8.8 18H5.8L2.2 4Z"
        fill="currentColor"
      />
      {/* Center lightning bolt */}
      <path
        d="M20.4 2L18.4 9.8H21.6L16 20L17.9 11.8H14.8L20.4 2Z"
        fill="currentColor"
      />
      {/* Bold chamfered slanted S */}
      <path
        d="M26.6 4H34.5L35.6 5.3L35 8.3H32.2L32.5 6.6H27.7L27.2 9.4H33.2L34.4 10.7L33.4 16.5L31.8 18H24.3L23.2 16.7L23.8 13.6H26.6L26.3 15.4H31L31.5 12.1H25.5L24.3 10.8L25.2 5.5L26.6 4Z"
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
      renderIcon: (active) => <VsEmblemIcon active={active} />,
    },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40"
    >
      <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-[#141519]/78 backdrop-blur-xl border border-white/[0.12] shadow-[0_12px_36px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.1)]">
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
              style={{ color: BRAND_LOGO_COLOR }}
              className={`group relative ${item.widthClass} h-11 rounded-full border inline-flex items-center justify-center transition-all duration-150 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5D500]/80 ${
                isActive
                  ? 'border-[#F5D500]/85 bg-[#F5D500]/[0.12] shadow-[0_0_16px_rgba(245,213,0,0.24),inset_0_1px_0_rgba(245,213,0,0.2)] opacity-100'
                  : 'border-white/[0.08] bg-white/[0.025] opacity-85 hover:opacity-100 hover:border-[#F5D500]/65 hover:bg-[#F5D500]/[0.08] hover:shadow-[0_0_14px_rgba(245,213,0,0.2)]'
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
