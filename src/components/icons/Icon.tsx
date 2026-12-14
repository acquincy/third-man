import type { ReactElement, ReactNode, SVGProps } from 'react';

/** The one stroke weight of the set, in 24 × 24 units. */
export const ICON_STROKE = 1.75;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children' | 'width' | 'height' | 'viewBox'> {
  /** Width and height in px. A sizing class (w-5 h-5, size-[3.6cqw]) overrides it. Default 20. */
  size?: number;
  className?: string;
  /** When given, the icon is announced with this name; without it the icon is hidden from screen readers. */
  title?: string;
  /** Default 1.75. Solid glyphs keep their outline at this weight too. */
  strokeWidth?: number;
}

/** Any icon of the set: use it as the type of a prop or a map that holds an icon. */
export type IconComponent = (props: IconProps) => ReactElement;

/** Spread on a shape that is filled instead of outlined (the stroke stays, so the size holds). */
export const SOLID = { fill: 'currentColor' } as const;
/** Spread on a filled shape that must not gain a stroke (dots, the brand glyphs). */
export const FILL_ONLY = { fill: 'currentColor', stroke: 'none' } as const;

/**
 * The base every icon is drawn on: 24 × 24, currentColor, one stroke weight, butt caps and mitre
 * joins, no fill unless a shape asks for one.
 */
export function Icon({
  size = 20,
  title,
  strokeWidth = ICON_STROKE,
  children,
  ...rest
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      strokeMiterlimit={4}
      focusable="false"
      {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })}
      {...rest}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}
