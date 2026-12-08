import { finishingDelta, npGoals, npShots, npxg } from './derived';
import { meetsThreshold } from './percentiles';
import type { FormLine, PlayerCtx } from './types';

/**
 * Homepage story generators. Each turns the dataset into a handful of claims a fan can check,
 * with the receipts attached and a minimum sample so no story rests on two games.
 */

export type StoryKind =
  | 'hotFinisher'
  | 'coldFinisher'
  | 'unluckyCreator'
  | 'bigChancesMissed'
  | 'wall'
  | 'sieve'
  | 'penaltyReliant'
  | 'formRiser'
  | 'formSlider';

export interface Story {
  kind: StoryKind;
  playerId: string;
  name: string;
  headline: string;
  /** The one number the card leads with, already formatted. */
  stat: string;
  receipts: string[];
  sampleNote: string;
  /** Sort key within its kind, biggest story first. */
  strength: number;
}

export interface StoryPlayer extends PlayerCtx {
  form?: FormLine | null;
  seasonAvgRating?: number | null;
}

const signed = (v: number, digits = 1) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;
const sampleNote = (p: PlayerCtx) => `${p.line.minutes.toLocaleString('en-US')} min, ${p.line.apps} apps`;

function top(stories: Story[], limit: number): Story[] {
  return stories.sort((a, b) => b.strength - a.strength).slice(0, limit);
}

const outfield = (p: PlayerCtx) => p.pos.primary !== 'GK';

export function finishingStories(players: PlayerCtx[], limit = 5): { hot: Story[]; cold: Story[] } {
  const hot: Story[] = [];
  const cold: Story[] = [];
  for (const p of players) {
    if (!outfield(p) || !meetsThreshold(p)) continue;
    const shots = npShots(p.line);
    const delta = finishingDelta(p.line);
    const g = npGoals(p.line);
    const x = npxg(p.line);
    if (shots === null || delta === null || g === null || x === null || shots < 20) continue;
    const receipts = [`${g} non-penalty goals`, `${x.toFixed(1)} npxG`, `${shots} non-penalty shots`];
    if (delta >= 2.5 && x >= 3) {
      hot.push({
        kind: 'hotFinisher',
        playerId: p.id,
        name: p.name,
        headline: `${p.shortName} is running hot`,
        stat: signed(delta),
        receipts,
        sampleNote: sampleNote(p),
        strength: delta,
      });
    } else if (delta <= -2.5) {
      cold.push({
        kind: 'coldFinisher',
        playerId: p.id,
        name: p.name,
        headline: `${p.shortName} is due a goal or three`,
        stat: signed(delta),
        receipts,
        sampleNote: sampleNote(p),
        strength: -delta,
      });
    }
  }
  return { hot: top(hot, limit), cold: top(cold, limit) };
}

export function unluckyCreators(players: PlayerCtx[], limit = 5): Story[] {
  const out: Story[] = [];
  for (const p of players) {
    if (!outfield(p) || !meetsThreshold(p) || p.line.xa === null || p.line.xa < 3) continue;
    const gap = p.line.xa - p.line.assists;
    if (gap < 2) continue;
    out.push({
      kind: 'unluckyCreator',
      playerId: p.id,
      name: p.name,
      headline: `${p.shortName}'s teammates owe him assists`,
      stat: `${p.line.assists} from ${p.line.xa.toFixed(1)} xA`,
      receipts: [`${p.line.assists} assists`, `${p.line.xa.toFixed(1)} expected assists`],
      sampleNote: sampleNote(p),
      strength: gap,
    });
  }
  return top(out, limit);
}

