import { FILL_ONLY, Icon, SOLID, type IconProps } from './Icon';

/** One glyph per kind of chart, for the chart pickers and section headings. */

export function BarChartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 20.5V12.5H8.5V20.5M10 20.5V4.5H14V20.5M15.5 20.5V9.5H19.5V20.5M2.5 20.5H21.5" />
    </Icon>
  );
}

/** A ranked board: bars from the left, longest first. */
export function RankChartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 4.5H20.5V8.5H3.5M3.5 10H15.5V14H3.5M3.5 15.5H10.5V19.5H3.5M3.5 2.5V21.5" />
    </Icon>
  );
}

export function ScatterChartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 3.5V20.5H20.5" />
      <path
        d="M6.5 14H9.5V17H6.5ZM10 9H13V12H10ZM14 12.5H17V15.5H14ZM16.5 5H19.5V8H16.5Z"
        {...FILL_ONLY}
      />
    </Icon>
  );
}

export function RadarChartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 20 7.5V16.5L12 21 4 16.5V7.5Z" />
      <path d="M12 8 15.5 10 14.5 14.5 10 15.5 8.5 10.5Z" {...SOLID} />
    </Icon>
  );
}

/** The full stats table. */
export function TableIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 4.5H20.5V19.5H3.5ZM3.5 9.5H20.5M3.5 14.5H20.5M9.5 4.5V19.5" />
    </Icon>
  );
}
