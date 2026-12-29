import {publicNames} from '../src/lib/publicDay';
import { mkdirSync,writeFileSync,copyFileSync } from 'node:fs';
import { join } from 'node:path';
const dest=process.argv[2]||'../public/visitor';
mkdirSync(dest,{recursive:true});
const names=JSON.stringify(publicNames).replace(/</g,'\\u003c');
copyFileSync('src/data/corrections.json',join(dest,'catalogue.json'));
writeFileSync(join(dest,'index.html'),`<!doctype html>
<html lang="en-CA"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<title>Your shared day · BanffBound</title>
<style>*{box-sizing:border-box}html{color:#193b32;background:#f5f4ec;font:16px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}body{margin:auto;max-width:540px;padding:24px 18px}header{background:#103f35;color:white;padding:27px 24px;border-radius:24px}h1{font:normal 2.2rem/1.13 Georgia;margin:.6em 0 .4em}b{color:#dfc590;letter-spacing:.15em;font-size:.8rem}p{margin:.75em 0}ol{margin:16px 0;padding:0;list-style:none;counter-reset:step}li{counter-increment:step;margin:10px 0;border-radius:16px;background:white;padding:18px;font:1.35rem/1.3 Georgia;overflow-wrap:anywhere}li:before{content:counter(step,decimal-leading-zero);margin-right:12px;font:600 .85rem system-ui;color:#32675a}code{display:block;background:#e4ece6;border-radius:10px;overflow-wrap:anywhere;padding:14px;user-select:all}a{color:#195a49}#open{display:block;background:#185747;text-decoration:none;border-radius:14px;padding:15px;color:white;text-align:center;font-weight:600}footer{margin:24px 0;color:#415e55;font-size:.85rem}</style>
<header><b>BANFFBOUND · SHARED DAY</b><h1 id="head">Your Banff day</h1><span id="status">Open the complete link from your companion to see the stops.</span></header>
<main hidden><ol></ol><p>Check access, transport and your last ride home before leaving. You still need the operator’s ticket for booked services.</p><a id="open">Preview in BanffBound</a><p>New to the app? <a href="https://apps.apple.com/ca/app/id6829106184">Get BanffBound for iPhone</a>, then reopen this link or paste this code under My Trip.</p><code></code></main>
<footer>Only public stop names and the planned day appear here. Anyone with the link can see them. Keep your reservations private.<br>Place data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors · ODbL</a> · <a href="/app/map-data/osm-points.json">Source data</a></footer>
<script>
const names=${names};
const q=s=>document.querySelector(s);
function render(){
 const code=location.hash.slice(1),[v,d,...keys]=code.split('.');
 q('main').hidden=true;q('ol').textContent='';q('code').textContent='';q('#open').removeAttribute('href');q('#head').textContent='Your Banff day';
 if(!code||code.length>180||v!=='b1'||!/^20[2-9]\\d{5}$|^2100\\d{4}$/.test(d)||!keys.length||keys.length>15||new Set(keys).size!==keys.length||!keys.every(k=>Object.hasOwn(names,k)))return invalid();
 const iso=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6),when=new Date(iso+'T12:00Z');
 if(!Number.isFinite(+when)||!when.toISOString().startsWith(iso))return invalid();
 q('#head').textContent=when.toLocaleDateString('en-CA',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
 q('#status').textContent=keys.length+(keys.length===1?' stop':' stops')+' · Banff local date';
 for (const k of keys){const li=document.createElement('li');li.textContent=names[k];q('ol').append(li)}
 q('code').textContent=code;q('#open').href='banffbound://day/'+code;q('main').hidden=false;
}
function invalid(){q('#status').textContent='This link is missing or out of date. Ask for the complete day link.'}
addEventListener('hashchange',render);render();
</script></html>`);

