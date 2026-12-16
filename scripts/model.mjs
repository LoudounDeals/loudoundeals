function calendarDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}

export function validate(data) {
  if (!data || !Array.isArray(data.deals) || typeof data.updatedAt !== 'string'
      || !Number.isFinite(Date.parse(data.updatedAt))) throw Error('Invalid dataset');
  const ids = new Set();
  const towns = ['Ashburn','Leesburg','Sterling','Purcellville','Middleburg','Brambleton','South Riding','Broadlands','Lansdowne','Hamilton','Round Hill','Lovettsville','Aldie'];
  for (const d of data.deals) {
    if (!d || typeof d.id !== 'string' || !/^[a-z0-9-]{1,128}$/.test(d.id) || ids.has(d.id)) throw Error('Invalid or duplicate ID');
    ids.add(d.id);
    if (!Array.isArray(d.categories) || !d.categories.length || d.categories.some(c=>!categories.includes(c))
        || new Set(d.categories).size !== d.categories.length) throw Error('Invalid categories');
    if ('category' in d && !categories.includes(d.category)) throw Error('Invalid category');
    for (const key of ['restaurant','address','town','title','priceLabel','timeLabel','terms']) {
      if (typeof d[key] !== 'string' || !d[key].trim() || d[key].length > 4096) throw Error('Invalid '+key);
    }
    if (!towns.includes(d.town)) throw Error('Review Loudoun location');
    if (!Array.isArray(d.days) || !d.days.length || d.days.some(n=>!Number.isInteger(n)||n<0||n>6)
        || new Set(d.days).size !== d.days.length) throw Error('Invalid days');
    if (d.price !== null && (!Number.isFinite(d.price) || d.price < 0)) throw Error('Invalid price');
    if (typeof d.sourceUrl !== 'string' || d.sourceUrl.length > 2048) throw Error('Invalid source');
    const source=new URL(d.sourceUrl);
    if (source.protocol !== 'https:' || source.username || source.password || source.port) throw Error('Invalid source');
    if (!['active','needs-review','expired','withdrawn'].includes(d.status)) throw Error('Invalid status');
    if (!calendarDate(d.lastChecked)) throw Error('Invalid check date');
    if ('validThrough' in d && !calendarDate(d.validThrough)) throw Error('Invalid expiration');
    for (const key of ['start','end']) {
      if (key in d && (typeof d[key] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d[key]))) throw Error('Invalid time');
    }
  }
  return data;
}
export function easternDate(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function activeDeals(data,now=new Date()){const date=easternDate(now);return data.deals.filter(d=>d.status==='active'&&(!d.validThrough||d.validThrough>=date));}
export const categories = ['family','happy','tacos','wings','burger'];
export function normalizeSearch(value){return String(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/['‘’]/g,'').replace(/\s+/g,' ').trim();}
export function filterDeals(deals,{day='all',town='all',kind='all',query=''}={}){const search=normalizeSearch(query);return deals.filter(d=>(day==='all'||d.days.includes(Number(day)))&&(town==='all'||d.town===town||(town==='Ashburn'&&['Brambleton','Broadlands'].includes(d.town)))&&(kind==='all'||(kind==='10'?d.price!==null&&d.price<=10:d.categories.includes(kind)))&&normalizeSearch(`${d.title} ${d.restaurant} ${d.town} ${d.address} ${d.terms}`).includes(search));}

export function googleMapsUrl(deal){return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(`${deal.restaurant}, ${deal.address}`);}
