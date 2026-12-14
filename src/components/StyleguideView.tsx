import { useMemo, useState } from 'react';
import { RARITY_CUTS, RARITY_LABEL, type Rarity } from '../lib/stats';
import { cardFor, roleScoreOf, viewIn, type SeasonCard } from '../services/playerRepository';
import type { Player } from '../types/player';
import { GloveIcon, LayersIcon, StarIcon, TargetIcon, TrophyIcon } from './icons';
import { ICON_GALLERY } from './icons/gallery';
import { InfoPopover } from './InfoPopover';
import { PlayerCard } from './PlayerCard';
import { Segmented } from './Segmented';
import { SelectMenu } from './SelectMenu';

/**
 * The design system on one page, with real players: tokens, type, the season card in every
 * rarity and size, and the shared controls. Reached at /styleguide; nothing links to it.
 */

const SURFACES = ['canvas', 'sunken', 'surface', 'raised', 'hover', 'overlay', 'stock', 'stock-2'] as const;
const INKS = ['ink', 'ink-2', 'ink-3', 'ink-4', 'signal', 'low', 'rival'] as const;
const RARITIES: Rarity[] = ['base', 'rare', 'elite', 'icon'];

function Swatch({ token, text = false }: { token: string; text?: boolean }) {
  return (
    <div className="min-w-0">
      <div
        className="h-14 rounded-lg border border-line flex items-end p-2"
        style={{ backgroundColor: text ? undefined : `var(--color-${token})` }}
      >
        {text && (
          <span className="fig-hero" style={{ color: `var(--color-${token})` }}>
            Aa 19
          </span>
        )}
      </div>
      <div className="mt-1.5 text-meta text-ink-3 truncate">{token}</div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="bg-surface border border-line rounded-2xl p-5 sm:p-6 min-w-0">
      <h2 className="section-title section-title-sm">{title}</h2>
      {note && <p className="text-meta text-ink-3 mt-1 max-w-[70ch]">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

interface StyleguideViewProps {
  players: Player[];
}

export default function StyleguideView({ players }: StyleguideViewProps) {
  const [choice, setChoice] = useState<'one' | 'two' | 'three'>('one');
  const [comp, setComp] = useState<'all' | 'league' | 'ucl'>('all');
  const [chart, setChart] = useState<'shots' | 'keepers'>('shots');
  const [plain, setPlain] = useState<'a' | 'b'>('a');

  // One real card per rarity (the best scorer in each band), plus the edge cases.
  const samples = useMemo(() => {
    const ranked = players
      .filter((p) => p.qualified && roleScoreOf(p) !== null)
      .sort((a, b) => (roleScoreOf(b) ?? 0) - (roleScoreOf(a) ?? 0));
    const cards = ranked.map((p) => cardFor(p));
    const byRarity = Object.fromEntries(
      RARITIES.map((r) => [r, cards.find((c) => c.rarity === r && c.player.headshotUrl) ?? null])
    ) as Record<Rarity, SeasonCard | null>;
    const counts = Object.fromEntries(
      RARITIES.map((r) => [r, cards.filter((c) => c.rarity === r).length])
    ) as Record<Rarity, number>;
    const keeper = cards.find((c) => c.player.roleGroup === 'GK') ?? null;
    const early = players.find((p) => !p.qualified && p.minutes > 200 && p.headshotUrl) ?? null;
    const noPhoto = ranked.find((p) => !p.headshotUrl) ?? null;
    const longName = [...ranked].sort((a, b) => b.lastName.length - a.lastName.length)[0] ?? null;
    // All competitions: nothing ranked, so raw season figures fill the six slots.
    const allComps = ranked.map((p) => viewIn(p, 'all')).find((v): v is Player => v !== null) ?? null;
    return {
      byRarity,
      counts,
      total: cards.length,
      keeper,
      early: early ? cardFor(early) : null,
      noPhoto: noPhoto ? cardFor(noPhoto) : null,
      longName: longName ? cardFor(longName) : null,
      allComps: allComps ? cardFor(allComps) : null,
      tiles: cards.slice(0, 6),
    };
  }, [players]);

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      <header>
        <h1 className="font-editorial text-name sm:text-hero text-ink">Styleguide</h1>
        <p className="text-lead text-ink-3 mt-2 max-w-[70ch]">
          Season cards: every player is a card, and its finish, skills and archetype are read straight
          off their percentiles.
        </p>
      </header>

      <Section title="Surfaces and ink" note="A night-match ramp. Card stock is warmer than the page so a card reads as an object lying on it.">
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-3">
          {SURFACES.map((t) => (
            <Swatch key={t} token={t} />
          ))}
        </div>
        <div className="mt-4 grid grid-cols-4 sm:grid-cols-7 gap-3">
          {INKS.map((t) => (
            <Swatch key={t} token={t} text />
          ))}
        </div>
      </Section>

      <Section
        title="Type"
        note="Big Shoulders Display for names, scores and the page title; Inter for everything else, figures included."
      >
        <div className="space-y-4">
          <div className="font-score text-score text-ink">6–2</div>
          <div className="font-editorial text-hero text-ink">Lamine Yamal</div>
          <div className="font-editorial text-name text-ink">Creative dribbler</div>
          <div className="section-title">Section title</div>
          <div className="section-kicker">Section kicker</div>
          <div className="text-lead text-ink-2">Lead copy, 15px. Ahead of 94% of big-5 wingers for expected assists.</div>
          <div className="text-body text-ink-2 tabular-nums">Body, 13px. 0.42 per 90 · 1,204 minutes · 14 games</div>
          <div className="text-meta text-ink-3">Meta, 12px. Champions League 2026/27</div>
          {/* The type roles of foundation.css: one hero, figures, a quiet figure, a unit, a sign */}
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 pt-2 border-t border-line-soft">
            <span className="fig-hero">1,204</span>
            <span className="fig-hero fig-hero-sm">27</span>
            <span className="fig text-body">0.42</span>
            <span className="fig-quiet text-body">0.31</span>
            <span className="fig text-body">
              <span className="fig-sign fig-sign-up">+</span>3.4
            </span>
            <span className="fig text-body">
              <span className="fig-sign fig-sign-down">−</span>1.2
            </span>
            <span className="fig-unit">per 90</span>
            <span className="chart-text">Chart lettering 0 5 10</span>
          </div>
        </div>
      </Section>

      <Section
        title="Rarity"
        note={`From the role score, for players over the minutes bar: Rare from ${RARITY_CUTS.rare}, Elite from ${RARITY_CUTS.elite}, Icon from ${RARITY_CUTS.icon}. Base is bronze, Rare silver, Elite gold, Icon pearl. The role score is not printed on the card; the six face stats are percentiles among every outfield player (keepers: every keeper). Every tier has depth, a slow sheen and, on full cards, a pointer tilt; all of it holds still under reduced motion.`}
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {RARITIES.map((r) => {
            const card = samples.byRarity[r];
            return (
              <div key={r} className="min-w-0">
                {card ? <PlayerCard card={card} flippable /> : <div className="aspect-[5/7] rounded-2xl bg-raised" />}
                <div className="mt-3 text-body text-ink">
                  {RARITY_LABEL[r]}{' '}
                  <span className="fig-quiet">
                    · {samples.counts[r]} cards
                    {samples.total > 0 && ` (${((samples.counts[r] / samples.total) * 100).toFixed(1)}%)`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Card back" note="Tap a card to turn it over: each face stat with the metrics behind it (percentiles), last five matches, minutes. All competitions shows season figures instead.">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-[980px]">
          {samples.byRarity.icon && <PlayerCard card={samples.byRarity.icon} flippable flipped />}
          {samples.keeper && <PlayerCard card={samples.keeper} flippable flipped />}
          {samples.byRarity.base && <PlayerCard card={samples.byRarity.base} flippable flipped />}
        </div>
      </Section>

      <Section title="Edge cases" note="A goalkeeper, a player under the minutes bar (always Base, no archetype, EARLY overall), a player with no photo, the longest surname in the data, and an all-competitions card (no overall; raw season figures in the six slots).">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-6">
          {[samples.keeper, samples.early, samples.noPhoto, samples.longName, samples.allComps].map((card, i) =>
            card ? <PlayerCard key={i} card={card} flippable /> : null
          )}
        </div>
      </Section>

      <Section title="Tiles" note="The small card for rails and lists: overall, position, player, name, flag and crest.">
        <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
          {samples.tiles.map((card) => (
            <PlayerCard key={card.player.id} card={card} density="tile" className="w-[150px] shrink-0" />
          ))}
        </div>
      </Section>

      <Section
        title="Icons"
        note="The site's own set, from src/components/icons: 24 × 24, one 1.75 stroke with butt caps and mitre joins, chamfers instead of rounded corners, currentColor. Each is shown at 16, 20 and 28px on the page background. The spec and how to add one are at the top of icons/index.ts."
      >
        <div className="space-y-6">
          {ICON_GALLERY.map((group) => (
            <div key={group.title}>
              <h3 className="section-kicker">{group.title}</h3>
              <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {group.icons.map(({ name, Icon, meaning }) => (
                  <li key={name} className="min-w-0 rounded-lg border border-line bg-canvas p-3">
                    <div className="flex items-end gap-3 h-7 text-ink">
                      <Icon size={16} />
                      <Icon size={20} />
                      <Icon size={28} />
                    </div>
                    <div className="mt-2.5 text-meta text-ink truncate">{name}</div>
                    <div className="text-meta text-ink-3 truncate" title={meaning}>
                      {meaning}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Controls">
        <div className="flex flex-wrap items-center gap-4">
          <Segmented
            ariaLabel="Example toggle"
            value={choice}
            onChange={setChoice}
            options={[
              { value: 'one', label: 'League' },
              { value: 'two', label: 'Champions League' },
              { value: 'three', label: 'All comps', disabled: true, title: 'Disabled example' },
            ]}
          />
          <InfoPopover title="How to read the bars" triggerLabel="Rank" align="left">
            <p>
              Bars grow from the dashed halfway line, which marks the median player: right is above,
              left is below.
            </p>
            <p>Rankings always use per-90 rates, so playing time does not skew them.</p>
          </InfoPopover>
          <button
            type="button"
            className="inline-flex items-center justify-center h-11 px-4 text-body font-medium text-signal-ink bg-ink hover:bg-white rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
          >
            Primary
          </button>
          <button
            type="button"
            className="inline-flex items-center justify-center h-11 px-4 text-body font-medium text-ink bg-surface hover:bg-raised border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
          >
            Secondary
          </button>
        </div>
      </Section>

      <Section
        title="Dropdowns"
        note="One design for every dropdown: a pill with the chosen option's icon, its label and a chevron, opening a panel of full-width rows with an icon and a check on the chosen row. See docs/dropdown-plan.md."
      >
        <div className="flex flex-wrap items-start gap-4">
          <SelectMenu
            ariaLabel="Example competition"
            value={comp}
            onChange={setComp}
            className="w-auto"
            options={[
              {
                value: 'all',
                label: 'All competitions',
                description: 'League and Champions League combined',
                icon: <LayersIcon />,
              },
              { value: 'league', label: 'League', icon: <TrophyIcon /> },
              {
                value: 'ucl',
                label: 'Champions League',
                description: 'Disabled example',
                disabled: true,
                icon: <StarIcon />,
              },
            ]}
          />
          <SelectMenu
            ariaLabel="Example without icons"
            value={plain}
            onChange={setPlain}
            className="w-auto"
            options={[
              { value: 'a', label: 'No icons' },
              { value: 'b', label: 'Still the same pill' },
            ]}
          />
          <SelectMenu
            ariaLabel="Example chart title"
            value={chart}
            onChange={setChart}
            variant="title"
            options={[
              { value: 'shots', label: 'Shot quality vs volume', icon: <TargetIcon /> },
              { value: 'keepers', label: 'Goalkeepers', icon: <GloveIcon /> },
            ]}
          />
        </div>
      </Section>
    </div>
  );
}
