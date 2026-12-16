import {readFile,writeFile,mkdir,copyFile,cp,rm,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {approvedUrl} from './outbound.mjs';
import {validate,activeDeals,googleMapsUrl} from './model.mjs';
const data=validate(JSON.parse(await readFile('data/deals.json','utf8')));
// Apply the updater's destination policy before replacing a working build.
const hosts=JSON.parse(await readFile('data/source-hosts.json','utf8'));
if (!Array.isArray(hosts)) throw Error('Invalid source host list');
const active=activeDeals(data);
for (const deal of active) approvedUrl(deal.sourceUrl,hosts);
// Rebuild only the fixed output directory; never publish files from older builds.
const output=resolve(await realpath('.'),'dist');
await rm(output,{recursive:true,force:true});
await mkdir(output);
// New internal fields stay private unless explicitly included here.
const publicFields=['id','restaurant','address','town','title','price','priceLabel','category','categories','days','start','end','timeLabel','terms','sourceUrl','lastChecked','status','validThrough'];
const publicData={updatedAt:data.updatedAt,deals:active.map(d=>Object.fromEntries(Object.entries(d).filter(([key])=>publicFields.includes(key))))};
await writeFile('dist/deals.json',JSON.stringify(publicData,null,2)+'\n');await copyFile('scripts/model.mjs','dist/model.mjs');
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const list=publicData.deals.map(d=>`<article class="deal"><div class="deal-top"><span class="badge">${escape(d.timeLabel)}</span><span>${escape(d.town)}</span></div><div class="price">${escape(d.priceLabel)}</div><h3>${escape(d.title)}</h3><p class="restaurant">${escape(d.restaurant)}</p><div class="deal-location"><p class="address">${escape(d.address)}</p><a href="${escape(googleMapsUrl(d))}" target="_blank" rel="noopener noreferrer" aria-label="${escape(d.restaurant)} on Google Maps (opens in a new tab)">Google Maps ↗</a></div><p class="terms">${escape(d.terms)}</p><div class="deal-foot"><span>Website checked ${escape(d.lastChecked)}</span><a href="${escape(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">View offer ↗</a></div></article>`).join('');
const towns=[...new Set(publicData.deals.map(d=>d.town))].sort().map(t=>`<option value="${escape(t)}">${escape(t==='Ashburn'?'Ashburn (including Broadlands & Brambleton)':t)}</option>`).join('');
const template=await readFile('src/index.html','utf8');
let html=template;
// Each changed asset gets a fresh URL, avoiding mixed releases in browser caches.
for(const file of ['app.mjs','style.css','brand.css','fonts.css','templates.js','templates.css','themes.css']) {
  const contents=await readFile('src/'+file);
  const model=await readFile('scripts/model.mjs');
  const version=createHash('sha256').update(contents).update(file==='app.mjs'?model:'').digest('hex').slice(0,12);
  html=html.replaceAll('"./'+file+'"','"./'+file+'?v='+version+'"');
  if(file==='app.mjs'){const modelVersion=createHash('sha256').update(model).digest('hex').slice(0,12);await writeFile('dist/'+file,contents.toString().replace("'./model.mjs'","'./model.mjs?v="+modelVersion+"'"));}else await copyFile('src/'+file,'dist/'+file);
}
// Insert untrusted data last. A callback keeps dollar sequences literal.
const slots={TOWNS:towns, DEALS:list, DATA:JSON.stringify(publicData).replaceAll('<','\\u003c')};
html=html.replace(/<!-- (TOWNS|DEALS|DATA) -->/g,(_,name)=>slots[name]);
await writeFile('dist/index.html',html);
console.log(`Built ${publicData.deals.length} deals as static files.`);

await cp('src/fonts','dist/fonts',{recursive:true});

await cp('src/images','dist/images',{recursive:true});
