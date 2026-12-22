// DealMind price tracker (BuyHatke-style, electronics only).
// Paste a link or type a gadget -> we look it up with the AI + live web search, save its store prices,
// build up its own price history in MySQL every day, show the biggest drops, and track prices for members.

const STORE_SEARCH = {
  amazon: 'https://www.amazon.in/s?k=', flipkart: 'https://www.flipkart.com/search?q=',
  croma: 'https://www.croma.com/searchB?q=', reliance: 'https://www.reliancedigital.in/search?q=',
  vijay: 'https://www.vijaysales.com/search/', 'tata cliq': 'https://www.tatacliq.com/search/?searchCategory=all&text=',
  jiomart: 'https://www.jiomart.com/search/'
};
const CATEGORIES = ['Smartphones', 'Laptops', 'TVs', 'Earbuds & headphones', 'Smartwatches', 'Tablets', 'Cameras',
  'Gaming consoles', 'Speakers', 'Monitors', 'Air conditioners', 'Refrigerators', 'Washing machines', 'Other electronics'];

// The same product page can be written many ways; these keys let us compare them.
function urlKeys(u) {
  try {
    const x = new URL(u), k = [], h = x.hostname.replace(/^www\./, '');
    const a = /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i.exec(x.pathname); if (a) k.push('amz:' + a[1].toUpperCase());
    const pid = x.searchParams.get('pid'); if (pid) k.push(h + ':pid:' + pid.toUpperCase());
    const it = /\/p\/(itm[a-z0-9]+)/i.exec(x.pathname); if (it) k.push(h + ':itm:' + it[1].toLowerCase());
    k.push(h + x.pathname.replace(/\/$/, '').toLowerCase());
    return k;
  } catch { return []; }
}
function isProductUrl(store, u) {
  if (!u || !/^https:\/\//.test(u)) return false;
  const s = String(store || '').toLowerCase(), x = u.toLowerCase();
  if (s.includes('amazon')) return /amazon\.in\/.*(\/dp\/|\/gp\/product\/)[a-z0-9]{10}/.test(x);
  if (s.includes('flipkart')) return /flipkart\.com\/.*\/p\/itm/.test(x);
  return !/[?&](q|k|text|query|search)=|\/search|\/s\?/.test(x);
}
function storeOfUrl(u) {
  try {
    const h = new URL(u).hostname;
    if (/amazon\./.test(h) || /amzn\./.test(h)) return 'Amazon';
    if (/flipkart\./.test(h)) return 'Flipkart';
    if (/croma\./.test(h)) return 'Croma';
    if (/reliancedigital\./.test(h)) return 'Reliance Digital';
    if (/vijaysales\./.test(h)) return 'Vijay Sales';
    if (/tatacliq\./.test(h)) return 'Tata CLiQ';
    if (/jiomart\./.test(h)) return 'JioMart';
  } catch {}
  return '';
}
// When we have no exact product page, link to that store's search for the exact name.
function searchUrl(store, name) {
  const k = Object.keys(STORE_SEARCH).find(x => String(store).toLowerCase().includes(x));
  return k ? STORE_SEARCH[k] + encodeURIComponent(name) : 'https://www.google.com/search?q=' + encodeURIComponent(store + ' ' + name);
}
// Only real shops count as stores. Price-comparison and review sites (Smartprix, BuyHatke, 91mobiles...) are not shops.
const NOT_A_STORE = /smartprix|price ?history|pricehistory|buyhatke|91mobiles|keepa|pricebefore|mysmartprice|gadgets ?360|pricee|pricebaba|gsmarena|google|compare|comparison|bajaj finserv|cashify|desidime|honey|camelcamel/i;
const STORE_NAMES = [[/amazon/i, 'Amazon'], [/flipkart/i, 'Flipkart'], [/croma/i, 'Croma'], [/reliance/i, 'Reliance Digital'],
  [/vijay/i, 'Vijay Sales'], [/tata ?cliq/i, 'Tata CLiQ'], [/jiomart/i, 'JioMart'], [/apple/i, 'Apple Store'], [/samsung/i, 'Samsung Shop']];
function normStore(name) {
  const n = String(name || '').trim();
  if (!n || NOT_A_STORE.test(n)) return '';
  const hit = STORE_NAMES.find(([re]) => re.test(n));
  return hit ? hit[1] : n.replace(/\.(com|in|co\.in)$/i, '').slice(0, 40);
}
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'product';
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function monthToDate(m) {
  const r = /([a-z]{3})[a-z]*\.?\s+(\d{4})/i.exec(String(m || ''));
  if (!r || !(r[1].toLowerCase() in MONTHS)) return null;
  return new Date(Date.UTC(+r[2], MONTHS[r[1].toLowerCase()], 15));
}

const LOOKUP_SYSTEM = `You are DealMind's price tracker for ELECTRONICS sold in India (phones, laptops, tablets, TVs, earbuds, headphones, smartwatches, cameras, consoles, speakers, monitors, PC parts, ACs, fridges, washing machines and other electronics). Prices in Indian rupees.
Use web search to find, RIGHT NOW, the exact product the shopper means and its current price on each Indian store that sells it (Amazon.in, Flipkart, Croma, Reliance Digital, Vijay Sales, Tata CLiQ, JioMart, the brand's own store).
Return ONLY JSON in exactly this shape:
{"is_electronics": true,
 "name": "exact product name with variant, e.g. Apple iPhone 16 (128 GB)",
 "brand": "", "category": "one of: ${CATEGORIES.join(', ')}",
 "mrp": 0,
 "offers": [{"store": "", "price": 0, "url": "", "in_stock": true}],
 "history": [{"month": "Jan 2026", "price": 0}],
 "lowest": {"price": 0, "month": "", "event": ""},
 "prediction": {"when": "", "expected_price": 0, "confidence": "low|medium|high", "reason": ""},
 "tip": ""}
Rules:
- Only the EXACT model and variant (never mix e.g. iPhone 16 with iPhone 16 Pro or Plus). Prices are plain integers in rupees.
- url = the store's own single product page copied exactly from your search results (Amazon: /dp/ASIN, Flipkart: /p/itm...). Never type or guess a URL; use "" if you did not see it.
- history = lowest price per month over the last 12 months, oldest first, only months you actually found on price trackers (pricehistory.app, BuyHatke, Keepa, Smartprix and similar). Empty array if none.
- prediction = when the price is most likely to be lowest next, from India's sale calendar (Republic Day Jan, Prime Day Jul, Independence Day Aug, Big Billion Days / Great Indian Festival Sep-Oct, Diwali, year-end) and the model's launch cycle.
- If it is not electronics, return {"is_electronics": false}. Never invent prices.`;

const store = require('./storeapi');

module.exports = function tracker(ctx) {
  const { api, db, callAI, parseJSON, clip, optionalUser, requireUser, askLimiter, aiReady: aiOnly, resolveRedirect } = ctx;
  // Live prices come from SearchAPI (exact store listings) when its key is set, otherwise from the AI.
  const aiReady = () => store.storeApiReady() || aiOnly();

  async function setupTrackerTables() {
    await db.query(`CREATE TABLE IF NOT EXISTS products (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(140) NOT NULL UNIQUE,
      name VARCHAR(200) NOT NULL,
      brand VARCHAR(80) NULL,
      category VARCHAR(40) NULL,
      mrp INT UNSIGNED NULL,
      meta JSON NULL,
      last_checked_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX (category))`);
    await db.query(`CREATE TABLE IF NOT EXISTS product_offers (
      product_id INT UNSIGNED NOT NULL,
      store VARCHAR(40) NOT NULL,
      price INT UNSIGNED NOT NULL,
      url VARCHAR(600) NULL,
      url_key VARCHAR(200) NULL,
      in_stock TINYINT(1) NOT NULL DEFAULT 1,
      checked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (product_id, store),
      INDEX (url_key),
      CONSTRAINT fk_offer_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE)`);
    await db.query(`CREATE TABLE IF NOT EXISTS price_points (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      product_id INT UNSIGNED NOT NULL,
      store VARCHAR(40) NOT NULL,
      price INT UNSIGNED NOT NULL,
      source ENUM('live','web') NOT NULL DEFAULT 'live',
      recorded_at DATE NOT NULL,
      UNIQUE KEY one_per_day (product_id, store, source, recorded_at),
      CONSTRAINT fk_point_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE)`);
    await db.query(`CREATE TABLE IF NOT EXISTS catalog_seed (
      name VARCHAR(200) NOT NULL PRIMARY KEY,
      category VARCHAR(40) NOT NULL,
      product_id INT UNSIGNED NULL,
      status ENUM('ok','missing','error') NOT NULL,
      tried_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await cleanUp().catch(e => console.error('clean-up skipped:', e.message));
    await db.query(`CREATE TABLE IF NOT EXISTS watches (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      product_id INT UNSIGNED NOT NULL,
      target_price INT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY one_watch (user_id, product_id),
      CONSTRAINT fk_watch_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_watch_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE)`);
  }

  // Fixes saved data: drops "stores" that are really price-comparison sites, merges store names
  // written different ways (Amazon.in -> Amazon), and puts catalog products in their catalog category.
  async function cleanUp() {
    const [offers] = await db.query('SELECT product_id, store, price FROM product_offers');
    for (const o of offers) {
      const n = normStore(o.store);
      if (n === o.store) continue;
      if (n) {
        const [[dup]] = await db.query('SELECT price FROM product_offers WHERE product_id = ? AND store = ?', [o.product_id, n]);
        if (!dup) { await db.query('UPDATE product_offers SET store = ? WHERE product_id = ? AND store = ?', [n, o.product_id, o.store]); continue; }
        if (o.price < dup.price) {
          await db.query('DELETE FROM product_offers WHERE product_id = ? AND store = ?', [o.product_id, n]);
          await db.query('UPDATE product_offers SET store = ? WHERE product_id = ? AND store = ?', [n, o.product_id, o.store]);
          continue;
        }
      }
      await db.query('DELETE FROM product_offers WHERE product_id = ? AND store = ?', [o.product_id, o.store]);
    }
    const [pts] = await db.query('SELECT DISTINCT store FROM price_points');
    for (const { store: st } of pts) {
      if (st === 'Lowest online') continue;
      const n = normStore(st);
      if (n === st) continue;
      if (n) await db.query('UPDATE IGNORE price_points SET store = ? WHERE store = ?', [n, st]);
      await db.query('DELETE FROM price_points WHERE store = ?', [st]);
    }
    await fixCategories();
  }
  const fixCategories = () => db.query(`UPDATE products p JOIN catalog_seed c ON c.product_id = p.id
    SET p.category = c.category WHERE c.status = 'ok' AND p.category <> c.category`);

  // Look a product up in the stores' live listings (SearchAPI) and save it.
  async function lookupFromStores(input, pastedUrl) {
    const v = await store.lookup(input, pastedUrl);
    const slug = slugify(v.name);
    await db.execute(
      `INSERT INTO products (slug, name, brand, category, mrp, meta, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE name=VALUES(name), brand=COALESCE(NULLIF(VALUES(brand),''), brand), category=VALUES(category),
         mrp=COALESCE(NULLIF(VALUES(mrp),0), mrp), last_checked_at=NOW()`,
      [slug, v.name, clip(v.brand, 80) || null, v.category, v.mrp || null, JSON.stringify({ image: v.image || '' })]);
    const [[p]] = await db.execute('SELECT id FROM products WHERE slug = ?', [slug]);
    for (const o of v.offers) {
      await db.execute(
        `INSERT INTO product_offers (product_id, store, price, url, url_key, in_stock, checked_at) VALUES (?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE price=VALUES(price), url=VALUES(url), url_key=VALUES(url_key), in_stock=VALUES(in_stock), checked_at=NOW()`,
        [p.id, o.store, o.price, o.url, urlKeys(o.url)[0] || null, o.in_stock ? 1 : 0]);
      await db.execute(
        `INSERT INTO price_points (product_id, store, price, source, recorded_at) VALUES (?, ?, ?, 'live', CURDATE())
         ON DUPLICATE KEY UPDATE price=LEAST(price, VALUES(price))`, [p.id, o.store, o.price]);
    }
    // A store that no longer lists this exact model is marked out of stock rather than shown with an old price.
    const stores = v.offers.map(o => o.store);
    await db.query(`UPDATE product_offers SET in_stock = 0 WHERE product_id = ? AND store NOT IN (?) AND checked_at < NOW() - INTERVAL 1 DAY`, [p.id, stores]);
    return p.id;
  }

  async function lookupAndSave(input, pastedUrl) {
    if (store.storeApiReady()) return lookupFromStores(input, pastedUrl);
    return lookupWithAI(input, pastedUrl);
  }

  // Look a product up with the AI and save what was found.
  async function lookupWithAI(input, pastedUrl) {
    let userText = `Today is ${new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long' })}.\n`;
    if (pastedUrl) userText += `The shopper pasted this product page: ${pastedUrl}\nIdentify the exact product from it (the link text usually names it), then compare it across stores.`;
    else userText += `The shopper is looking for: ${input}\nIf several models match, pick the most popular current one and compare it across stores.`;
    const out = await callAI(LOOKUP_SYSTEM, userText, 6);
    const v = parseJSON(out.text);
    if (!v || v.is_electronics === false) { const e = new Error('not electronics'); e.code = 'not_electronics'; throw e; }
    const name = clip(v.name, 200).trim();
    if (!name) { const e = new Error('not found'); e.code = 'not_found'; throw e; }

    // Only trust store links that really came back from the web search (or that the shopper pasted).
    const seen = new Set([...(out.sources || []), ...(pastedUrl ? [pastedUrl] : [])].flatMap(urlKeys));
    const offers = (Array.isArray(v.offers) ? v.offers : []).map(o => {
      let url = String((o && o.url) || '');
      const store = normStore(clip(o && o.store, 60)) || (url && !NOT_A_STORE.test(url) ? storeOfUrl(url) : '');
      const price = Math.round(+(o && o.price) || 0);
      if (NOT_A_STORE.test(url)) url = '';
      if (!(isProductUrl(store, url) && urlKeys(url).some(k => seen.has(k)))) url = '';
      return { store, price, url, in_stock: o && o.in_stock === false ? 0 : 1 };
    }).filter(o => o.store && o.price > 0 && o.price < 10000000)
      .sort((a, b) => a.price - b.price).filter((o, i, all) => all.findIndex(x => x.store === o.store) === i);
    if (pastedUrl) {
      const ps = storeOfUrl(pastedUrl), hit = offers.find(o => o.store.toLowerCase() === ps.toLowerCase());
      if (hit && !hit.url) hit.url = pastedUrl;
    }
    if (!offers.length) { const e = new Error('no prices'); e.code = 'not_found'; throw e; }

    const category = CATEGORIES.includes(v.category) ? v.category : 'Other electronics';
    const meta = { prediction: v.prediction || null, lowest: v.lowest || null, tip: clip(v.tip, 300) };
    const slug = slugify(name);
    await db.execute(
      `INSERT INTO products (slug, name, brand, category, mrp, meta, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE name=VALUES(name), brand=VALUES(brand), category=VALUES(category),
         mrp=COALESCE(NULLIF(VALUES(mrp),0), mrp), meta=VALUES(meta), last_checked_at=NOW()`,
      [slug, name, clip(v.brand, 80) || null, category, Math.round(+v.mrp || 0) || null, JSON.stringify(meta)]);
    const [[p]] = await db.execute('SELECT id FROM products WHERE slug = ?', [slug]);
    for (const o of offers) {
      await db.execute(
        `INSERT INTO product_offers (product_id, store, price, url, url_key, in_stock, checked_at) VALUES (?, ?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE price=VALUES(price), url=COALESCE(NULLIF(VALUES(url),''), url),
           url_key=COALESCE(VALUES(url_key), url_key), in_stock=VALUES(in_stock), checked_at=NOW()`,
        [p.id, o.store, o.price, o.url || null, o.url ? urlKeys(o.url)[0] : null, o.in_stock]);
      await db.execute(
        `INSERT INTO price_points (product_id, store, price, source, recorded_at) VALUES (?, ?, ?, 'live', CURDATE())
         ON DUPLICATE KEY UPDATE price=LEAST(price, VALUES(price))`, [p.id, o.store, o.price]);
    }
    // History the AI made up tends to move in perfectly even steps (e.g. exactly -500 every month): skip that.
    let hist = (Array.isArray(v.history) ? v.history : []).slice(-12).filter(h => h && +h.price > 0);
    const steps = hist.slice(1).map((h, i) => Math.round(+h.price - +hist[i].price));
    if (hist.length >= 4 && new Set(steps).size <= Math.ceil(steps.length / 3)) hist = [];
    await db.execute(`DELETE FROM price_points WHERE product_id = ? AND source = 'web'`, [p.id]);
    for (const h of hist) {
      const d = monthToDate(h && h.month), price = Math.round(+(h && h.price) || 0);
      if (d && price > 0 && d < new Date())
        await db.execute(`INSERT IGNORE INTO price_points (product_id, store, price, source, recorded_at) VALUES (?, 'Lowest online', ?, 'web', ?)`,
          [p.id, price, d.toISOString().slice(0, 10)]);
    }
    return p.id;
  }

  async function findCached(q, pastedUrl) {
    const fresh = 'last_checked_at > NOW() - INTERVAL 12 HOUR';
    if (pastedUrl) {
      const keys = urlKeys(pastedUrl);
      if (keys.length) {
        const [rows] = await db.query(`SELECT p.id FROM product_offers o JOIN products p ON p.id=o.product_id
          WHERE o.url_key IN (?) AND p.${fresh} LIMIT 1`, [keys]);
        if (rows[0]) return rows[0].id;
      }
      return null;
    }
    const [rows] = await db.execute(`SELECT id FROM products WHERE slug = ? AND ${fresh}`, [slugify(q)]);
    return rows[0] ? rows[0].id : null;
  }

  // ---------- Paste a link or type a gadget ----------
  api.post('/lookup', optionalUser, async (req, res, next) => {
    const q = clip(req.body.q, 600).trim();
    if (!q) return res.status(400).json({ error: 'Paste a product link or type a gadget name.' });
    let pastedUrl = null;
    if (/^https?:\/\//i.test(q)) {
      pastedUrl = q;
      if (/(amzn\.(to|in|eu)|dl\.flipkart\.com|fkrt\.it)/i.test(q)) pastedUrl = await resolveRedirect(q);
      if (!storeOfUrl(pastedUrl)) return res.status(400).json({ error: 'Paste a link from Amazon, Flipkart, Croma, Reliance Digital, Vijay Sales, Tata CLiQ or JioMart.' });
    }
    try {
      const cached = await findCached(q, pastedUrl);
      if (cached) return res.json({ id: cached, cached: true });
    } catch (e) { return next(e); }
    if (!aiReady()) return res.status(503).json({ code: 'ai_not_configured', error: 'Live price tracking is switching on soon. Please check back shortly.' });
    askLimiter(req, res, async () => {
      try { res.json({ id: await lookupAndSave(q, pastedUrl) }); }
      catch (err) {
        if (err.code === 'not_electronics') return res.status(422).json({ code: err.code, error: 'DealMind tracks electronics only, like phones, laptops, TVs and appliances.' });
        if (err.code === 'not_found') return res.status(404).json({ code: err.code, error: "We couldn't find live prices for that. Try the full model name." });
        console.error('lookup failed:', err.status || '', err.message);
        res.status(502).json({ code: 'ai_error', error: 'Could not check prices right now. Please try again.' });
      }
    });
  });

  // ---------- Product page data ----------
  async function productData(id, uid) {
    const [[p]] = await db.execute('SELECT id, name, brand, category, mrp, meta, last_checked_at FROM products WHERE id = ?', [id]);
    if (!p) return null;
    const [offers] = await db.execute('SELECT store, price, url, in_stock, checked_at FROM product_offers WHERE product_id = ? ORDER BY in_stock DESC, price ASC, (url IS NULL) ASC', [id]);
    const [points] = await db.execute(`SELECT DATE_FORMAT(recorded_at, '%Y-%m-%d') AS d, MIN(price) AS price FROM price_points
      WHERE product_id = ? AND recorded_at > CURDATE() - INTERVAL 13 MONTH GROUP BY recorded_at ORDER BY recorded_at`, [id]);
    const meta = typeof p.meta === 'string' ? JSON.parse(p.meta || '{}') : (p.meta || {});
    const live = offers.filter(o => o.in_stock);
    const current = (live[0] || offers[0] || {}).price || null;
    const prices = points.map(x => x.price);
    const lowest = prices.length ? Math.min(...prices) : current, highest = prices.length ? Math.max(...prices) : current;
    const average = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : current;
    let verdict = { level: 'info', text: 'We are still building this product\'s price history. Track it and we\'ll tell you when it drops.' };
    if (current && prices.length >= 3) {
      if (current <= lowest * 1.02) verdict = { level: 'buy', text: 'Great time to buy: it is at or near its lowest price.' };
      else if (current <= average) verdict = { level: 'good', text: `Good price: ${Math.round((1 - current / average) * 100)}% below its usual price.` };
      else verdict = { level: 'wait', text: `Wait if you can: it is ${Math.round((current / average - 1) * 100)}% above its usual price.` };
    }
    let watch = null;
    if (uid) { const [w] = await db.execute('SELECT target_price FROM watches WHERE user_id = ? AND product_id = ?', [uid, id]); watch = w[0] || null; }
    const prediction = meta.prediction || (current ? store.forecast(p.category, current, prices.length >= 3 ? lowest : 0) : null);
    return { id: p.id, name: p.name, brand: p.brand, category: p.category, mrp: p.mrp, checked_at: p.last_checked_at, image: meta.image || '',
      current, lowest, highest, average, verdict, prediction, lowest_info: meta.lowest || null, tip: meta.tip || '',
      offers: offers.map(o => ({ store: o.store, price: o.price, in_stock: !!o.in_stock, checked_at: o.checked_at,
        url: o.url || searchUrl(o.store, p.name),
        exact: !!o.url })),
      history: points, watch };
  }
  api.get('/products/:id', optionalUser, async (req, res, next) => {
    try {
      const d = await productData(+req.params.id || 0, req.uid);
      if (!d) return res.status(404).json({ error: 'Product not found.' });
      res.json(d);
    } catch (e) { next(e); }
  });

  // ---------- Deals feed: biggest drops vs usual price ----------
  api.get('/deals', async (req, res, next) => {
    try {
      const cat = CATEGORIES.includes(req.query.category) ? req.query.category : null;
      const limit = Math.min(200, Math.max(1, +req.query.limit || 24));
      const [rows] = await db.query(`
        SELECT p.id, p.name, p.category, p.mrp, cur.price AS current, cur.store,
               (SELECT ROUND(AVG(pp.price)) FROM price_points pp WHERE pp.product_id = p.id AND pp.recorded_at > CURDATE() - INTERVAL 6 MONTH) AS average,
               (SELECT MIN(pp.price) FROM price_points pp WHERE pp.product_id = p.id) AS lowest
        FROM products p
        JOIN (SELECT o.product_id, o.price, o.store FROM product_offers o
              JOIN (SELECT product_id, MIN(price) AS mp FROM product_offers WHERE in_stock = 1 GROUP BY product_id) m
                ON m.product_id = o.product_id AND m.mp = o.price) cur ON cur.product_id = p.id
        WHERE p.last_checked_at > NOW() - INTERVAL 14 DAY ${cat ? 'AND p.category = ?' : ''}
        GROUP BY p.id`, cat ? [cat] : []);
      const list = rows.map(r => {
        // Prefer "below its usual price" (our tracked average); fall back to "off MRP".
        const vsAvg = r.average && r.current < r.average ? Math.round((1 - r.current / r.average) * 100) : 0;
        const vsMrp = r.mrp && r.current < r.mrp ? Math.round((1 - r.current / r.mrp) * 100) : 0;
        const basis = vsAvg >= 3 ? 'usual' : 'mrp';
        return { ...r, drop: basis === 'usual' ? vsAvg : vsMrp, basis, at_lowest: !!(r.lowest && r.current <= r.lowest * 1.02) };
      });
      // Drops first (biggest first); with ?all=1 the other tracked products follow, cheapest first.
      const drops = list.filter(r => r.drop > 0).sort((a, b) => b.drop - a.drop);
      const rest = req.query.all ? list.filter(r => !(r.drop > 0)).sort((a, b) => a.current - b.current) : [];
      list.length = 0; list.push(...drops, ...rest);
      list.splice(limit);
      res.json({ deals: list, categories: CATEGORIES });
    } catch (e) { next(e); }
  });

  // ---------- Price-drop alerts (members) ----------
  api.post('/watch', requireUser, async (req, res, next) => {
    const productId = +req.body.productId || 0, target = Math.round(+req.body.target || 0);
    if (!productId || target <= 0) return res.status(400).json({ error: 'Enter the price you want to pay.' });
    try {
      const [[n]] = await db.execute('SELECT COUNT(*) AS n FROM watches WHERE user_id = ?', [req.uid]);
      if (n.n >= 50) return res.status(400).json({ error: 'You can track up to 50 products.' });
      await db.execute(`INSERT INTO watches (user_id, product_id, target_price) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE target_price = VALUES(target_price)`, [req.uid, productId, target]);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  api.delete('/watch/:productId', requireUser, async (req, res, next) => {
    try { await db.execute('DELETE FROM watches WHERE user_id = ? AND product_id = ?', [req.uid, +req.params.productId || 0]); res.json({ ok: true }); }
    catch (e) { next(e); }
  });
  api.get('/watchlist', requireUser, async (req, res, next) => {
    try {
      const [rows] = await db.execute(`
        SELECT p.id, p.name, p.category, w.target_price, w.created_at, p.last_checked_at,
               (SELECT MIN(price) FROM product_offers o WHERE o.product_id = p.id AND o.in_stock = 1) AS current
        FROM watches w JOIN products p ON p.id = w.product_id WHERE w.user_id = ? ORDER BY w.created_at DESC`, [req.uid]);
      res.json({ items: rows.map(r => ({ ...r, hit: r.current != null && r.current <= r.target_price })) });
    } catch (e) { next(e); }
  });

  // ---------- Background work: re-check tracked products daily, and add the popular catalog ----------
  // Both share one AI quota with shoppers' own searches, so they pause for a while after a rate-limit error.
  let running = false, pauseUntil = 0;
  const limited = e => e && (e.status === 429 || /quota|rate limit/i.test(e.message || ''));
  async function refreshDue(max) {
    if (running || !aiReady() || Date.now() < pauseUntil) return;
    running = true;
    try {
      const [rows] = await db.query(`
        SELECT p.id, p.name, (SELECT COUNT(*) FROM watches w WHERE w.product_id = p.id) AS watchers
        FROM products p
        WHERE (p.last_checked_at IS NULL OR p.last_checked_at < NOW() - INTERVAL 20 HOUR)
          AND (EXISTS (SELECT 1 FROM watches w WHERE w.product_id = p.id) OR p.last_checked_at > NOW() - INTERVAL 30 DAY)
        ORDER BY watchers DESC, p.last_checked_at ASC LIMIT ?`, [max]);
      for (const r of rows) {
        try { await lookupAndSave(r.name, null); await fixCategories(); }
        catch (e) {
          console.error('refresh failed for', r.id, e.message);
          if (limited(e)) { pauseUntil = Date.now() + 30 * 60 * 1000; break; }
          await db.execute('UPDATE products SET last_checked_at = NOW() WHERE id = ?', [r.id]); // try again tomorrow
        }
      }
    } finally { running = false; }
  }

  // One product from each category in turn, so every category fills up early.
  const CATALOG = require('./catalog');
  const catalogOrder = (() => {
    const lists = Object.entries(CATALOG).map(([cat, names]) => names.map(n => [n, cat])), out = [];
    for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
    return out;
  })();
  async function seedCatalog(max) {
    if (running || !aiReady() || Date.now() < pauseUntil) return;
    running = true;
    try {
      const [done] = await db.query(`SELECT name FROM catalog_seed WHERE status = 'ok'
        OR (status = 'missing' AND tried_at > NOW() - INTERVAL 3 DAY) OR (status = 'error' AND tried_at > NOW() - INTERVAL 2 HOUR)`);
      const skip = new Set(done.map(r => r.name));
      const todo = catalogOrder.filter(([n]) => !skip.has(n)).slice(0, max);
      let checked = 0;
      for (const [name, cat] of todo) {
        checked++;
        let status = 'ok', id = null;
        try {
          id = await lookupAndSave(name, null);
          await db.execute(`UPDATE products SET category = ? WHERE id = ?`, [cat, id]);
        } catch (e) {
          status = e.code === 'not_found' || e.code === 'not_electronics' ? 'missing' : 'error';
          console.error('catalog add failed:', name, '-', e.message);
          if (limited(e)) pauseUntil = Date.now() + 30 * 60 * 1000;
        }
        await db.execute(`INSERT INTO catalog_seed (name, category, product_id, status, tried_at) VALUES (?, ?, ?, ?, NOW())
          ON DUPLICATE KEY UPDATE product_id = VALUES(product_id), status = VALUES(status), tried_at = NOW()`, [name, cat, id, status]);
        if (Date.now() < pauseUntil) break;
      }
      if (checked) console.log('catalog:', checked, 'checked,', catalogOrder.length - skip.size - checked, 'left');
    } finally { running = false; }
  }

  const perRun = +(process.env.TRACKER_REFRESH_PER_RUN || 2);
  const seedPerRun = +(process.env.CATALOG_PER_RUN || 2);
  const every = m => m * 60 * 1000;
  setTimeout(() => seedCatalog(seedPerRun).catch(() => {}), 45 * 1000).unref();
  setInterval(() => seedCatalog(seedPerRun).catch(() => {}), every(+(process.env.CATALOG_EVERY_MIN || 6))).unref();
  setInterval(() => refreshDue(perRun).catch(() => {}), every(+(process.env.TRACKER_EVERY_MIN || 20))).unref();

  return { setupTrackerTables, refreshDue, seedCatalog, urlKeys, CATEGORIES };
};
