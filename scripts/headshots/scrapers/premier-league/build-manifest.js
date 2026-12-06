const fs=require('fs');
const m=JSON.parse(fs.readFileSync('match-manifest.json')),chk=JSON.parse(fs.readFileSync('raw/image-check.json'));
const PL=(s,id)=>`https://resources.premierleague.com/premierleague25/photos/players/${s}/${id}.png`;
const FM=id=>`https://images.fotmob.com/image_resources/playerimages/${id}.png`;
const fallback={ // FotMob ids found via apigw.fotmob.com/searchapi/suggest (name + club match)
 'azor-matusiwa--ipswich-town':['797594','Azor Matusiwa','Ipswich Town'],
 'yann-gboho--coventry-city':['955411','Yann Gboho','Coventry City'],
 'kaden-braithwaite--manchester-city':['1682403','Kaden Braithwaite','Manchester City U21'],
 'juan-riquelme-angulo--sunderland':['1829355','Juan Riquelme Angulo','Sunderland U21'],
 'nicolas-gonzalez--newcastle':['1280132','Nico González','Newcastle United'],
};
const out={},missing=[];
for(const[k,v]of Object.entries(m)){
 if(fallback[k]){const[f,n,t]=fallback[k];out[k]={url:FM(f),source:'fallback',matchedName:n,fotmobId:f,plPlayerId:v.id,note:`no current premierleague25 headshot for PL id ${v.id}; FotMob 192x192 face crop (${t})`};
  if(k==='nicolas-gonzalez--newcastle')out[k].altUrl='https://resources.premierleague.com/premierleague/photos/players/250x250/p465694.png';continue}
 const c=chk[v.id];let url,size;
 if(c['500x500'].st===200){url=PL('500x500',v.id);size='500x500'}else if(c['110x140'].st===200){url=PL('110x140',v.id);size='220x280'}else{missing.push(k);continue}
 out[k]={url,source:'league',matchedName:v.matchedName,plPlayerId:v.id,size,photoUpdated:(c[size==='500x500'?'500x500':'110x140'].lm)};
 if(v.note)out[k].note=v.note;if(!v.sameTeam)out[k].note=(out[k].note?out[k].note+'; ':'')+`PL lists him at ${v.matchedTeam}`;
}
fs.writeFileSync('../manifest-premier-league.json',JSON.stringify(out,null,1));fs.writeFileSync('../missing-premier-league.json',JSON.stringify(missing,null,1));
const cnt={};for(const v of Object.values(out))cnt[v.source]=(cnt[v.source]||0)+1;console.log(cnt,'missing',missing.length,'total',Object.keys(out).length);
