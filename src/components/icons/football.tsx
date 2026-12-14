import { FILL_ONLY, Icon, SOLID, type IconProps } from './Icon';

/**
 * The football glyphs: what happened on the pitch, the skills a card is judged on, and the
 * competitions. Balls are round; everything else is cut from straight edges and 45° chamfers.
 */

const STAR = 'M12 5.75 13.75 10.5H18.5L14.75 13.75 16 18.5 12 15.75 8 18.5 9.25 13.75 5.5 10.5H10.25Z';
const SHIELD = 'M4.5 4.5H19.5V11.5L16.5 17.5 12 20.5 7.5 17.5 4.5 11.5Z';
const CARD = 'M12 2.5 18.5 4.5V17L12 21.5 5.5 17V4.5Z';
const FLAME = 'M13 4 18.5 11.5V16L15 20.5H9L5.5 16V12.5L8.5 8.5 10.5 11Z';
const TROPHY_CUP = 'M7 3.5H17V9.5L14.5 13.5H9.5L7 9.5Z';
const TROPHY_BASE = 'M9.5 17.5H14.5L16 20.5H8Z';
const TROPHY_REST = 'M7 5.5H3.5V8.5L5.5 10.5H7.5M17 5.5H20.5V8.5L18.5 10.5H16.5M12 13.5V17.5';

/** A goal: the ball. */
export function BallIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8.5 15.5 11 14 15H10L8.5 11ZM12 7.5V3.5M16.5 10.5 20 9.5M14.5 16 17 19M9.5 16 7 19M7.5 10.5 4 9.5" />
    </Icon>
  );
}

/** An assist: the boot that played it. */
export function BootIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 4.5H10.5V10L19 13.5 20.5 15.5V17.5H4.5ZM7.5 17.5V21M12.5 17.5V21M17.5 17.5V21" />
    </Icon>
  );
}

/** A shot, or how good the chances were. */
export function TargetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1.5" {...FILL_ONLY} />
    </Icon>
  );
}

/** Accuracy, or getting into the positions to shoot. */
export function CrosshairIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5V8M12 16V21.5M2.5 12H8M16 12H21.5" />
    </Icon>
  );
}

/** A pass: the ball and where it is sent. */
export function PassIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="5.5" cy="18.5" r="2" />
      <path d="M8.5 15.5 19 5M11.5 4.5H19.5V12.5" />
    </Icon>
  );
}

/** Progression: moving the ball up the pitch. */
export function ProgressIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 5.5 11.5 12 5 18.5M12.5 5.5 19 12 12.5 18.5" />
    </Icon>
  );
}

/** A dribble: the ball at the end of a weaving run. */
export function DribbleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 19.5 8 10.5 12.5 17 16 10" />
      <circle cx="18" cy="6" r="2.5" />
    </Icon>
  );
}

/** Creating chances. */
export function SparkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 5.5 14 10 18.5 12 14 14 12 18.5 10 14 5.5 12 10 10Z" />
    </Icon>
  );
}

/** Defending. */
export function ShieldIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={SHIELD} />
    </Icon>
  );
}

export function ShieldSolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={SHIELD} {...SOLID} />
    </Icon>
  );
}

/** A tackle: a leg sliding in along the ground to the ball. */
export function TackleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 9.5 11 17H14.5M3 20.5H21" />
      <circle cx="18" cy="16.5" r="2.5" />
    </Icon>
  );
}

/** Duels: crossed blades. */
export function DuelIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 4 4.5 19.5M5 14 10 19M4 4 19.5 19.5M19 14 14 19" />
    </Icon>
  );
}

/** Pressing: closing in on the ball from both sides. */
export function PressIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="2" />
      <path d="M3 6.5 7 12 3 17.5M21 6.5 17 12 21 17.5" />
    </Icon>
  );
}

/** Hard to get past: the wall. */
export function WallIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 5.5H20.5V18.5H3.5ZM3.5 12H20.5M12 5.5V12M8 12V18.5M16 12V18.5" />
    </Icon>
  );
}

/** In the air: the ball above a jump. */
export function AerialIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="5" r="2.5" />
      <path d="M6.5 15.5 12 10.5 17.5 15.5M6.5 20.5 12 15.5 17.5 20.5" />
    </Icon>
  );
}

/** Goalkeeping: the glove. */
export function GloveIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8.5 20.5V16.5L4.5 12.5V9.5H6.5L8.5 11.5V5L10 3.5H17L18.5 5V20.5ZM8.5 16.5H18.5M12 3.5V9M15 3.5V9" />
    </Icon>
  );
}

