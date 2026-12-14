import { FILL_ONLY, Icon, SOLID, type IconProps } from './Icon';

/**
 * Interface glyphs: navigation, actions, disclosure, status. Corners are cut at 45°, never
 * rounded; a circle is used only where the thing is round (a lens, a clock face).
 */

/** The chamfered frame shared by Info, Help and Block. */
const FRAME = 'M7 3.5H17L20.5 7V17L17 20.5H7L3.5 17V7Z';
/** Head and shoulders, shared by Player, Users and AddPlayer. */
const HEAD = 'M10.5 4H13.5L15.5 6V9L13.5 11H10.5L8.5 9V6Z';
const SHOULDERS = 'M4.5 20.5V17.5L7.5 14.5H16.5L19.5 17.5V20.5Z';

export function HomeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 11.5 12 3.5 21 11.5M5.5 9.5V20.5H18.5V9.5M10 20.5V14.5H14V20.5" />
    </Icon>
  );
}

export function HomeSolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4.5 5.5 10.5V20.5H10V14.5H14V20.5H18.5V10.5Z" {...SOLID} />
      <path d="M3 11.5 12 3.5 21 11.5" />
    </Icon>
  );
}

export function PlayerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={`${HEAD}${SHOULDERS}`} />
    </Icon>
  );
}

export function PlayerSolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={`${HEAD}${SHOULDERS}`} {...SOLID} />
    </Icon>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7.5 4.5H10.5L12 6V9L10.5 10.5H7.5L6 9V6ZM2.5 20.5V17L5.5 14H12.5L15.5 17V20.5Z" />
      <path d="M15 4.5H16.5L18 6V9L16.5 10.5H15M16.5 14H18.5L21.5 17V20.5H18.5" />
    </Icon>
  );
}

export function AddPlayerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7.5 4.5H10.5L12 6V9L10.5 10.5H7.5L6 9V6ZM2.5 20.5V17L5.5 14H12.5L15.5 17V20.5Z" />
      <path d="M18.5 4.5V11.5M15 8H22" />
    </Icon>
  );
}

export function CompareIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.5V20.5M7.5 20.5H16.5M3.5 6.5H20.5M5.5 6.5V12.5M18.5 6.5V12.5" />
      <path d="M2.5 12.5H8.5L7 16H4ZM15.5 12.5H21.5L20 16H17Z" />
    </Icon>
  );
}

export function SwapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 8H20M16.5 4.5 20 8 16.5 11.5M20.5 16H4M7.5 12.5 4 16 7.5 19.5" />
    </Icon>
  );
}

export function ShareIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.5V15M8 7 12 3 16 7M5 11.5V18.5L7 20.5H17L19 18.5V11.5" />
    </Icon>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3V14.5M8 11 12 15 16 11M4.5 15.5V18.5L6.5 20.5H17.5L19.5 18.5V15.5" />
    </Icon>
  );
}

export function LinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10.5 7.5H6.5L3.5 10.5V13.5L6.5 16.5H10.5M13.5 7.5H17.5L20.5 10.5V13.5L17.5 16.5H13.5M8.5 12H15.5" />
    </Icon>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10.5 5.5H4.5V19.5H18.5V13.5M13.5 3.5H20.5V10.5M20 4 11 13" />
    </Icon>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.5 8.5H20.5V18.5L18.5 20.5H9.5ZM6.5 15.5H3.5V5.5L5.5 3.5H15.5V5.5" />
    </Icon>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5 21 21" />
    </Icon>
  );
}

export function FilterIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 4.5H19.5L14 11.5V19.5L10 17.5V11.5Z" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 5 19 19M19 5 5 19" />
    </Icon>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4.5V19.5M4.5 12H19.5" />
    </Icon>
  );
}

export function MinusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 12H19.5" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
    </Icon>
  );
}

export function MoreIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10.5H7V13.5H4ZM10.5 10.5H13.5V13.5H10.5ZM17 10.5H20V13.5H17Z" {...FILL_ONLY} />
    </Icon>
  );
}

/** Anticlockwise: put it back as it was. */
export function ResetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 9 9 4.5H16L20.5 9V16L16 20.5H9.5M4.5 3.5V9H10" />
    </Icon>
  );
}

/** Turn the card over: a card and the turn it makes. */
export function FlipIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6.5H13V18.5L11 20.5H4V8.5Z" />
      <path d="M9.5 2.5H16L18.5 5V15.5M15.5 12.5 18.5 15.5 21.5 12.5" />
    </Icon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 9 12 15.5 18.5 9" />
    </Icon>
  );
}

export function ChevronUpIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 15 12 8.5 18.5 15" />
    </Icon>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M15 5.5 8.5 12 15 18.5" />
    </Icon>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 5.5 15.5 12 9 18.5" />
    </Icon>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 12H20M13.5 5.5 20 12 13.5 18.5" />
    </Icon>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20.5 12H4M10.5 5.5 4 12 10.5 18.5" />
    </Icon>
  );
}

export function ArrowUpIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 20.5V4M5.5 10.5 12 4 18.5 10.5" />
    </Icon>
  );
}

export function ArrowDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.5V20M5.5 13.5 12 20 18.5 13.5" />
    </Icon>
  );
}

export function ArrowUpRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 18.5 18 6M8.5 5.5H18.5V15.5" />
    </Icon>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={FRAME} />
      <path d="M12 7V8.75M12 11V17" />
    </Icon>
  );
}

/** The "?" that opens an explainer popover. */
export function HelpIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={FRAME} />
      <path d="M9 9.5V8.5L10.5 7H13.5L15 8.5V10.5L12 12.5V14M12 15.5V17.25" />
    </Icon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7.5 10.5H18.5V18.5L16.5 20.5H5.5V12.5ZM8.5 10.5V6L10.5 3.5H13.5L15.5 6V10.5M12 14V17" />
    </Icon>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7V12L15.5 14.5" />
    </Icon>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 5.5H20.5V18.5L18.5 20.5H3.5V7.5ZM3.5 10.5H20.5M8 2.5V7M16 2.5V7" />
    </Icon>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12H20.5M12 3.5 8.5 8V16L12 20.5 15.5 16V8Z" />
    </Icon>
  );
}

export function FlagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 2.5V21.5M5.5 4.5H19L16 9 19 13.5H5.5" />
    </Icon>
  );
}

/** A total: the sum sign. */
export function SumIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M17.5 8V4.5H6.5L12.5 12 6.5 19.5H17.5V16" />
    </Icon>
  );
}
