import { useMemo, type ReactNode } from 'react';
import { formatShortClubName } from '../lib/clubs';
import { cardFor } from '../services/playerRepository';
import type { Player } from '../types/player';
import { ClubBadge, CREST } from './ClubBadge';
import { PlayerCard } from './PlayerCard';
import { ProgressIcon, ResetIcon, ShieldIcon, WallIcon, statIcons, type IconComponent } from './icons';

/** One figure in a preview: an icon, the figure, and a short name under it. */
export interface PreviewStat {
  label: string;
  value: string;
  /** The icon; when omitted it is chosen from the label. */
  icon?: IconComponent;
  /** A rise is printed in green, a dip in red, the chart's own figure in yellow. */
  tone?: 'up' | 'down' | 'lead';
}

/** The icon a short stat label stands for, for callers that only have the label. */
const ICON_BY_LABEL: Array<[RegExp, IconComponent]> = [
  [/^(gls|goals|npg|g\+a)$/i, statIcons.goals],
  [/^(ast|assists)$/i, statIcons.assists],
  [/^(xa|chances)$/i, statIcons.creation],
  [/^(xg|npxg|xg\/shot)$/i, statIcons.accuracy],
  [/^(sh|shots)$/i, statIcons.shots],
  [/^(min|minutes)$/i, statIcons.minutes],
  [/^(games|apps)$/i, statIcons.games],
  [/^rating$/i, statIcons.rating],
  [/^(tkl|tackles|tkl\+int)$/i, statIcons.tackles],
  [/^(int\.?|interceptions)$/i, ShieldIcon],
  [/^(prevented|save%|saves)$/i, statIcons.goalkeeping],
  [/^conceded$/i, statIcons.conceded],
  [/^passes$/i, ProgressIcon],
  [/^pass%$/i, statIcons.passing],
  [/^dribbles$/i, statIcons.dribbling],
  [/^recov\.?$/i, ResetIcon],
  [/^(won|won %)$/i, statIcons.aerial],
  [/^(duel%|disp\.?)$/i, statIcons.duels],
  [/^clear\.?$/i, statIcons.clearances],
  [/^blocks$/i, statIcons.blocks],
  [/^beaten$/i, WallIcon],
];
function iconFor(label: string): IconComponent {
  return ICON_BY_LABEL.find(([test]) => test.test(label))?.[1] ?? statIcons.rating;
}

interface PlayerPreviewProps {
  player: Player;
  /** Up to six figures that belong to the chart the preview opened from. */
  stats: PreviewStat[];
  /** Under the figures, for a preview that carries an action (the tap-opened one). */
  children?: ReactNode;
}

/**
 * The one hover preview every chart shows: the player's season card as it is everywhere else on
 * the site, and beside it the name, club and position and a few figures, each led by its icon.
 * The caller owns the surrounding box and where it sits.
 */
export function PlayerPreview({ player, stats, children }: PlayerPreviewProps) {
  const card = useMemo(() => cardFor(player), [player]);
  return (
    <div className="player-preview">
      <div className="player-preview-card">
        <PlayerCard card={card} />
      </div>
      <div className="player-preview-side">
        <p className="player-preview-name">{player.name}</p>
        <p className="player-preview-meta">
          <ClubBadge squad={player.squad} size={CREST.inline} />
          <span className="truncate">{formatShortClubName(player.squad)}</span>
          <span className="shrink-0">· {player.roleGroup}</span>
        </p>
        <dl className="player-preview-stats">
          {stats.slice(0, 6).map((stat) => {
            const StatIcon = stat.icon ?? iconFor(stat.label);
            return (
              <div key={stat.label} className="player-preview-stat" data-tone={stat.tone}>
                <dt>
                  <StatIcon aria-hidden="true" />
                  <span>{stat.label}</span>
                </dt>
                <dd className="fig">{stat.value}</dd>
              </div>
            );
          })}
        </dl>
        {children}
      </div>
    </div>
  );
}
