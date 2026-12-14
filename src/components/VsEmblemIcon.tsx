interface VsEmblemIconProps {
  width?: number;
  height?: number;
  className?: string;
}

/**
 * The VS lockup: slanted V, lightning bolt, chamfered S.
 * Shared by the bottom dock, the profile compare action and the mark between two cards.
 */
export function VsEmblemIcon({ width = 38, height = 22, className }: VsEmblemIconProps) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 38 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M2.2 4H5.2L7.5 13.5L10.4 4H13.4L8.8 18H5.8L2.2 4Z"
        fill="currentColor"
      />
      <path d="M20.4 2L18.4 9.8H21.6L16 20L17.9 11.8H14.8L20.4 2Z" fill="currentColor" />
      <path
        d="M26.6 4H34.5L35.6 5.3L35 8.3H32.2L32.5 6.6H27.7L27.2 9.4H33.2L34.4 10.7L33.4 16.5L31.8 18H24.3L23.2 16.7L23.8 13.6H26.6L26.3 15.4H31L31.5 12.1H25.5L24.3 10.8L25.2 5.5L26.6 4Z"
        fill="currentColor"
      />
    </svg>
  );
}
