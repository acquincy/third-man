import { useEffect, useMemo, useRef, useState } from 'react';
import { buildVsRows, type ExportCardPayload, type VsComparisonRow, type VsRadarAxis } from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import {
  DISPLAY_METRICS,
  GROUP_NAME,
  formatMetric,
  metricLabel,
  metricValue,
  profileSections,
  radarLabel,
} from '../lib/metrics';
import { METRICS_BY_ID, RADAR_BY_GROUP, formatValue, per90, percentileIn, type MetricDef } from '../lib/stats';
import {
  cardFor,
  scoreMatchup,
  sharedScopeKinds,
  viewForKind,
  type SeasonCard,
} from '../services/playerRepository';
import type { Player, ScopeKind, StatMode } from '../types/player';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerCard } from './PlayerCard';
import { CopyLinkButton } from './Poster';
import { VsEmblemIcon } from './VsEmblemIcon';
import {
  AddPlayerIcon,
  ArrowDownIcon,
  BoltIcon,
  CheckIcon,
  ClaimIcon,
  CloseIcon,
  LockIcon,
  PitchIcon,
  ProgressIcon,
  ResetIcon,
  SearchIcon,
  ShareIcon,
  SumIcon,
  WallIcon,
  statIcons,
  type IconComponent,
} from './icons';
import { CompIcon } from './CompIcon';
import { SelectMenu } from './SelectMenu';

