import {writeFileSync,mkdirSync} from 'node:fs';
const home = 'https://www.deutschlandfunkkultur.de/fazit-102.html';
const cover = 'https://bilder.deutschlandfunk.de/FI/LE/_c/ee/FILE_ceeaaa1a057bdc798365992bf34a7907/01-fazit-podcast-3000x3000-srgb-sendung-jpg-100-1920x1080.jpg';
const xml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
async function html(url) {
  const r = await fetch(url,{signal:AbortSignal.timeout(12000)});
  if (!r.ok) throw Error(url+' HTTP '+r.status);
  return (await r.text()).replaceAll('\\/','/').replace(/\\u002f/ig,'/');
}
function pages(s) {
  const urls = new Set();
  for (const m of s.matchAll(/(?:href\s*=\s*|["'])["']?((?:https:\/\/www\.deutschlandfunkkultur\.de)?\/fazit-[\w-]+\.html)/gi)) {
    if (/komplette?-send?ung|ganze-send?ung|gesamtsendung/i.test(m[1])) urls.add(new URL(m[1],home).href);
  }
  return [...urls].slice(0,14);
}
async function episode(link) {
  const s = await html(link);
  const links = [...s.matchAll(/https:\/\/download\.deutschland(?:funk|radio)\.de\/[\w./%-]+\.mp3/gi)].map(m=>m[0]);
  const url = links.find(u=>/fazit.*(komplett|ganze|gesamt)/i.test(u)) || links.find(u=>/fazit.*_2305_/i.test(u));
  if (!url) throw Error('MP3 fehlt auf '+link);
  const [,y,m,d] = url.match(/\/(\d{4})\/(\d\d)\/(\d\d)\//) || url.match(/_(\d{4})(\d\d)(\d\d)_/);
  const day = y+'-'+m+'-'+d;
  const utc = Date.parse(day+'T23:05:00Z');
  const hour = parseInt(new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',hourCycle:'h23'}).format(utc));
  const date = new Date(utc-((hour+1)%24)*3600000).toUTCString();
  let length = 0;
  try {
    const head = await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(5000)});
    if (head.ok) length = Number(head.headers.get('content-length')) || 0;
  } catch {}
  return {day,date,link,url,length,title:'Fazit vom '+d+'.'+m+'.'+y+' – Die komplette Sendung'};
}

const list = pages(await html(home));
const results = await Promise.allSettled(list.map(episode));
for (const r of results) if (r.status==='rejected') console.warn(r.reason);
const items = [...new Map(results.filter(r=>r.status==='fulfilled').map(r=>[r.value.day,r.value])).values()].sort((a,b)=>b.day.localeCompare(a.day));
if (!items.length || results[0].status==='rejected') throw Error('Neueste Sendung fehlt. Alter Feed bleibt erhalten.');
console.log(items.map(i=>i.day));
const body = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>'+
  '<title>Fazit – Ganze Sendungen (inoffiziell)</title><link>'+home+'</link><language>de-DE</language>'+
  '<description>Komplette Ausgaben von Deutschlandfunk Kultur. Inoffizieller Feed mit Original-Audiolinks.</description><itunes:author>Deutschlandfunk Kultur</itunes:author><itunes:image href="'+cover+'"/>'+
  items.map(i=>'<item><title>'+i.title+'</title><description>'+i.title+'</description><link>'+xml(i.link)+'</link><guid isPermaLink="false">dlf-fazit-'+i.day+'</guid><pubDate>'+i.date+'</pubDate><enclosure url="'+xml(i.url)+'" type="audio/mpeg" length="'+i.length+'"/></item>').join('')+'</channel></rss>';
mkdirSync('public',{recursive:true});
writeFileSync('public/feed.xml',body.replaceAll('<item>','\n<item>')+'\n');
