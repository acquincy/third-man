import { Layers, Star, Trophy } from 'lucide-react';

/**
 * The glyph for a competition in the competition dropdowns: layers for all competitions, a star
 * for the Champions League, a trophy for a league. Sized for a dropdown row (20px).
 */
export function CompIcon({ comp }: { comp: string }) {
  const Icon = comp === 'all' || comp === 'combined' ? Layers : comp === 'ucl' ? Star : Trophy;
  return <Icon aria-hidden="true" className="w-5 h-5" strokeWidth={1.75} />;
}