/** Claiming a cross: the ball held. */
export function ClaimIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="10" r="3.5" />
      <path d="M5.5 9V15.5L8.5 18.5H15.5L18.5 15.5V9M12 18.5V21.5" />
    </Icon>
  );
}

/** The player's shirt. */
export function ShirtIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8.5 3.5 3 6.5 5 10.5 7.5 9.5V20.5H16.5V9.5L19 10.5 21 6.5 15.5 3.5 14 5.5H10Z" />
    </Icon>
  );
}

/** Hot form. */
export function FlameIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={FLAME} />
    </Icon>
  );
}

export function FlameSolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={FLAME} {...SOLID} />
    </Icon>
  );
}

/** Rising form. */
export function TrendUpIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 17.5 9.5 11 13.5 15 20.5 8M15 7.5H21V13.5" />
    </Icon>
  );
}

export function TrendDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 6.5 9.5 13 13.5 9 20.5 16M15 16.5H21V10.5" />
    </Icon>
  );
}

/** A league. */
export function TrophyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={`${TROPHY_CUP}${TROPHY_BASE}${TROPHY_REST}`} />
    </Icon>
  );
}

export function TrophySolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={`${TROPHY_CUP}${TROPHY_BASE}`} {...SOLID} />
      <path d={TROPHY_REST} />
    </Icon>
  );
}

/** The Champions League; also a rating. */
export function StarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={STAR} />
    </Icon>
  );
}

export function StarSolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={STAR} {...SOLID} />
    </Icon>
  );
}

/** All competitions. */
export function LayersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.5 19.5 7.5 12 11.5 4.5 7.5ZM4.5 12 12 16 19.5 12M4.5 16.5 12 20.5 19.5 16.5" />
    </Icon>
  );
}

/** Other competitions: a cup without the league trophy's handles. */
export function CupIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 3.5H18.5V8.5L15.5 13.5H8.5L5.5 8.5ZM12 13.5V17M7.5 20.5V19L9.5 17H14.5L16.5 19V20.5Z" />
    </Icon>
  );
}

/** A knockout tie. */
export function BracketIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 5.5H10.5V18.5H3.5M10.5 12H20.5" />
    </Icon>
  );
}

/** The season card and its tier: the card's own shield, peak up and chevron base. */
export function CardIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={CARD} />
      <path d="M5.5 13.5H18.5M8.5 7.5H11.5" />
    </Icon>
  );
}

export function CardSolidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={CARD} {...SOLID} />
    </Icon>
  );
}

/** A club: a crest in two halves. */
export function ClubIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 3.5H19.5V14L12 20.5 4.5 14Z" />
      <path d="M4.5 3.5H12V20.5L4.5 14Z" {...SOLID} />
    </Icon>
  );
}

export function PitchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 5.5H21.5V18.5H2.5ZM12 5.5V18.5M2.5 9.5H5.5V14.5H2.5M21.5 9.5H18.5V14.5H21.5" />
      <circle cx="12" cy="12" r="2.5" />
    </Icon>
  );
}

export function WhistleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 8.5H17L20.5 12V17L17 20.5H12L8.5 17V12.5H3.5ZM13 8.5V5H17V8.5" />
      <circle cx="14.5" cy="14.5" r="1.5" {...FILL_ONLY} />
    </Icon>
  );
}

/** Player of the match. */
export function MedalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7.5 2.5H16.5L14.5 8.5H9.5Z" />
      <circle cx="12" cy="15" r="5.5" />
      <path d="M10.5 13.5 12 12.5V17.5" />
    </Icon>
  );
}

/** Goals let in, or a finish: the goal frame and its net. */
export function GoalNetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 19.5V5.5H20.5V19.5M3.5 12.5H20.5M9 5.5V19.5M15 5.5V19.5" />
    </Icon>
  );
}

/** A penalty: the spot in front of the goal. */
export function PenaltyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 13V4.5H19.5V13" />
      <circle cx="12" cy="18" r="2" {...FILL_ONLY} />
    </Icon>
  );
}

/** A block: the shot stopped by a body in its way. */
export function BlockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 12H12M7.5 7 12.5 12 7.5 17M16.5 4.5H20.5V19.5H16.5Z" />
    </Icon>
  );
}

/** A clearance: the ball sent up and away. */
export function ClearanceIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 13V4M7 9 12 4 17 9" />
      <circle cx="12" cy="17.5" r="3" />
    </Icon>
  );
}

/** A yellow card: the referee's card, in outline. */
export function YellowCardIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 3.5H15L17 5.5V20.5H7Z" />
    </Icon>
  );
}

/** A red card: the same card, filled. */
export function RedCardIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 3.5H15L17 5.5V20.5H7Z" {...SOLID} />
    </Icon>
  );
}
