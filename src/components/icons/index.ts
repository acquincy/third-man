/**
 * Third Man's own icons. One language for the whole site, cut to match the scoreboard type and
 * the VS emblem: straight edges, 45° chamfers instead of rounded corners, sharp joins.
 *
 *   import { BallIcon, ShareIcon, skillIcons } from './icons';
 *   <BallIcon />                                   20px, hidden from screen readers
 *   <ShareIcon size={16} className="text-ink-3" />
 *   <HelpIcon title="How the overall works" />     announced by that name
 *   <BallIcon className="w-5 h-5" />               a sizing class overrides `size`
 *
 * THE SPEC
 * - 24 × 24 viewBox, drawn inside 3–21 (2.5–21.5 at most), on whole or half units.
 * - currentColor only. Colour comes from the text colour around the icon.
 * - One stroke: 1.75, butt caps, mitre joins. No round caps, no round joins, no rounded corners;
 *   cut a corner with a 1.5–3 unit chamfer. A circle is allowed only for a round thing (ball,
 *   lens, clock, target).
 * - A sharp point grows a mitre spike past its vertex (up to 2.5 units under 45°), so keep
 *   points inside the box by that much and never sharper than 30°.
 * - Solid variants (…SolidIcon) fill the same outline for the current page in the dock, a chosen
 *   state, or sizes under 16px. Small details (a dot, a centre panel) may be filled in an
 *   outline icon. Brand glyphs (VersusIcon, BoltIcon) are solid shapes from the VS emblem.
 * - Props, the same on every icon: size (px, default 20), className, title (labels the icon;
 *   without it the icon is aria-hidden), strokeWidth, plus any svg attribute.
 *
 * TO ADD AN ICON
 * 1. Draw it to the spec in ui.tsx (interface), football.tsx (the game), charts.tsx or
 *    brand.tsx, as its own exported function ending in "Icon", wrapping <Icon {...props}>.
 * 2. It is exported from here by the `export *` lines; add it to a map below if it stands for
 *    a skill, a stat family or a competition.
 * 3. Add a line to gallery.ts and look at it on /styleguide at 16, 20 and 28px beside its
 *    neighbours: same weight, same size, still readable at 16.
 *
 * Each icon is a separate named export with no side effects, so a page only ships the ones it
 * imports. gallery.ts lists them all for the styleguide and is not exported from here.
 */

export { Icon, ICON_STROKE, type IconComponent, type IconProps } from './Icon';
export * from './ui';
export * from './football';
export * from './charts';
export * from './brand';
export { competitionIcons, rowIcons, skillIcons, statIcons, type StatFamily } from './maps';

/** Other names for the same drawings, for call sites that read better with them. */
export { CompareIcon as ScalesIcon } from './ui';
export { CardIcon as ShieldCardIcon } from './football';

/** The full-size brand pieces, unchanged, so one import path serves every icon. */
export { VsEmblemIcon } from '../VsEmblemIcon';
export { CompIcon } from '../CompIcon';
