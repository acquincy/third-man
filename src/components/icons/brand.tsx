import { FILL_ONLY, Icon, type IconProps } from './Icon';

/**
 * The brand glyphs, cut from the VS lockup (VsEmblemIcon, 38 × 22): the slanted V, the
 * lightning bolt and the chamfered S. The paths are copied from the emblem; if the emblem is
 * redrawn, redraw these with it. They are solid shapes, so strokeWidth does not change them.
 */

const EMBLEM_V = 'M2.2 4H5.2L7.5 13.5L10.4 4H13.4L8.8 18H5.8L2.2 4Z';
const EMBLEM_BOLT = 'M20.4 2L18.4 9.8H21.6L16 20L17.9 11.8H14.8L20.4 2Z';
const EMBLEM_S =
  'M26.6 4H34.5L35.6 5.3L35 8.3H32.2L32.5 6.6H27.7L27.2 9.4H33.2L34.4 10.7L33.4 16.5L31.8 18H24.3L23.2 16.7L23.8 13.6H26.6L26.3 15.4H31L31.5 12.1H25.5L24.3 10.8L25.2 5.5L26.6 4Z';

/**
 * The small VS mark: the whole lockup at 0.7, centred in the square. It is wide and short by
 * nature, so give it 20px or more; use VsEmblemIcon where there is room for the full lockup.
 */
export function VersusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g transform="translate(-1.23 4.3) scale(0.7)" {...FILL_ONLY}>
        <path d={EMBLEM_V} />
        <path d={EMBLEM_BOLT} />
        <path d={EMBLEM_S} />
      </g>
    </Icon>
  );
}

/** The emblem's bolt alone, at full height: speed, a decisive edge, sweeping off the line. */
export function BoltIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={EMBLEM_BOLT} transform="translate(-8.02 -0.1) scale(1.1)" {...FILL_ONLY} />
    </Icon>
  );
}
