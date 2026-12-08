/**
 * Kit colours per club, used for the two-tone ClubBadge and for accents on
 * profile and VS headers. These are plain colour pairs, not club crests.
 * Keys are normalised (lowercase, no diacritics) squad names (see clubs.ts). Clubs without an
 * entry use the single colour FotMob publishes, registered by the repository at load.
 */
export interface ClubColors {
  primary: string;
  secondary: string;
}

const RAW: Record<string, [string, string]> = {
  // Premier League
  arsenal: ['#EF0107', '#FFFFFF'],
  'aston villa': ['#670E36', '#95BFE5'],
  bournemouth: ['#DA291C', '#111111'],
  brentford: ['#E30613', '#FFFFFF'],
  brighton: ['#0057B8', '#FFFFFF'],
  chelsea: ['#034694', '#FFFFFF'],
  'coventry city': ['#59CBE8', '#FFFFFF'],
  'crystal palace': ['#1B458F', '#C4122E'],
  everton: ['#003399', '#FFFFFF'],
  fulham: ['#FFFFFF', '#111111'],
  'hull city': ['#F5A12D', '#111111'],
  'ipswich town': ['#0044A9', '#FFFFFF'],
  'leeds united': ['#FFFFFF', '#FFCD00'],
  liverpool: ['#C8102E', '#00B2A9'],
  'manchester city': ['#6CABDD', '#1C2C5B'],
  'manchester utd': ['#DA291C', '#FBE122'],
  'manchester united': ['#DA291C', '#FBE122'],
  newcastle: ['#111111', '#FFFFFF'],
  nottingham: ['#DD0000', '#FFFFFF'],
  sunderland: ['#EB172B', '#FFFFFF'],
  tottenham: ['#FFFFFF', '#132257'],

  // La Liga
  alaves: ['#0761AF', '#FFFFFF'],
  'athletic club': ['#EE2523', '#FFFFFF'],
  'atletico madrid': ['#CB3524', '#272E61'],
  barcelona: ['#A50044', '#004D98'],
  'celta vigo': ['#8AC3EE', '#FFFFFF'],
  'dep. a coruna': ['#0A5CB8', '#FFFFFF'],
  elche: ['#FFFFFF', '#05642C'],
  espanyol: ['#007FC8', '#FFFFFF'],
  getafe: ['#005999', '#FFFFFF'],
  levante: ['#B4053F', '#005CA5'],
  malaga: ['#77B7E5', '#FFFFFF'],
  osasuna: ['#D91A21', '#0A346F'],
  'racing sant': ['#FFFFFF', '#157A3C'],
  'racing santander': ['#FFFFFF', '#157A3C'],
  'rayo vallecano': ['#FFFFFF', '#E53027'],
  'real betis': ['#0BB363', '#FFFFFF'],
  'real madrid': ['#FFFFFF', '#FEBE10'],
  'real sociedad': ['#0067B1', '#FFFFFF'],
  sevilla: ['#FFFFFF', '#D4021D'],
  valencia: ['#FFFFFF', '#EE7F00'],
  villarreal: ['#FFE667', '#005187'],

  // Serie A
  atalanta: ['#1E71B8', '#111111'],
  bologna: ['#A21C26', '#1A2F48'],
  cagliari: ['#B01028', '#002350'],
  como: ['#1B3F8B', '#FFFFFF'],
  fiorentina: ['#482E92', '#FFFFFF'],
  frosinone: ['#FFD800', '#0A4EA2'],
  genoa: ['#AD1919', '#002147'],
  inter: ['#0068A8', '#111111'],
  juventus: ['#FFFFFF', '#111111'],
  lazio: ['#87D8F7', '#FFFFFF'],
  lecce: ['#FFD700', '#DA291C'],
  milan: ['#FB090B', '#111111'],
  monza: ['#E4032E', '#FFFFFF'],
  napoli: ['#12A0D7', '#FFFFFF'],
  parma: ['#FFD200', '#1B4094'],
  roma: ['#8E1F2F', '#F0BC42'],
  sassuolo: ['#00A752', '#111111'],
  torino: ['#8A1E03', '#FFFFFF'],
  udinese: ['#FFFFFF', '#111111'],
  venezia: ['#FF7F00', '#0B6B3A'],

  // Ligue 1
  angers: ['#111111', '#FFFFFF'],
  auxerre: ['#FFFFFF', '#0B4EA2'],
  brest: ['#E30613', '#FFFFFF'],
  'le havre': ['#7EC0E6', '#0C2340'],
  'le mans': ['#E2001A', '#FFD100'],
  lens: ['#E2001A', '#FFD700'],
  lille: ['#E01E13', '#24216A'],
  lorient: ['#F58113', '#111111'],
  lyon: ['#FFFFFF', '#DA0812'],
  marseille: ['#2FAEE0', '#FFFFFF'],
  monaco: ['#E51B22', '#FFFFFF'],
  nice: ['#CC0000', '#111111'],
  'paris fc': ['#0C2340', '#8ECAE6'],
  'paris sg': ['#004170', '#DA291C'],
  rennes: ['#E13327', '#111111'],
  strasbourg: ['#009FE3', '#FFFFFF'],
  'racing strasbourg': ['#009FE3', '#FFFFFF'],
  toulouse: ['#5F2C82', '#FFFFFF'],
  troyes: ['#0055A4', '#FFFFFF'],

  // Bundesliga
  augsburg: ['#BA3733', '#46714D'],
  'bayern munich': ['#DC052D', '#FFFFFF'],
  dortmund: ['#FDE100', '#111111'],
  elversberg: ['#111111', '#FFFFFF'],
  frankfurt: ['#111111', '#E1000F'],
  freiburg: ['#E2001A', '#111111'],
  gladbach: ['#FFFFFF', '#0E8A3F'],
  'hamburger sv': ['#0A3F86', '#FFFFFF'],
  hoffenheim: ['#1961B5', '#FFFFFF'],
  koln: ['#ED1C24', '#FFFFFF'],
  leverkusen: ['#E32221', '#111111'],
  'mainz 05': ['#C3141E', '#FFFFFF'],
  'paderborn 07': ['#005CA9', '#111111'],
  'rb leipzig': ['#FFFFFF', '#DD0741'],
  'schalke 04': ['#004D9D', '#FFFFFF'],
  stuttgart: ['#FFFFFF', '#E32219'],
  'union berlin': ['#EB1923', '#FFD700'],
  'werder bremen': ['#1D9053', '#FFFFFF'],
};

