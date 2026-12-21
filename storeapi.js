// Live store prices from SearchAPI (https://www.searchapi.io): reads the real Amazon.in and Flipkart
// listings and gives back each product's exact price, MRP and product-page link. No AI guessing.
// Turn it on by adding SEARCHAPI_API_KEY in the server's environment variables.

const ENDPOINT = process.env.SEARCHAPI_ENDPOINT || 'https://www.searchapi.io/api/v1/search';
const key = () => process.env.SEARCHAPI_API_KEY || process.env.SEARCHAPI_KEY || '';
const storeApiReady = () => !!key();

async function call(params) {
  const u = new URL(ENDPOINT);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { authorization: 'Bearer ' + key(), accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = new Error('SearchAPI ' + r.status + ': ' + String(j.error || r.statusText).slice(0, 200));
    e.status = r.status; throw e;
  }
  return j;
}

// ---------- Matching the exact model ----------
const VARIANT_WORDS = ['pro', 'plus', 'max', 'ultra', 'lite', 'mini', 'fe', 'neo', 'prime', 'air', 'edge', 'fold', 'flip', 'se', 'turbo', 'power', 'play', 'go', 'note'];
const ACCESSORY = /\b(case|cover|tempered|screen guard|screen protector|protector|skin|back cover|pouch|strap|stand|holder|cable|adapter|charger|glass|film|sticker|refurbished|renewed)\b/i;
const tokens = s => String(s || '').toLowerCase().replace(/[()\[\],|/+_-]/g, ' ').split(/\s+/).filter(Boolean);
function score(query, title) {
  const q = tokens(query), t = tokens(title), tset = new Set(t);
  if (!q.length || !t.length) return -1;
  if (ACCESSORY.test(title) && !ACCESSORY.test(query)) return -1;
  let s = 0, miss = 0;
  for (const w of q) {
    if (tset.has(w) || (w.length > 3 && t.some(x => x.startsWith(w)))) s += /\d/.test(w) ? 3 : 2;
    else miss += /\d/.test(w) ? 3 : 1;           // a missing number (16 vs 15, 128 vs 256) is a different product
  }
  for (const v of VARIANT_WORDS) if (tset.has(v) && !q.includes(v)) s -= 4; // iPhone 16 must not match iPhone 16 Pro
  if (miss > Math.max(1, Math.floor(q.length / 3))) return -1;
  return s - miss * 2;
}
function best(query, list) {
  let top = null, topScore = 0;
  for (const it of list) { const s = score(query, it.title); if (s > topScore) { top = it; topScore = s; } }
  return top;
}

// ---------- Stores ----------
async function flipkart(query) {
  const j = await call({ engine: 'flipkart_search', q: query });
  return (j.organic_results || []).filter(x => !x.is_sponsored && x.extracted_price > 0 && x.link).map(x => ({
    store: 'Flipkart', title: x.title, price: Math.round(x.extracted_price),
    mrp: Math.round(x.extracted_original_price || 0) || null,
    url: cleanFlipkart(x.link, x.product_id), id: x.product_id || '', brand: x.brand || '',
    in_stock: !x.availability_state || /in_stock/i.test(x.availability_state), image: x.thumbnail || ''
  }));
}
function cleanFlipkart(link, pid) {
  try {
    const u = new URL(link, 'https://www.flipkart.com');
    const out = new URL('https://www.flipkart.com' + u.pathname);
    const p = pid || u.searchParams.get('pid'); if (p) out.searchParams.set('pid', p);
    return out.toString();
  } catch { return link; }
}
async function amazon(query) {
  const j = await call({ engine: 'amazon_search', amazon_domain: 'amazon.in', q: query });
  return (j.organic_results || []).filter(x => x.asin && x.extracted_price > 0 && !x.is_sponsored).map(x => ({
    store: 'Amazon', title: x.title, price: Math.round(x.extracted_price),
    mrp: Math.round(x.extracted_original_price || 0) || null,
    url: 'https://www.amazon.in/dp/' + x.asin, id: x.asin, brand: x.brand || '', in_stock: true, image: x.thumbnail || ''
  }));
}

// Words from a pasted product link: /apple-iphone-16-black-128-gb/p/itm... -> "apple iphone 16 black 128 gb"
function queryFromUrl(u) {
  try {
    const segs = new URL(u).pathname.split('/').filter(s => /[a-z].*-.*[a-z0-9]/i.test(s) && !/^(dp|p|gp|product)$/i.test(s));
    const s = segs.sort((a, b) => b.length - a.length)[0] || '';
    return decodeURIComponent(s).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  } catch { return ''; }
}
function idFromUrl(u) {
  try {
    const x = new URL(u);
    const a = /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i.exec(x.pathname); if (a) return a[1].toUpperCase();
    return (x.searchParams.get('pid') || '').toUpperCase();
  } catch { return ''; }
}

