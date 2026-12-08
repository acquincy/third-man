import type { PosGroup, PositionProfile } from './types';

/**
 * FotMob position keys (positionDescription.positions[].strPos.key) to Third Man groups.
 * Unknown keys are an error in strict mode so the map is completed rather than guessed.
 */
export const FOTMOB_KEY_TO_GROUP: Record<string, PosGroup> = {
  keeper_long: 'GK',
  keeper: 'GK',
  goalkeeper: 'GK',

  centerback: 'CB',
  leftcenterback: 'CB',
  rightcenterback: 'CB',

  rightback: 'FB',
  leftback: 'FB',
  right_wing_back: 'FB',
  left_wing_back: 'FB',
  rightwingback: 'FB',
  leftwingback: 'FB',

  centerdefensivemidfielder: 'CM',
  defensivemidfielder: 'CM',
  centermidfielder: 'CM',
  centralmidfielder: 'CM',
  leftcentralmidfielder: 'CM',
  rightcentralmidfielder: 'CM',

  centerattackingmidfielder: 'AM',
  attackingmidfielder: 'AM',

  rightwinger: 'W',
  leftwinger: 'W',
  rightmidfielder: 'W',
  leftmidfielder: 'W',

  striker: 'ST',
  centerforward: 'ST',
  secondstriker: 'ST',
};

/** The part of FotMob's positionDescription the resolver reads. */
export interface RawPositionDescription {
  positions?: Array<{
    strPos?: { label?: string; key?: string };
    occurences?: number;
    isMainPosition?: boolean;
  }>;
  primaryPosition?: { label?: string; key?: string } | null;
}

export interface PositionOverride {
  group: PosGroup;
  note?: string;
}

export class UnknownPositionKeyError extends Error {
  constructor(public readonly key: string) {
    super(`Unknown FotMob position key "${key}". Add it to FOTMOB_KEY_TO_GROUP.`);
  }
}

const SECONDARY_SHARE = 0.25;

function groupFor(key: string | undefined, strict: boolean): PosGroup | null {
  if (!key) return null;
  const group = FOTMOB_KEY_TO_GROUP[key];
  if (!group && strict) throw new UnknownPositionKeyError(key);
  return group ?? null;
}

/**
 * Works out a player's position group from how often FotMob has listed them in each position.
 * Occurrences are summed per group (RB 10 + RWB 8 → FB 18); the largest group is primary,
 * with ties going to the group holding FotMob's main position.
 */
export function resolvePositionProfile(
  raw: RawPositionDescription | null | undefined,
  options: { override?: PositionOverride | null; fallback?: PosGroup | null; strict?: boolean } = {}
): PositionProfile | null {
  const { override = null, fallback = null, strict = false } = options;
  const totals = new Map<PosGroup, number>();
  let mainGroup: PosGroup | null = null;
  let mainLabel = '';

  for (const pos of raw?.positions ?? []) {
    const group = groupFor(pos.strPos?.key, strict);
    if (!group) continue;
    totals.set(group, (totals.get(group) ?? 0) + Math.max(0, pos.occurences ?? 0));
    if (pos.isMainPosition) {
      mainGroup = group;
      mainLabel = pos.strPos?.label ?? '';
    }
  }

  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  const shares: Partial<Record<PosGroup, number>> = {};
  for (const [group, n] of totals) shares[group] = sum > 0 ? n / sum : 0;

  const ranked = [...totals.entries()]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] === mainGroup ? -1 : b[0] === mainGroup ? 1 : 0));

  let primary: PosGroup | null = ranked[0]?.[0] ?? null;
  let label = mainLabel || raw?.primaryPosition?.label || '';
  let source: PositionProfile['source'] = 'fotmob';

  if (!primary) {
    primary = groupFor(raw?.primaryPosition?.key, strict);
    if (!primary && fallback) {
      primary = fallback;
      source = 'fallback';
    }
  }

  if (override) {
    return {
      primary: override.group,
      secondary: primary && primary !== override.group ? primary : null,
      shares,
      label: label || override.group,
      source: 'override',
      note: override.note,
    };
  }
  if (!primary) return null;

  const second = ranked.find(([group]) => group !== primary);
  const secondary = second && sum > 0 && second[1] / sum >= SECONDARY_SHARE ? second[0] : null;
  if (!label) label = primary;

  return { primary, secondary, shares, label, source };
}

/** Plain-English names for the groups. */
export const GROUP_NAME: Record<PosGroup, { one: string; many: string }> = {
  GK: { one: 'goalkeeper', many: 'goalkeepers' },
  CB: { one: 'centre-back', many: 'centre-backs' },
  FB: { one: 'full-back', many: 'full-backs' },
  CM: { one: 'midfielder', many: 'midfielders' },
  AM: { one: 'attacking midfielder', many: 'attacking midfielders' },
  W: { one: 'winger', many: 'wingers' },
  ST: { one: 'striker', many: 'strikers' },
};
