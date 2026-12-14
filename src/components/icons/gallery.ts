import type { IconComponent } from './Icon';
import * as brand from './brand';
import * as charts from './charts';
import * as football from './football';
import * as ui from './ui';

/**
 * Every icon with what it stands for, in review order. Only the styleguide reads this (it pulls
 * in the whole set, so do not import it from a page). Add a line here when you add an icon.
 */
export interface GalleryEntry {
  name: string;
  Icon: IconComponent;
  meaning: string;
}

export interface GalleryGroup {
  title: string;
  icons: GalleryEntry[];
}

const e = (name: string, Icon: IconComponent, meaning: string): GalleryEntry => ({ name, Icon, meaning });

export const ICON_GALLERY: GalleryGroup[] = [
  {
    title: 'Brand',
    icons: [
      e('VersusIcon', brand.VersusIcon, 'Head to head'),
      e('BoltIcon', brand.BoltIcon, 'Speed, sweeping, a decisive edge'),
    ],
  },
  {
    title: 'Navigation and actions',
    icons: [
      e('HomeIcon', ui.HomeIcon, 'Home'),
      e('HomeSolidIcon', ui.HomeSolidIcon, 'Home, current page'),
      e('PlayerIcon', ui.PlayerIcon, 'Player profile'),
      e('PlayerSolidIcon', ui.PlayerSolidIcon, 'Profile, current page'),
      e('UsersIcon', ui.UsersIcon, 'Peers, the comparison pool'),
      e('AddPlayerIcon', ui.AddPlayerIcon, 'Add a player'),
      e('CompareIcon', ui.CompareIcon, 'Compare (scales)'),
      e('SwapIcon', ui.SwapIcon, 'Change player, swap sides'),
      e('FlipIcon', ui.FlipIcon, 'Turn the card over'),
      e('ResetIcon', ui.ResetIcon, 'Reset'),
      e('SearchIcon', ui.SearchIcon, 'Search'),
      e('FilterIcon', ui.FilterIcon, 'Filter'),
      e('ShareIcon', ui.ShareIcon, 'Share'),
      e('DownloadIcon', ui.DownloadIcon, 'Download'),
      e('CopyIcon', ui.CopyIcon, 'Copy'),
      e('LinkIcon', ui.LinkIcon, 'Link'),
      e('ExternalIcon', ui.ExternalIcon, 'Opens another site'),
      e('CloseIcon', ui.CloseIcon, 'Close'),
      e('PlusIcon', ui.PlusIcon, 'Add'),
      e('MinusIcon', ui.MinusIcon, 'Remove'),
      e('CheckIcon', ui.CheckIcon, 'Chosen, done'),
      e('MoreIcon', ui.MoreIcon, 'More'),
      e('InfoIcon', ui.InfoIcon, 'Information'),
      e('HelpIcon', ui.HelpIcon, 'Explainer popover'),
      e('LockIcon', ui.LockIcon, 'Ball security; locked'),
      e('SumIcon', ui.SumIcon, 'Totals'),
    ],
  },
  {
    title: 'Arrows',
    icons: [
      e('ChevronDownIcon', ui.ChevronDownIcon, 'Open'),
      e('ChevronUpIcon', ui.ChevronUpIcon, 'Close up'),
      e('ChevronLeftIcon', ui.ChevronLeftIcon, 'Back'),
      e('ChevronRightIcon', ui.ChevronRightIcon, 'Forward'),
      e('ArrowRightIcon', ui.ArrowRightIcon, 'Go'),
      e('ArrowLeftIcon', ui.ArrowLeftIcon, 'Back'),
      e('ArrowUpIcon', ui.ArrowUpIcon, 'Up a place'),
      e('ArrowDownIcon', ui.ArrowDownIcon, 'Down a place'),
      e('ArrowUpRightIcon', ui.ArrowUpRightIcon, 'Open'),
    ],
  },
  {
    title: 'On the pitch',
    icons: [
      e('BallIcon', football.BallIcon, 'Goal, scoring'),
      e('BootIcon', football.BootIcon, 'Assist'),
      e('TargetIcon', football.TargetIcon, 'Shot, shot quality'),
      e('CrosshairIcon', football.CrosshairIcon, 'Accuracy, getting chances'),
      e('PassIcon', football.PassIcon, 'Pass, distribution'),
      e('ProgressIcon', football.ProgressIcon, 'Progression'),
      e('DribbleIcon', football.DribbleIcon, 'Dribble, carrying'),
      e('SparkIcon', football.SparkIcon, 'Creating chances'),
      e('ShieldIcon', football.ShieldIcon, 'Defending'),
      e('ShieldSolidIcon', football.ShieldSolidIcon, 'Defending, solid'),
      e('TackleIcon', football.TackleIcon, 'Tackle, ball-winning'),
      e('DuelIcon', football.DuelIcon, 'Duels'),
      e('PressIcon', football.PressIcon, 'Pressing'),
      e('WallIcon', football.WallIcon, 'One-on-one defending'),
      e('AerialIcon', football.AerialIcon, 'Aerial, physical'),
      e('GloveIcon', football.GloveIcon, 'Goalkeeping, shot-stopping'),
      e('ClaimIcon', football.ClaimIcon, 'Claiming crosses'),
      e('ShirtIcon', football.ShirtIcon, 'Shirt, squad'),
      e('PitchIcon', football.PitchIcon, 'Pitch, shot map'),
      e('WhistleIcon', football.WhistleIcon, 'Referee, discipline'),
      e('YellowCardIcon', football.YellowCardIcon, 'Yellow card'),
      e('RedCardIcon', football.RedCardIcon, 'Red card'),
      e('BlockIcon', football.BlockIcon, 'Block'),
      e('ClearanceIcon', football.ClearanceIcon, 'Clearance'),
      e('GoalNetIcon', football.GoalNetIcon, 'Goals conceded, finishing'),
      e('PenaltyIcon', football.PenaltyIcon, 'Penalty'),
    ],
  },
  {
    title: 'Season and form',
    icons: [
      e('ClockIcon', ui.ClockIcon, 'Minutes'),
      e('CalendarIcon', ui.CalendarIcon, 'Games'),
      e('FlameIcon', football.FlameIcon, 'Hot form'),
      e('FlameSolidIcon', football.FlameSolidIcon, 'Hot form, solid'),
      e('TrendUpIcon', football.TrendUpIcon, 'Rising form'),
      e('TrendDownIcon', football.TrendDownIcon, 'Falling form'),
      e('MedalIcon', football.MedalIcon, 'Player of the match'),
      e('CardIcon', football.CardIcon, 'Season card, tier'),
      e('CardSolidIcon', football.CardSolidIcon, 'Season card, solid'),
    ],
  },
  {
    title: 'Competitions, clubs and nations',
    icons: [
      e('TrophyIcon', football.TrophyIcon, 'League'),
      e('TrophySolidIcon', football.TrophySolidIcon, 'League, solid'),
      e('StarIcon', football.StarIcon, 'Champions League; rating'),
      e('StarSolidIcon', football.StarSolidIcon, 'Champions League, solid'),
      e('LayersIcon', football.LayersIcon, 'All competitions'),
      e('CupIcon', football.CupIcon, 'Other competitions'),
      e('BracketIcon', football.BracketIcon, 'Knockout tie'),
      e('ClubIcon', football.ClubIcon, 'Club (crest)'),
      e('GlobeIcon', ui.GlobeIcon, 'Nation, every country'),
      e('FlagIcon', ui.FlagIcon, 'Nation'),
    ],
  },
  {
    title: 'Charts',
    icons: [
      e('BarChartIcon', charts.BarChartIcon, 'Bar chart'),
      e('RankChartIcon', charts.RankChartIcon, 'Leaderboard, race chart'),
      e('ScatterChartIcon', charts.ScatterChartIcon, 'Scatter'),
      e('RadarChartIcon', charts.RadarChartIcon, 'Radar'),
      e('TableIcon', charts.TableIcon, 'Full stats table'),
    ],
  },
];