// ---------- Electronics only ----------
const ELECTRONICS = /\b(phone|smartphone|mobile|iphone|galaxy|pixel|redmi|realme|oneplus|iqoo|poco|vivo|oppo|motorola|moto|nothing phone|laptop|notebook|macbook|chromebook|tv|television|oled|qled|led tv|earbuds|earphones?|headphones?|headset|buds|airpods|neckband|tws|smart ?watch|watch|band|tablet|ipad|tab|camera|dslr|mirrorless|gopro|playstation|ps5|xbox|nintendo|console|speaker|soundbar|home theatre|monitor|ssd|hdd|hard disk|pendrive|memory card|ram|processor|cpu|graphics card|gpu|motherboard|router|wifi|keyboard|mouse|printer|projector|kindle|power ?bank|air conditioner|split ac|window ac|\bac\b|inverter|refrigerator|fridge|washing machine|microwave|oven|air purifier|vacuum|trimmer|dryer|geyser|water heater|dishwasher|chimney|smart plug|alexa|echo|fire tv|chromecast|drone|gimbal|mixer grinder)\b/i;
const isElectronics = s => ELECTRONICS.test(String(s || ''));
const CATEGORY_RULES = [
  ['Laptops', /laptop|notebook|macbook|chromebook/i], ['Tablets', /tablet|ipad|\btab\b/i],
  ['Smartwatches', /smart ?watch|watch|fitness band/i],
  ['Earbuds & headphones', /earbuds|earphone|headphone|headset|buds|airpods|neckband|tws/i],
  ['TVs', /\btv\b|television|oled|qled/i], ['Cameras', /camera|dslr|mirrorless|gopro/i],
  ['Gaming consoles', /playstation|ps5|xbox|nintendo|console/i], ['Speakers', /speaker|soundbar|home theatre/i],
  ['Monitors', /monitor/i], ['Air conditioners', /air conditioner|\bac\b|split ac|window ac/i],
  ['Refrigerators', /refrigerator|fridge/i], ['Washing machines', /washing machine/i],
  ['Smartphones', /phone|iphone|galaxy|pixel|redmi|realme|oneplus|iqoo|poco|vivo|oppo|moto/i]
];
const categoryOf = s => (CATEGORY_RULES.find(([, re]) => re.test(s)) || ['Other electronics'])[0];

// ---------- When to buy: India's big sale calendar ----------
const SALES = [
  [0, 14, 'Republic Day sales (mid-January)'], [4, 3, 'summer sales (early May)'],
  [6, 12, 'Amazon Prime Day (mid-July)'], [7, 6, 'Independence Day sales (early August)'],
  [8, 26, 'Big Billion Days and Great Indian Festival (late September to October)'],
  [10, 28, 'Black Friday sales (late November)'], [11, 20, 'year-end sales (late December)']
];
function nextSale(now = new Date()) {
  for (let add = 0; add < 2; add++) for (const [m, d, label] of SALES) {
    const t = new Date(Date.UTC(now.getUTCFullYear() + add, m, d));
    if (t > now) return { label, date: t };
  }
}
function forecast(category, current, lowestSeen) {
  const big = nextSale(new Date(Date.UTC(new Date().getUTCFullYear(), 7, 31))); // Big Billion Days is the year's biggest
  const n = nextSale();
  const when = n.label.charAt(0).toUpperCase() + n.label.slice(1);
  const reason = `Electronics in India usually drop most during sales, and the next one is the ${n.label}. `
    + (category === 'Smartphones' ? 'Phones also get cheaper when the next model launches. ' : '')
    + `The year's deepest discounts are usually in the ${big.label}.`;
  return { when, expected_price: lowestSeen && current && lowestSeen < current ? lowestSeen : 0, confidence: 'medium', reason, source: 'calendar' };
}

// ---------- One lookup ----------
// Returns { name, brand, category, mrp, offers:[{store,price,url,in_stock}], image } or throws with .code
async function lookup(input, pastedUrl) {
  const query = pastedUrl ? queryFromUrl(pastedUrl) : String(input || '').trim();
  const pastedId = pastedUrl ? idFromUrl(pastedUrl) : '';
  if (!query && !pastedId) { const e = new Error('no query'); e.code = 'not_found'; throw e; }
  const [fk, az] = await Promise.allSettled([flipkart(query || pastedId), amazon(query || pastedId)]);
  if (fk.status === 'rejected' && az.status === 'rejected') throw fk.reason;
  const fl = fk.status === 'fulfilled' ? fk.value : [], al = az.status === 'fulfilled' ? az.value : [];

  // The shopper's pasted product wins; otherwise the best match for the words they typed.
  const pickF = (pastedId && fl.find(x => x.id.toUpperCase() === pastedId)) || best(query, fl);
  const pickA = (pastedId && al.find(x => x.id.toUpperCase() === pastedId)) || best(query, al);
  const lead = pickF || pickA;
  if (!lead) { const e = new Error('no match'); e.code = 'not_found'; throw e; }
  if (!isElectronics(lead.title + ' ' + query)) { const e = new Error('not electronics'); e.code = 'not_electronics'; throw e; }

  // Keep the other store only if it is the same model as the lead (exact match both ways).
  const other = lead === pickF ? pickA : pickF;
  const offers = [lead];
  if (other && score(lead.title, other.title) > 0 && score(other.title, lead.title) > 0) offers.push(other);

  const name = tidyName(lead.title);
  const mrp = Math.max(...offers.map(o => o.mrp || 0)) || null;
  return { name, brand: lead.brand || '', category: categoryOf(name + ' ' + query), mrp, image: lead.image,
    offers: offers.map(o => ({ store: o.store, price: o.price, url: o.url, in_stock: o.in_stock })) };
}
const tidyName = t => String(t).replace(/\s+/g, ' ').replace(/\s*[|–-]\s*(with|upto|up to|featuring).*$/i, '').trim().slice(0, 200);

module.exports = { storeApiReady, lookup, forecast, score, queryFromUrl, idFromUrl, isElectronics, categoryOf };
