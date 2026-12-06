const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
(async()=>{for(const q of process.argv.slice(2)){const j=await(await fetch('https://apigw.fotmob.com/searchapi/suggest?lang=en&term='+encodeURIComponent(q),{headers:{'User-Agent':UA}})).json();
const opts=(j.squadMemberSuggest||[]).flatMap(s=>s.options);console.log(q,'=>',opts.map(o=>`${o.text} [${o.payload.teamName}]`).join(' ; '));await new Promise(r=>setTimeout(r,400))}})();
