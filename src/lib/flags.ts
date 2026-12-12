import { withBase } from './base';

/**
 * Nation flags for the base row of a card. FotMob gives FIFA three-letter codes; the flag files
 * are named by ISO 3166-1 alpha-2 (plus gb-eng, gb-sct, gb-wls and gb-nir for the home nations).
 * The SVGs come from flag-icons (MIT) and are copied into public/flags by
 * scripts/flags/build.mjs, which reads this table.
 */
export const FIFA_TO_FLAG: Record<string, string> = {
  AFG: 'af', ALB: 'al', ALG: 'dz', AND: 'ad', ANG: 'ao', ARG: 'ar', ARM: 'am', AUS: 'au', AUT: 'at',
  AZE: 'az', BDI: 'bi', BEL: 'be', BEN: 'bj', BER: 'bm', BFA: 'bf', BIH: 'ba', BLR: 'by', BOL: 'bo',
  BRA: 'br', BUL: 'bg', CAN: 'ca', CGO: 'cg', CHI: 'cl', CHN: 'cn', CIV: 'ci', CMR: 'cm', COD: 'cd',
  COL: 'co', COM: 'km', CPV: 'cv', CRC: 'cr', CRO: 'hr', CTA: 'cf', CUB: 'cu', CUW: 'cw', CYP: 'cy',
  CZE: 'cz', DEN: 'dk', DOM: 'do', ECU: 'ec', EGY: 'eg', ENG: 'gb-eng', EQG: 'gq', ESP: 'es',
  EST: 'ee', ETH: 'et', FIN: 'fi', FRA: 'fr', FRO: 'fo', GAB: 'ga', GAM: 'gm', GEO: 'ge', GER: 'de',
  GHA: 'gh', GLP: 'gp', GNB: 'gw', GRE: 'gr', GUA: 'gt', GUF: 'gf', GUI: 'gn', HAI: 'ht', HON: 'hn',
  HUN: 'hu', IDN: 'id', IND: 'in', IRL: 'ie', IRN: 'ir', IRQ: 'iq', ISL: 'is', ISR: 'il', ITA: 'it',
  JAM: 'jm', JOR: 'jo', JPN: 'jp', KAZ: 'kz', KEN: 'ke', KOR: 'kr', KSA: 'sa', KVX: 'xk', LBY: 'ly',
  LIE: 'li', LTU: 'lt', LUX: 'lu', LVA: 'lv', MAD: 'mg', MAR: 'ma', MDA: 'md', MEX: 'mx', MKD: 'mk',
  MLI: 'ml', MLT: 'mt', MNE: 'me', MOZ: 'mz', MTN: 'mr', MTQ: 'mq', NCL: 'nc', NED: 'nl', NGA: 'ng',
  NIG: 'ne', NIR: 'gb-nir', NOR: 'no', NZL: 'nz', PAN: 'pa', PAR: 'py', PER: 'pe', PHI: 'ph',
  POL: 'pl', POR: 'pt', QAT: 'qa', REU: 're', ROU: 'ro', RSA: 'za', RUS: 'ru', RWA: 'rw', SCO: 'gb-sct',
  SDN: 'sd', SEN: 'sn', SLE: 'sl', SLV: 'sv', SRB: 'rs', SUI: 'ch', SUR: 'sr', SVK: 'sk', SVN: 'si',
  SWE: 'se', SYR: 'sy', TAN: 'tz', THA: 'th', TOG: 'tg', TRI: 'tt', TUN: 'tn', TUR: 'tr', UAE: 'ae',
  UGA: 'ug', UKR: 'ua', URU: 'uy', USA: 'us', UZB: 'uz', VEN: 've', WAL: 'gb-wls', ZAM: 'zm', ZIM: 'zw',
};

/** The flag file for a FotMob nation code, or null when the code is unknown (show the code instead). */
export function flagUrlFor(nationCode: string | null | undefined): string | null {
  const iso = nationCode ? FIFA_TO_FLAG[nationCode.toUpperCase()] : undefined;
  return iso ? withBase(`/flags/${iso}.svg`) : null;
}
