import type { IconComponent } from './icons/Icon';
import { competitionIcons } from './icons/maps';

/**
 * The glyph for a competition in the competition dropdowns, from the icon library's competition
 * map: layers for all competitions, a star for the Champions League, a trophy for a league (and
 * for anything the map does not name). Sized for a dropdown row (20px).
 */
export function CompIcon({ comp }: { comp: string }) {
  const Icon: IconComponent =
    (competitionIcons as Record<string, IconComponent | undefined>)[comp] ?? competitionIcons.league;
  return <Icon className="w-5 h-5" />;
}