interface VsViewProps {
  allPlayers: Player[];
  /** Default views; the competition is chosen with `scope`. */
  playerA: Player;
  playerB: Player | null;
  /** League, Champions League or all competitions (league and Champions League combined). */
  scope: ScopeKind;
  onSelectScope: (scope: ScopeKind) => void;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
  onOpenProfile: (player: Player) => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

interface VsMatchupProps extends Omit<VsViewProps, 'playerB'> {
  /** Both players as views of the chosen competition. */
  playerB: Player;
  /** Competitions both players have numbers in. */
  sharedScopes: ScopeKind[];
}

/** Totals or per 90, each with its sign: a sum, a clock. */
const MODE_OPTIONS: Array<{ value: StatMode; label: string; Icon: IconComponent }> = [
  { value: 'total', label: 'Totals', Icon: SumIcon },
  { value: 'per90', label: 'Per 90', Icon: statIcons.minutes },
];

/** The share card prints season totals, like the page. */
const MODE: StatMode = 'total';

type Lead = 'A' | 'B' | null;

/** Which side has the better figure; a side with no figure never leads. */
function leadOf(valA: number | null, valB: number | null, lowerIsBetter = false): Lead {
  if (valA === null && valB === null) return null;
  if (valB === null) return 'A';
  if (valA === null) return 'B';
  if (valA === valB) return null;
  return valA > valB !== lowerIsBetter ? 'A' : 'B';
}

interface TugBarProps {
  /** How much each side has. */
  a: number;
  b: number;
  /** Who gets the full-strength bar; the other keeps its colour, dimmed. Level: both full. */
  lead: Lead;
  /** A fixed scale (99 for card stats). Without it the bigger side fills its half. */
  max?: number;
}

/** Two bars that meet in the middle: each grows out from the centre line. */
function TugBar({ a, b, lead, max }: TugBarProps) {
  const top = max ?? Math.max(a, b);
  const width = (v: number) => (top > 0 ? Math.min(100, Math.max(0, (v / top) * 100)) : 0);
  return (
    <div aria-hidden="true" className="vs-bar">
      <div className="vs-bar-half vs-bar-half-a">
        <div className="vs-bar-fill" data-lead={lead !== 'B'} style={{ width: `${width(a)}%` }} />
      </div>
      <div className="vs-bar-half vs-bar-half-b">
        <div className="vs-bar-fill" data-lead={lead !== 'A'} style={{ width: `${width(b)}%` }} />
      </div>
    </div>
  );
}

interface TugRowData {
  id: string;
  label: string;
  /** Bar amounts for each side. */
  a: number;
  b: number;
  /** The figures shown at each end of the bar. */
  textA: string;
  textB: string;
  /** The side with the better figure: the bigger one, or the smaller where fewer is better. */
  lead: Lead;
  /** True for stats where the smaller number is the better one: a down-arrow cue beside the name. */
  fewerIsBetter?: boolean;
  /** The stat's own icon, beside its name. */
  icon?: IconComponent;
  /** The name is already printed by the group's title: keep it for screen readers only. */
  hideLabel?: boolean;
  /** A fixed bar scale instead of the bigger side filling its half. */
  max?: number;
  /** What a screen reader calls the row when the visible label is not enough. */
  ariaLabel?: string;
}

/**
 * A figure as the page prints it: a true minus (U+2212) for a hyphen and an en dash for a missing
 * value, whichever formatter the text came from.
 */
const figText = (text: string) => (text === '—' ? '–' : text.replace(/^-(?=[\d.])/, '−'));

/** The size of every stat icon in the rows, px. */
const ROW_ICON = 14;

/** One stat: its icon and name in the centre, each player's figure at their end of the joined bar. */
function TugRow({
  label,
  a,
  b,
  textA,
  textB,
  lead,
  fewerIsBetter,
  icon: RowIcon,
  hideLabel,
  max,
  ariaLabel,
}: TugRowData) {
  return (
    <li
      className="vs-row"
      data-bare={hideLabel || undefined}
      aria-label={ariaLabel ?? `${label}${fewerIsBetter ? ' (fewer is better)' : ''}: ${textA} against ${textB}`}
    >
      <div className={hideLabel ? 'sr-only' : 'vs-row-label'}>
        {RowIcon && <RowIcon size={ROW_ICON} />}
        <span className="min-w-0">{label}</span>
        {fewerIsBetter && (
          <span className="vs-row-fewer" role="img" aria-label="Fewer is better" title="Fewer is better">
            <ArrowDownIcon size={10} strokeWidth={2.5} />
          </span>
        )}
      </div>
      <div className="vs-row-line">
        <span className="vs-fig" data-lead={lead === 'A'}>
          {figText(textA)}
        </span>
        <TugBar a={a} b={b} lead={lead} max={max} />
        <span className="vs-fig vs-fig-b" data-lead={lead === 'B'}>
          {figText(textB)}
        </span>
      </div>
    </li>
  );
}

/** The icon over each group of stats, by section id (profile sections and the all-competitions ones). */
const SECTION_ICONS: Record<string, IconComponent> = {
  scoring: statIcons.goals,
  shooting: statIcons.shots,
  creating: statIcons.creation,
  onBall: statIcons.dribbling,
  defending: statIcons.defending,
  discipline: statIcons.discipline,
  overall: statIcons.rating,
  shotStopping: statIcons.goalkeeping,
  keeping: WallIcon,
  command: ClaimIcon,
  distribution: statIcons.passing,
  season: statIcons.games,
  form: statIcons.form,
};

/** The icon beside each stat's name, by metric id (and the ids of the all-competitions rows). */
const ROW_ICONS: Record<string, IconComponent> = {
  // Scoring
  goals: statIcons.goals,
  npg: statIcons.goals,
  goalContrib: statIcons.goals,
  npxg: statIcons.accuracy,
  finishing: statIcons.conceded,
  npxgPerShot: statIcons.accuracy,
  boxTouches: PitchIcon,
  bigChancesMissed: CloseIcon,
  // Shooting
  shots: statIcons.shots,
  sot: statIcons.shots,
  xg: statIcons.accuracy,
  conversion: statIcons.conceded,
  sotPct: statIcons.shots,
  finishingPerShot: statIcons.conceded,
  // Creating
  assists: statIcons.assists,
  xa: statIcons.assists,
  chancesCreated: statIcons.creation,
  bigChancesCreated: statIcons.creation,
  crossesWon: statIcons.passing,
  // On the ball
  dribbles: statIcons.dribbling,
  dribblePct: statIcons.dribbling,
  lbp: ProgressIcon,
  longBalls: statIcons.passing,
  passPct: statIcons.passing,
  longPct: statIcons.passing,
  dispPer100: LockIcon,
  // Defending
  tklIntPadj: statIcons.tackles,
  recoveriesPadj: ResetIcon,
  possWonF3: statIcons.pressing,
  duelPct: statIcons.duels,
  clearancesPadj: statIcons.clearances,
  blocksPadj: statIcons.blocks,
  aerialsWon: statIcons.aerial,
  aerialPct: statIcons.aerial,
  dribbledPast: WallIcon,
  // Discipline and rating
  fouls: statIcons.discipline,
  foulsWon: statIcons.discipline,
  yellow: statIcons.yellow,
  red: statIcons.red,
  rating: statIcons.rating,
  // Goalkeeping
  goalsPrevented: statIcons.goalkeeping,
  savePct: statIcons.goalkeeping,
  saves: statIcons.goalkeeping,
  goalsConceded: statIcons.conceded,
  cleanSheets: LockIcon,
  penSaves: statIcons.penalties,
  highClaims: ClaimIcon,
  sweeper: BoltIcon,
  gkLongPct: statIcons.passing,
  gkPassPct: statIcons.passing,
  // All competitions
  games: statIcons.games,
  minutes: statIcons.minutes,
  ga90: statIcons.goals,
  potm: statIcons.potm,
  'f-goals': statIcons.goals,
  'f-assists': statIcons.assists,
  'f-games': statIcons.games,
  'f-rating': statIcons.rating,
};

/** The icon of each card stat, by face slot id. */
const FACE_ICONS: Record<string, IconComponent> = {
  acc: statIcons.accuracy,
  sho: statIcons.shots,
  pas: statIcons.passing,
  dri: statIcons.dribbling,
  def: statIcons.defending,
  phy: statIcons.physical,
  div: statIcons.goalkeeping,
  han: ClaimIcon,
  kic: ProgressIcon,
  ref: WallIcon,
  spd: BoltIcon,
  gkpas: statIcons.passing,
};

/** Bar amounts for two values: the bigger value gets the longer bar. */
function tugAmounts(valA: number | null, valB: number | null): { a: number; b: number } | null {
  if (valA === null && valB === null) return null;
  let a = valA ?? 0;
  let b = valB ?? 0;
  // Values below zero (goals prevented, finishing) are shifted so both bars start at the centre.
  const floor = Math.min(0, a, b);
  a -= floor;
  b -= floor;
  return { a, b };
}

/** Goals plus assists per 90, once there are enough minutes for it to mean something. */
function gaPer90(player: Player): number | null {
  return player.minutes >= 270 ? per90(player.line.goals + player.line.assists, player.minutes) : null;
}

function basicTug(
  id: string,
  label: string,
  a: number | null,
  b: number | null,
  format: 'integer' | 'decimal2' = 'integer'
): TugRowData | null {
  const amounts = tugAmounts(a, b);
  return amounts
    ? {
        id,
        label,
        ...amounts,
        lead: leadOf(a, b),
        textA: formatValue(a, format),
        textB: formatValue(b, format),
        icon: ROW_ICONS[id],
      }
    : null;
}

/**
 * The view a card is built from. The raw all-competitions view has no ranking pool, so its card
 * would have no face stats, skills or tier: use League + Champions League, else the league.
 */
function rankedViewOf(player: Player): Player {
  if (player.comp !== 'all') return player;
  return viewForKind(player, 'all') ?? viewForKind(player, 'league') ?? player;
}

/** One card: the full face at every width; it turns over from 640px, where the back is readable. */
function VsCard({ card, which, animate = false }: { card: SeasonCard; which: 'A' | 'B'; animate?: boolean }) {
  const from = which === 'A' ? 'left' : 'right';
  return (
    <div className="vs-card" data-side={which}>
      <div className="sm:hidden">
        <PlayerCard card={card} animate={animate} from={from} />
      </div>
      <div className="hidden sm:block">
        <PlayerCard card={card} flippable animate={animate} from={from} />
      </div>
    </div>
  );
}

function VsMatchupView({
  allPlayers,
  playerA,
  playerB,
  scope,
  sharedScopes,
  onSelectScope,
  onSelectPlayerA,
  onSelectPlayerB,
  onExportCard,
}: VsMatchupProps) {
  // All competitions is league and Champions League combined, which carries every stat. A player
  // with neither falls back to match-log totals (goals, assists, ratings): shown side by side only.
  const scored = playerA.comp !== 'all' && playerB.comp !== 'all';
  const isGKMatchup = playerA.roleGroup === 'GK' && playerB.roleGroup === 'GK';
  // Figures as season totals or per 90; the bars follow the figures.
  const [mode, setMode] = useState<StatMode>('total');

  // The score and verdict are not shown on the page; the share card and the caveats still read them.
  const { result, pool } = useMemo(() => scoreMatchup(playerA, playerB), [playerA, playerB]);
  const { score, verdict } = result;
  // The cards (drawn, listed under Card stats and sent to the share image) come from a ranked view.
  const cardA = useMemo(() => cardFor(rankedViewOf(playerA)), [playerA]);
  const cardB = useMemo(() => cardFor(rankedViewOf(playerB)), [playerB]);

  // A round neither player has a number for (FotMob publishes fewer Champions League stats,
  // or a sample is too small) is left out.
  const rows: VsComparisonRow[] = useMemo(
    () => buildVsRows(playerA, playerB, result, MODE).filter((row) => row.outcome !== 'void'),
    [playerA, playerB, result]
  );

  // Every stat both players are measured on, in the profile's sections and order.
  const groupedSections = useMemo(() => {
    const sections = profileSections(isGKMatchup ? 'GK' : playerA.roleGroup);
    return sections
      .map((sec) => ({
        id: sec.id,
        title: sec.title,
        rows: sec.metricIds
          .map((id) => DISPLAY_METRICS[id])
          .filter((def): def is MetricDef => Boolean(def))
          .map((def): TugRowData | null => {
            const valA = metricValue(playerA, def, mode);
            const valB = metricValue(playerB, def, mode);
            const amounts = tugAmounts(valA, valB);
            if (!amounts) return null;
            return {
              id: def.id,
              label: metricLabel(def, mode).replace(/ \(PAdj\)$/, ''),
              ...amounts,
              lead: leadOf(valA, valB, def.lowerIsBetter),
              textA: formatMetric(valA, def, mode),
              textB: formatMetric(valB, def, mode),
              fewerIsBetter: def.lowerIsBetter || undefined,
              icon: ROW_ICONS[def.id],
            };
          })
          .filter((r): r is TugRowData => r !== null),
      }))
      .filter((sec) => sec.rows.length > 0);
  }, [playerA, playerB, mode, isGKMatchup]);

  // The unscored all-competitions comparison.
  const basicSections = useMemo(() => {
    const a = playerA;
    const b = playerB;
    const season = [
      basicTug('games', 'Games', a.line.apps, b.line.apps),
      basicTug('goals', 'Goals', a.line.goals, b.line.goals),
      basicTug('assists', 'Assists', a.line.assists, b.line.assists),
      basicTug('minutes', 'Minutes', a.minutes, b.minutes),
      basicTug('ga90', 'Goals + assists per 90', gaPer90(a), gaPer90(b), 'decimal2'),
      basicTug('rating', 'Average rating', a.line.rating, b.line.rating, 'decimal2'),
      basicTug('potm', 'Player of the match', a.allx?.potm ?? null, b.allx?.potm ?? null),
    ].filter((r): r is TugRowData => r !== null);
    const recent = a.form30 && b.form30 ? { a: a.form30, b: b.form30, title: 'Last 30 days' } : null;
    const form = recent
      ? [
          basicTug('f-goals', 'Goals', recent.a.goals, recent.b.goals),
          basicTug('f-assists', 'Assists', recent.a.assists, recent.b.assists),
          basicTug('f-games', 'Games', recent.a.matches, recent.b.matches),
          basicTug('f-rating', 'Average rating', recent.a.avgRating, recent.b.avgRating, 'decimal2'),
        ].filter((r): r is TugRowData => r !== null)
      : [];
    return [
      { id: 'season', title: 'Season, all competitions', rows: season },
      { id: 'form', title: recent?.title ?? '', rows: form },
    ].filter((sec) => sec.rows.length > 0);
  }, [playerA, playerB]);

  // Radar axes for the share card only; the page itself no longer draws the radar.
  const exportRadarAxes: VsRadarAxis[] = useMemo(() => {
    const ids =
      playerA.roleGroup === playerB.roleGroup
        ? RADAR_BY_GROUP[playerA.roleGroup]
        : result.rounds.map((r) => r.metric.id);
    return ids
      .map((id) => ({
        label: radarLabel(METRICS_BY_ID[id]),
        pctA: percentileIn(pool, id, playerA.ctx),
        pctB: percentileIn(pool, id, playerB.ctx),
      }))
      .filter((axis) => axis.pctA !== null || axis.pctB !== null);
  }, [playerA, playerB, result, pool]);

  const openShare = () =>
    onExportCard({
      kind: 'vs',
      playerA,
      playerB,
      rows,
      score,
      verdict,
      radarAxes: exportRadarAxes,
      mode: MODE,
      cardA,
      cardB,
    });

  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGKMatchup ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGKMatchup]
  );

  const sameLeague = playerA.leagueId === playerB.leagueId;
  const scopeOptions = [
    {
      value: 'all' as const,
      label: 'All competitions',
      icon: <CompIcon comp="all" />,
      description: 'League and Champions League combined',
      disabled: !sharedScopes.includes('all'),
    },
    {
      value: 'league' as const,
      icon: <CompIcon comp="league" />,
      // Named when both play in the same covered league; otherwise each player's own league.
      label: sameLeague && sharedScopes.includes('league') ? playerA.league : 'League',
      description: sharedScopes.includes('league')
        ? sameLeague
          ? undefined
          : 'Each player in their own league'
        : 'Both players need league minutes in a covered league',
      disabled: !sharedScopes.includes('league'),
    },
    {
      value: 'ucl' as const,
      label: 'Champions League',
      icon: <CompIcon comp="ucl" />,
      description: sharedScopes.includes('ucl') ? undefined : 'Both players need Champions League minutes this season',
      disabled: !sharedScopes.includes('ucl'),
    },
  ];

  const picker = (player: Player, which: 'A' | 'B') => (
    <PlayerCombobox
      selected={player}
      players={compatiblePool}
      allPlayers={allPlayers}
      isGKMatchup={isGKMatchup}
      onSelect={which === 'A' ? onSelectPlayerA : onSelectPlayerB}
      align={which === 'A' ? 'left' : 'right'}
    />
  );

  const sections = scored ? groupedSections : basicSections;

  // The six numbers printed on each card, as rows: bars on the card's own 0–99 scale.
  const cardRows: TugRowData[] = useMemo(() => {
    if (cardA.faceKind !== 'ranked' || cardB.faceKind !== 'ranked' || cardA.face.length !== cardB.face.length) {
      return [];
    }
    return cardA.face.map((fa, i) => {
      const fb = cardB.face[i];
      return {
        id: fa.id,
        label: fa.name,
        a: fa.pct ?? 0,
        b: fb.pct ?? 0,
        textA: fa.value,
        textB: fb.value,
        lead: leadOf(fa.pct, fb.pct),
        icon: FACE_ICONS[fa.id],
        max: 99,
        ariaLabel: `${fa.name}: ${playerA.lastName} ${fa.value}, ${playerB.lastName} ${fb.value}`,
      };
    });
  }, [cardA, cardB, playerA.lastName, playerB.lastName]);

  const crossPosition = scored && verdict.crossPosition;
  const crossLeague = scope === 'league' && playerA.leagueId !== playerB.leagueId;

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-4 sm:space-y-6 min-w-0">
      {/* The face-off: two season cards and the VS mark between them */}
      <div className="panel p-4 sm:p-6 lg:p-8 min-w-0">
        {/* Each player's key over their card; the competition, quiet, beside the right one */}
        <div className="vs-top">
          {picker(playerA, 'A')}
          <div className="vs-top-end">
            <SelectMenu
              ariaLabel="Competition"
              value={scope}
              onChange={onSelectScope}
              options={scopeOptions}
              align="end"
              className="vs-scope"
            />
            {picker(playerB, 'B')}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,300px)] gap-x-4 sm:gap-x-6 lg:gap-x-8 gap-y-5 sm:gap-y-6 items-start lg:items-center">
          <VsCard card={cardA} which="A" animate />

          {/* Under the cards on small screens, between them on wide ones */}
          <div className="order-last lg:order-none col-span-2 lg:col-span-1 min-w-0 text-center">
            <div className="flex justify-center">
              <VsEmblemIcon className="vs-beacon text-signal w-[clamp(6rem,17vw,11rem)] h-auto" />
            </div>

            <div className="mt-4 sm:mt-6 flex items-center justify-center gap-2">
              {scored && (
                <button
                  type="button"
                  onClick={openShare}
                  aria-label="Share this result"
                  title="Share this result"
                  className="btn btn-primary"
                >
                  <ShareIcon />
                  <span aria-hidden="true">Share</span>
                </button>
              )}
              <CopyLinkButton />
            </div>
          </div>

          <VsCard card={cardB} which="B" animate />
        </div>

        {isGKMatchup && (
          <p className="vs-caveats mt-5 text-center">Goalkeepers are compared only with goalkeepers.</p>
        )}
      </div>

      {/* The six numbers on each card, in the same rows as the list below, smaller */}
      {cardRows.length > 0 && (
        <div className="panel px-4 py-3.5 sm:px-6 sm:py-4 min-w-0 max-w-[880px] lg:max-w-[1040px] mx-auto">
          <header className="section-head items-center mb-1.5">
            <h2 className="section-title section-title-sm">Card stats</h2>
            <InfoPopover title="Card stats" align="right">
              <p>The six numbers printed on each card, 0 to 99, ranked among {cardA.facePeerLabel}.</p>
              {scope === 'all' && <p>Card figures are from League + Champions League.</p>}
            </InfoPopover>
          </header>
          <ul className="vs-rows vs-rows-compact vs-card-stats">
            {cardRows.map((row) => (
              <TugRow key={row.id} {...row} />
            ))}
          </ul>
        </div>
      )}

      {/* Stat by stat: one bar each, meeting in the middle */}
      <div className="panel py-4 sm:py-6 px-4 sm:px-6 min-w-0 max-w-[880px] lg:max-w-[1040px] mx-auto">
        <header className="section-head items-center mb-0 pb-4 border-b border-line">
          <div className="min-w-0 flex items-center gap-1.5">
            <h2 className="section-title">Stat by stat</h2>
            <InfoPopover title="Stat by stat" align="left">
              {scored ? (
                <>
                  <p>
                    One bar per stat, split in the middle. The longer side has more; the better figure is the
                    brighter one. A down arrow beside a name marks a stat where fewer is better: there the
                    smaller number is the brighter one.
                  </p>
                  <p>
                    Per 90 divides a total by minutes played and multiplies by 90. Rates such as pass accuracy
                    are the same in both.
                  </p>
                </>
              ) : (
                <p>
                  Club matches in every competition; friendlies and internationals are left out. Only goals,
                  assists and ratings are published for all of them.
                </p>
              )}
            </InfoPopover>
          </div>
          {scored && (
            <div role="group" aria-label="Figures as totals or per 90" className="tabs segmented">
              {MODE_OPTIONS.map(({ value, label, Icon: ModeIcon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={mode === value ? 'tab tab-active' : 'tab'}
                >
                  <ModeIcon />
                  {label}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="vs-groups">
          {sections.map((sec) => {
            const SectionIcon = SECTION_ICONS[sec.id];
            // A group of one stat with the same name as its title prints the name once, as the title.
            const titleIsRow =
              sec.rows.length === 1 && sec.rows[0].label.toLowerCase() === sec.title.toLowerCase();
            return (
              <section key={sec.id} className="vs-group" aria-labelledby={`vs-group-${sec.id}`}>
                <h3 id={`vs-group-${sec.id}`} className="section-kicker vs-group-title">
                  {SectionIcon && (
                    <span className="vs-group-chip" aria-hidden="true">
                      <SectionIcon size={ROW_ICON} />
                    </span>
                  )}
                  <span className="min-w-0">{sec.title}</span>
                </h3>
                <ul className="vs-rows">
                  {sec.rows.map((row) => (
                    <TugRow key={row.id} {...row} hideLabel={titleIsRow} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        {(crossPosition || crossLeague) && (
          <div className="vs-caveats mt-3 pt-3 border-t border-line space-y-0.5 text-center">
            {crossPosition && (
              <p>
                Different positions ({GROUP_NAME[playerA.roleGroup].toLowerCase()} and{' '}
                {GROUP_NAME[playerB.roleGroup].toLowerCase()}): only stats both are measured on.
              </p>
            )}
            {crossLeague && <p>Different leagues: not adjusted for league strength.</p>}
          </div>
        )}
      </div>
    </section>
  );
}

export function VsView(props: VsViewProps) {
  const { allPlayers, playerA, playerB, onSelectPlayerB } = props;
  const mismatched =
    playerB !== null && (playerA.roleGroup === 'GK') !== (playerB.roleGroup === 'GK');

  // A goalkeeper can't face an outfield player: swap in a compatible opponent.
  useEffect(() => {
    if (!mismatched) return;
    const isAGK = playerA.roleGroup === 'GK';
    const fits = (p: Player) => p.id !== playerA.id && (p.roleGroup === 'GK') === isAGK;
    const compatible =
      allPlayers.find((p) => fits(p) && p.qualified && p.leagueId === playerA.leagueId) ||
      allPlayers.find((p) => fits(p) && p.qualified) ||
      allPlayers.find(fits);
    if (compatible) onSelectPlayerB(compatible);
  }, [mismatched, playerA, allPlayers, onSelectPlayerB]);

  // Both players in the chosen competition. App resolves `scope` to one both players have.
  const viewA = (playerB && viewForKind(playerA, props.scope)) || playerA;
  const viewB = playerB ? (viewForKind(playerB, props.scope) ?? playerB) : null;
  const sharedScopes = useMemo(
    () => (playerB ? sharedScopeKinds(playerA, playerB) : []),
    [playerA, playerB]
  );

  if (!playerB || !viewB || mismatched) {
    return (
      <VsOpponentPicker
        allPlayers={props.allPlayers}
        playerA={props.playerA}
        onSelectPlayerA={props.onSelectPlayerA}
        onSelectPlayerB={props.onSelectPlayerB}
      />
    );
  }

  return <VsMatchupView {...props} playerA={viewA} playerB={viewB} sharedScopes={sharedScopes} />;
}

/**
 * Half-filled VS state: player A is locked in, slot B waits for a pick.
 * Reached from the profile Compare action and from a cleared opponent.
 */
function VsOpponentPicker({
  allPlayers,
  playerA,
  onSelectPlayerA,
  onSelectPlayerB,
}: {
  allPlayers: Player[];
  playerA: Player;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
}) {
  const isGK = playerA.roleGroup === 'GK';
  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGK]
  );
  const opponentPool = useMemo(
    () => compatiblePool.filter((p) => p.id !== playerA.id),
    [compatiblePool, playerA.id]
  );
  const cardA = useMemo(() => cardFor(rankedViewOf(playerA)), [playerA]);

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* A's card is on the table; B's place is an empty card */}
      <div className="panel p-4 sm:p-6 lg:p-8 min-w-0">
        <div className="max-w-[680px] mx-auto">
          <div className="vs-top">
            <PlayerCombobox
              selected={playerA}
              players={compatiblePool}
              allPlayers={allPlayers}
              isGKMatchup={isGK}
              onSelect={onSelectPlayerA}
              align="left"
            />
          </div>
          <div className="grid grid-cols-2 gap-x-4 sm:gap-x-10 items-start">
            <VsCard card={cardA} which="A" />

            {/* The picker's menu hangs from the slot's right edge, so it stays on a phone's screen */}
            <div className="vs-empty-slot">
              <p className="font-editorial text-figure sm:text-name text-ink-3 leading-none">Opponent</p>
              <PlayerCombobox
                selected={null}
                players={opponentPool}
                allPlayers={allPlayers}
                isGKMatchup={isGK}
                onSelect={onSelectPlayerB}
                align="right"
                anchor="slot"
              />
            </div>
          </div>
        </div>

        {isGK && (
          <p className="vs-caveats mt-5 text-center">Goalkeepers are compared only with goalkeepers.</p>
        )}
      </div>
    </section>
  );
}

interface PlayerComboboxProps {
  /** The player in this place; null for the empty opponent slot. */
  selected: Player | null;
  players: Player[];
  allPlayers: Player[];
  isGKMatchup: boolean;
  onSelect: (player: Player) => void;
  /** Which edge the menu hangs from. */
  align: 'left' | 'right';
  /** 'slot': the menu hangs from the nearest positioned ancestor instead of the key itself. */
  anchor?: 'key' | 'slot';
}

/** The key over a card: a player with a plus. It opens the list of players for that place. */
function PlayerCombobox({
  selected,
  players,
  allPlayers,
  isGKMatchup,
  onSelect,
  align,
  anchor = 'key',
}: PlayerComboboxProps) {
  const label = selected ? `Change player: ${selected.name}` : 'Add an opponent';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const trimmedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!trimmedQuery) {
      // Suggestions come from the big five; typing searches every league.
      return players
        .filter((p) => p.qualified && p.leagueTier === 'big5')
        .sort((a, b) =>
          isGKMatchup
            ? (b.line.saves ?? 0) - (a.line.saves ?? 0)
            : b.line.goals + b.line.assists - (a.line.goals + a.line.assists)
        )
        .slice(0, 12);
    }
    return players
      .filter((p) =>
        `${p.name} ${p.squad} ${p.league} ${p.roleGroup}`.toLowerCase().includes(trimmedQuery)
      )
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 14);
  }, [players, trimmedQuery, isGKMatchup]);

  const hiddenGKMatch = useMemo(() => {
    if (!trimmedQuery || isGKMatchup) return false;
    return allPlayers.some(
      (p) =>
        p.roleGroup === 'GK' &&
        `${p.name} ${p.squad} ${p.league} ${p.roleGroup}`.toLowerCase().includes(trimmedQuery)
    );
  }, [allPlayers, trimmedQuery, isGKMatchup]);

  return (
    <div
      ref={containerRef}
      className={anchor === 'key' ? 'relative shrink-0' : 'shrink-0'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`btn btn-secondary btn-icon ${selected ? '' : 'btn-lg'}`}
        aria-expanded={open}
        aria-label={label}
        title={label}
      >
        <AddPlayerIcon />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-1.5 w-[min(300px,calc(100vw-4rem))] panel-raised overflow-hidden text-left pt-2 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mx-2 mb-2 flex items-center gap-2.5 h-10 px-3.5 rounded-full bg-sunken border border-line focus-within:border-line-hover">
            <SearchIcon size={16} className="text-ink-3 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isGKMatchup ? 'Filter goalkeepers' : 'Filter outfield players'}
              className="w-full bg-transparent text-base sm:text-body text-ink placeholder-ink-4 focus:outline-none"
            />
          </div>
          <div className="max-h-72 overflow-y-auto overscroll-contain pb-2">
            {filtered.length === 0 ? (
              <div className="px-4 py-6 text-center text-body text-ink-3">
                {hiddenGKMatch
                  ? 'Goalkeepers are compared only with goalkeepers'
                  : 'No matching players'}
              </div>
            ) : (
              <>
                {filtered.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelect(p);
                      setOpen(false);
                    }}
                    className="w-full min-h-12 sm:min-h-11 px-4 py-2 flex items-center gap-4 text-left hover:bg-hover focus:outline-none focus-visible:bg-hover transition-colors duration-100"
                  >
                    <PlayerAvatar player={p} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold text-ink truncate">{p.name}</span>
                      <span className="block text-meta text-ink-3 truncate">
                        {formatShortClubName(p.squad)} · {p.roleGroup}
                      </span>
                    </span>
                    <span aria-hidden="true" className="grid place-items-center size-5 shrink-0">
                      {p.id === selected?.id && <CheckIcon size={18} className="text-ink" />}
                    </span>
                  </button>
                ))}
                {hiddenGKMatch && (
                  <div className="mt-1 px-4 py-2 text-meta text-ink-3 border-t border-line">
                    Goalkeepers are compared only with goalkeepers
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
