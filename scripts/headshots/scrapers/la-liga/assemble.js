// Merge league-resolved URLs with hand-verified club/fallback URLs into the final manifest.
const fs = require('fs');
const players = require('../players-la-liga.json');
const league = require('./resolved-league.json');
const celta = require('./celta-urls.json');
const club = {
  'jeanuel-belocian--racing-sant': { url: 'https://www.realracingclub.es/public/Image/2026/9/belocian_jpg_Vertical.webp', matchedName: 'Belocian (realracingclub.es /jugadores)' },
  'sebastian-caceres--celta-vigo': { url: celta['sebastian-caceres'], matchedName: 'S. Cáceres (rccelta.es primer equipo)' },
  'couhaib-driouech--celta-vigo': { url: celta['couhaib-driouech'], matchedName: 'C. Driouech (rccelta.es primer equipo)' },
  'abdoulaye-faye--celta-vigo': { url: celta['abdoulaye-faye'], matchedName: 'Abdoulaye Faye (rccelta.es primer equipo)' },
  'aleix-febas--celta-vigo': { url: celta['aleix-febas'], matchedName: 'Aleix Febas (rccelta.es primer equipo)' },
  'javi-galan--celta-vigo': { url: celta['javi-galan'], matchedName: 'Javi Galán (rccelta.es primer equipo)' },
  'dani-carvajal--getafe': { url: 'https://statics-maker.llt-services.com/get/images/2026/10/13/xlarge/c8f4f63f-2a83-4ad9-bde0-1d9618f1503c-26.png', matchedName: 'Daniel Carvajal Ramos (getafecf.com/plantilla)' },
  'marc-casado--dep-a-coruna': { url: 'https://cdn.bff.rcdeportivo.app/players/879165-large?v=21', matchedName: 'Marc Casadó (rcdeportivo.es)', accept: 'image/webp' },
  'jose-maria-gimenez--dep-a-coruna': { url: 'https://cdn.bff.rcdeportivo.app/players/150773-large?v=21', matchedName: 'J. Giménez (rcdeportivo.es)', accept: 'image/webp' },
  'adama-traore--dep-a-coruna': { url: 'https://cdn.bff.rcdeportivo.app/players/147301-large?v=21', matchedName: 'Adama Traoré (rcdeportivo.es)', accept: 'image/webp' },
  'jonathan-david--atletico-madrid': { url: 'https://img-estaticos.atleticodemadrid.com/system/foto_listados/20961/thumb_600x800/15.jpg?1788345688', matchedName: 'Jonathan David (atleticodemadrid.com/jugadores-primer-equipo)' },
  'cristian-romero--atletico-madrid': { url: 'https://img-estaticos.atleticodemadrid.com/system/foto_listados/20938/thumb_600x800/21.jpg?1787225280', matchedName: 'Cristian Gabriel Romero (atleticodemadrid.com/jugadores-primer-equipo)' },
  'harvey-elliott--valencia': { url: 'https://www.valenciacf.com/public/Image/2026/9/harvey_web_Retrato.png', matchedName: 'Harvey Elliott (valenciacf.com/plantilla-primer-equipo)' },
  'gabriel-jesus--barcelona': { url: 'https://www.fcbarcelona.com/photo-resources/2026/09/03/20781c6e-5186-47ce-aa0c-f2d90c4d5085/09-Gabriel_Jesus-red.jpg?width=940&height=940', matchedName: 'Gabriel Fernando de Jesus (fcbarcelona.com jugadores)' },
  'dominik-livakovic--barcelona': { url: 'https://www.fcbarcelona.com/photo-resources/2026/08/26/364ac22a-cb07-44fb-8a38-4eb9385e0eb7/Livakovic-blau.png?width=940&height=940', matchedName: 'Dominik Livaković (fcbarcelona.com jugadores)' },
  'thomas-lemar--elche': { url: 'https://statics-maker.llt-services.com/elc/images/2026/10/13/xlarge/8b4e5577-412b-4413-a4bf-ce86655bfea3-525.png', matchedName: 'Thomas Benoît Lemar (elchecf.es/plantilla)' },
  'roy-revivo--elche': { url: 'https://statics-maker.llt-services.com/elc/images/2026/10/13/xlarge/cd91255f-4a18-40b5-ad45-bc62bc501c33-838.png', matchedName: 'Roy Revivo (elchecf.es/plantilla)' },
  'ruben--elche': { url: 'https://statics-maker.llt-services.com/elc/images/2026/10/13/xlarge/03dff66b-964d-4876-b527-158b59a4261c-15.png', matchedName: 'Rubén Sánchez Sáez, b. 2001-02-04 (elchecf.es/plantilla)' },
  'jan-peries--espanyol': { url: 'https://www.rcdespanyol.com/uploads/_images/employee/3295/resized/157379_backendGallery.png', matchedName: 'Jan Peries (rcdespanyol.com RCD Espanyol B)' },
  'alejandro-santiago-vargas--espanyol': { url: 'https://www.rcdespanyol.com/uploads/_images/employee/3762/resized/157371_backendGallery.png', matchedName: 'A. Santiago (rcdespanyol.com RCD Espanyol B)' },
  'bryan-zaragoza--espanyol': { url: 'https://www.rcdespanyol.com/uploads/_images/employee/4122/resized/155436_backendGallery.png', matchedName: 'Bryan (rcdespanyol.com primer equipo)' },
  'nicolas-valentini--alaves': { url: 'https://cms.deportivoalaves.com/uploads/medium_Valentini_bd97fe0a89.png', matchedName: 'Nicolás Valentini (deportivoalaves.com/primer-equipo)' },
};
const fallback = {
  'jesus-vizcay--athletic-club': { url: 'https://images.fotmob.com/image_resources/playerimages/1899917.png', matchedName: 'Txus Vizcay, b. 2005-08-05, Bilbao Athletic (FotMob 1899917)' },
  'kareem-tunde--levante': { url: 'https://images.fotmob.com/image_resources/playerimages/1875615.png', matchedName: 'Kareem Tunde, b. 2005-08-19, Levante -> West Brom 2026-08-27 (FotMob 1875615)' },
  'christian-mitogo--athletic-club': { url: 'https://img.a.transfermarkt.technology/portrait/big/1460533-1771541548.jpg?lm=4711', matchedName: 'Christian Imga Mitogo, b. 2009-02-17, Bilbao Athletic (Transfermarkt 1460533)' },
};
const manifest = {}, missing = [];
for (const p of players) {
  if (league[p.key]) manifest[p.key] = league[p.key];
  else if (club[p.key]) manifest[p.key] = { source: 'club', ...club[p.key] };
  else if (fallback[p.key]) manifest[p.key] = { source: 'fallback', ...fallback[p.key] };
  else { missing.push(p.key); continue; }
  const e = manifest[p.key]; manifest[p.key] = { url: e.url, source: e.source, matchedName: e.matchedName, ...(e.referer ? { referer: e.referer } : {}), ...(e.accept ? { accept: e.accept } : {}) };
}
fs.writeFileSync('../manifest-la-liga.json', JSON.stringify(manifest, null, 2));
fs.writeFileSync('../missing-la-liga.json', JSON.stringify(missing, null, 2));
const c = {}; for (const v of Object.values(manifest)) c[v.source] = (c[v.source] || 0) + 1;
console.log('total', players.length, c, 'missing', missing.length, missing);