export function bigChancesMissed(players: PlayerCtx[], limit = 5): Story[] {
  const out: Story[] = [];
  for (const p of players) {
    const bcm = p.line.bigChancesMissed;
    const shots = npShots(p.line);
    if (!outfield(p) || !meetsThreshold(p) || bcm === null || bcm < 5 || shots === null || shots < 15) continue;
    const delta = finishingDelta(p.line);
    out.push({
      kind: 'bigChancesMissed',
      playerId: p.id,
      name: p.name,
      headline: `${p.shortName} has missed ${bcm} big chances`,
      stat: String(bcm),
      receipts: [
        `${bcm} big chances missed`,
        ...(delta !== null ? [`${signed(delta)} goals vs npxG`] : []),
        `${shots} non-penalty shots`,
      ],
      sampleNote: sampleNote(p),
      strength: bcm,
    });
  }
  return top(out, limit);
}

export function keeperStories(players: PlayerCtx[], limit = 5): { wall: Story[]; sieve: Story[] } {
  const wall: Story[] = [];
  const sieve: Story[] = [];
  for (const p of players) {
    const gp = p.line.goalsPrevented;
    const faced = p.line.saves !== null && p.line.goalsConceded !== null ? p.line.saves + p.line.goalsConceded : null;
    if (p.pos.primary !== 'GK' || !meetsThreshold(p) || gp === null || faced === null || faced < 30) continue;
    const receipts = [
      `${signed(gp)} goals prevented`,
      `${p.line.goalsConceded} conceded from ${faced} shots on target`,
    ];
    const story = {
      playerId: p.id,
      name: p.name,
      stat: signed(gp),
      receipts,
      sampleNote: sampleNote(p),
    };
    if (gp > 0) wall.push({ ...story, kind: 'wall', headline: `${p.shortName} is keeping out goals he shouldn't`, strength: gp });
    else if (gp < 0) sieve.push({ ...story, kind: 'sieve', headline: `${p.shortName} is letting in more than expected`, strength: -gp });
  }
  return { wall: top(wall, limit), sieve: top(sieve, limit) };
}

export function penaltyReliant(players: PlayerCtx[], limit = 5): Story[] {
  const out: Story[] = [];
  for (const p of players) {
    const pens = p.line.penGoals;
    if (!outfield(p) || !meetsThreshold(p) || pens === null || p.line.goals < 6) continue;
    const share = pens / p.line.goals;
    if (share < 0.35) continue;
    out.push({
      kind: 'penaltyReliant',
      playerId: p.id,
      name: p.name,
      headline: `${pens} of ${p.shortName}'s ${p.line.goals} goals are penalties`,
      stat: `${Math.round(share * 100)}%`,
      receipts: [`${p.line.goals} goals`, `${pens} from the spot`],
      sampleNote: sampleNote(p),
      strength: share,
    });
  }
  return top(out, limit);
}

export function formStories(players: StoryPlayer[], limit = 5): { risers: Story[]; sliders: Story[] } {
  const risers: Story[] = [];
  const sliders: Story[] = [];
  for (const p of players) {
    const f = p.form;
    if (!f || f.minutes < 300 || p.line.apps < 8) continue;
    const delta = f.ratingDelta;
    const ga = f.goals + f.assists;
    const receipts = [
      `${f.goals} goals, ${f.assists} assists in last ${f.matches}`,
      ...(f.avgRating !== null ? [`${f.avgRating.toFixed(2)} average rating`] : []),
    ];
    const base = { playerId: p.id, name: p.name, receipts, sampleNote: `${f.minutes} min in last ${f.matches}` };
    if ((delta !== null && delta >= 0.4) || ga >= 4) {
      risers.push({
        ...base,
        kind: 'formRiser',
        headline: `${p.shortName} is flying`,
        stat: delta !== null && delta >= 0.4 ? signed(delta, 2) : `${ga} G+A`,
        strength: (delta ?? 0) + ga / 10,
      });
    } else if (delta !== null && delta <= -0.4) {
      sliders.push({
        ...base,
        kind: 'formSlider',
        headline: `${p.shortName} has gone quiet`,
        stat: signed(delta, 2),
        strength: -delta,
      });
    }
  }
  return { risers: top(risers, limit), sliders: top(sliders, limit) };
}
