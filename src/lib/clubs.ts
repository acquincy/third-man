/**
 * Club names. FotMob's full names are mapped to the names the crests (src/data/clubLogos.json)
 * and kit colours (clubColors.ts) are keyed by, and shortened for tight spaces.
 */

const FOTMOB_TO_SQUAD: Record<string, string> = {
  '1. FC Köln': 'Köln',
  'Bayer Leverkusen': 'Leverkusen',
  'Bayern München': 'Bayern Munich',
  'Borussia Dortmund': 'Dortmund',
  'Borussia Mönchengladbach': 'Gladbach',
  'Brighton and Hove Albion': 'Brighton',
  'Celta de Vigo': 'Celta Vigo',
  'Deportivo A Coruña': 'Dep. A Coruña',
  'Deportivo Alavés': 'Alavés',
  'Eintracht Frankfurt': 'Frankfurt',
  Internazionale: 'Inter',
  'Manchester United': 'Manchester Utd',
  'Newcastle United': 'Newcastle',
  'Nottingham Forest': 'Nottingham',
  Paderborn: 'Paderborn 07',
  'Paris Saint-Germain': 'Paris SG',
  'Racing de Santander': 'Racing Sant',
  'Tottenham Hotspur': 'Tottenham',
  'Valencia CF': 'Valencia',
  'VfB Stuttgart': 'Stuttgart',
};

/** The squad name the app uses for a FotMob team name. */
export function squadNameFor(fotmobTeamName: string | null | undefined): string {
  if (!fotmobTeamName) return 'Unknown';
  return FOTMOB_TO_SQUAD[fotmobTeamName] ?? fotmobTeamName;
}

const SHORT_CLUB_MAP: Record<string, string> = {
  'Athletic Club': 'Athletic',
  'Atlético Madrid': 'Atlético',
  'Bayern Munich': 'Bayern',
  'Celta Vigo': 'Celta',
  'Coventry City': 'Coventry',
  'Crystal Palace': 'Palace',
  'Dep. A Coruña': 'Deportivo',
  'Hamburger SV': 'Hamburg',
  'Hull City': 'Hull',
  'Ipswich Town': 'Ipswich',
  'Leeds United': 'Leeds',
  'Mainz 05': 'Mainz',
  'Manchester City': 'Man City',
  'Manchester Utd': 'Man Utd',
  'Paderborn 07': 'Paderborn',
  'Paris SG': 'PSG',
  'Racing Sant': 'Racing',
  'Rayo Vallecano': 'Rayo',
  'Real Betis': 'Betis',
  'Real Madrid': 'R. Madrid',
  'Real Sociedad': 'Sociedad',
  'Schalke 04': 'Schalke',
  'Union Berlin': 'U. Berlin',
  'Werder Bremen': 'Werder',
};

export function formatShortClubName(squad: string): string {
  if (!squad) return 'Unknown';
  return SHORT_CLUB_MAP[squad] ?? squad;
}

const SURNAME_PARTICLES = new Set([
  'de', 'del', 'da', 'do', 'dos', 'das', 'di', 'van', 'von', 'el', 'al', 'le', 'la', 'st', 'san', 'ter',
]);

/** "Virgil van Dijk" → first "Virgil", last "van Dijk". Single names are all surname. */
export function splitPlayerName(fullName: string): { firstName: string; lastName: string } {
  const trimmed = fullName.trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length <= 1) return { firstName: '', lastName: trimmed };
  if (parts.length >= 3 && SURNAME_PARTICLES.has(parts[parts.length - 2].toLowerCase())) {
    return { firstName: parts.slice(0, -2).join(' '), lastName: parts.slice(-2).join(' ') };
  }
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}