function normalise(squad: string): string {
  return squad
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function hashHue(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) % 360;
  }
  return h;
}

let registered: Record<string, string> = {};

/** FotMob's team colours, keyed by squad name, for clubs with no kit pair above. */
export function registerTeamColors(colors: Record<string, string>): void {
  registered = {};
  for (const [squad, color] of Object.entries(colors)) {
    if (/^#[0-9a-f]{6}$/i.test(color)) registered[normalise(squad)] = color;
  }
}

/** Colour pair for a squad; unknown clubs get a stable hue derived from the name. */
export function getClubColors(squad: string): ClubColors {
  const key = normalise(squad || '');
  const hit = RAW[key];
  if (hit) return { primary: hit[0], secondary: hit[1] };
  const fotmob = registered[key];
  if (fotmob) return { primary: fotmob, secondary: luminance(fotmob) > 0.6 ? '#111111' : '#FFFFFF' };
  const hue = hashHue(key);
  return {
    primary: `hsl(${hue} 55% 42%)`,
    secondary: `hsl(${(hue + 40) % 360} 30% 82%)`,
  };
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.4;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * The club colour that reads best as a thin accent on the dark canvas:
 * the primary unless it is near-black, in which case the secondary.
 */
export function getClubAccent(squad: string): string {
  const { primary, secondary } = getClubColors(squad);
  return luminance(primary) < 0.12 ? secondary : primary;
}
