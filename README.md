# DealMind AI: website with login and signup (MySQL)

Owner: Mohammed Sajid

## What DealMind does (BuyHatke-style, electronics only)

- **Paste a link or type a gadget** (home page or /product): price history chart, lowest / average / highest price, a "buy now or wait" verdict, AI prediction of the next lowest price.
- **Price comparison** across Amazon, Flipkart, Croma, Reliance Digital, Vijay Sales, Tata CLiQ and JioMart. "Buy" opens the exact product page (only links confirmed by the live web search); otherwise "Search" opens that store's search for the exact model.
- **Price-drop alerts** for members (/account): set a target price; tracked products are re-checked every day.
- **Deals feed** (/deals): biggest drops below the usual price, by category.
- **AI chatbot** on the home page for questions.

Price history is built in your MySQL database (tables `products`, `product_offers`, `price_points`, `watches`). Every product someone checks is re-checked automatically about once a day (5 products every 2 hours by default; change with `TRACKER_REFRESH_PER_RUN`). Live prices come from **SearchAPI** (`SEARCHAPI_API_KEY`, from searchapi.io): it reads the real Amazon.in and Flipkart listings, so prices and product links are exact, and the exact model is matched (an iPhone 16 never matches an iPhone 16 Pro or a phone case). Each check uses 2 SearchAPI searches. Without that key, the tracker falls back to the AI (`ANTHROPIC_API_KEY`, then `GROQ_API_KEY`, then `GEMINI_API_KEY`; Groq uses GPT-OSS with live browser search). The "when to buy" forecast uses India's sale calendar plus the product's own price history.

## What's inside

| File | What it does |
|---|---|
| `app.js` | Sign up, log in, AI chatbot (used everywhere) |
| `tracker.js` | Price tracker: link lookup, price history, deals feed, price alerts, daily re-check |
| `public/product.html` | Product page: price history chart, store comparison, track price |
| `public/deals.html` | Deals feed by category |
| `server.js` | Runs the site on your computer or on Railway |
| `netlify/functions/api.js` + `netlify.toml` | Runs the site on Netlify |
| `schema.sql` | Creates the MySQL database and tables |
| `public/index.html` | The DealMind homepage, with Log in and Sign up buttons |
| `public/signup.html` | Sign-up page (name, email, phone, password) |
| `public/login.html` | Log-in page |
| `public/account.html` | "My account" page after logging in |
| `.env.example` | Settings template (database password, secret key) |

## What gets saved in MySQL

- **`users` table:** name, email, phone, the date the account was created and the last login. Passwords are saved only as **bcrypt hashes**, never as plain text, so not even you can read them. That is the safe, standard way.
- **`login_events` table:** every sign up, successful login, failed login and logout, with the time and IP address.

To see them: `mysql -u root -p dealmind -e "SELECT * FROM users; SELECT * FROM login_events;"`

## Run it on your computer

1. Install **Node.js** (nodejs.org, LTS version) and **MySQL 8** (dev.mysql.com, "MySQL Community Server"). During MySQL install, set a root password and remember it.
2. Open a terminal in this folder and create the database:
   ```
   mysql -u root -p < schema.sql
   ```
3. Copy `.env.example` to a new file named `.env` and fill in:
   - `DB_PASSWORD` = your MySQL password
   - `JWT_SECRET` = a long random string. Make one with:
     `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
4. Install and start:
   ```
   npm install
   npm start
   ```
5. Open **http://localhost:3000**, then click **Sign up**.

## Put it online on Netlify (free) — dealmind.netlify.app

Netlify hosts the website and the login code. The MySQL database lives on **Aiven** (free plan).

### A. Free MySQL database on Aiven
1. Go to **aiven.io** → sign up (Google or GitHub is fine).
2. **Create service** → **MySQL** → choose the **Free** plan → pick a region close to you (e.g. a Mumbai/Singapore region if offered) → **Create**.
3. Wait until it says **Running**. On the service's **Overview**, copy the **Service URI**. It looks like
   `mysql://avnadmin:PASSWORD@mysql-xxxx.aivencloud.com:12345/defaultdb?ssl-mode=REQUIRED`

### B. Website on Netlify
1. Go to **netlify.com** → **Sign up with GitHub**.
2. **Add new site** → **Import an existing project** → **GitHub** → pick **Prototype-Model**.
3. The build settings fill in by themselves from `netlify.toml`. Before deploying, open **Environment variables** and add:
   - `DATABASE_URL` = the Aiven Service URI you copied
   - `JWT_SECRET` = a long random string, at least 32 characters
4. Click **Deploy**.
5. **Site configuration** → **Change site name** → type **dealmind**. If it's free, your site is **https://dealmind.netlify.app**.

The tables are created automatically on the first sign up. No SQL needed.

## Or: put it online on Railway (about $5/month, website + database in one place)

1. Go to **railway.app** → **Login with GitHub**.
2. **New Project** → **Deploy from GitHub repo** → pick **Prototype-Model**.
3. In the project, click **+ Create** (or **New**) → **Database** → **MySQL**.
4. Click your website service (Prototype-Model) → **Variables** → add:
   - `JWT_SECRET` = a long random string (at least 32 characters)
   - **Add Reference** → choose the MySQL service and add `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`
5. Website service → **Settings** → **Networking** → **Generate Domain**. Edit the name to **dealmind** if it's free → your site is at `https://dealmind.up.railway.app`.

The tables are created automatically the first time the site starts. No SQL needed.

## Security built in

- Passwords hashed with bcrypt (12 rounds)
- Login cookie is httpOnly (scripts can't steal it) and lasts 7 days
- Max 10 login/signup attempts per 15 minutes per IP, to stop password guessing
- All database queries are parameterized (safe from SQL injection)
- Never commit your `.env` file to GitHub

## AI chatbot (live answers)

Use either Google Gemini (`GEMINI_API_KEY`, from Google AI Studio; model set by `GEMINI_MODEL`, default gemini-2.5-flash, with Google Search) or Claude (`ANTHROPIC_API_KEY`). If both are set, Claude is used.

Add the key to the server's environment variables (Hostinger: Websites → trydealmind.store → Node.js → Environment variables). The chatbot then searches the web live for prices, EMI and card offers. Visitors get 5 free questions a day, logged-in members 50 (change with `AI_DAILY_LIMIT_GUEST` / `AI_DAILY_LIMIT_MEMBER`). Each question costs a little on your Anthropic account (tokens plus up to 6 web searches at $10 per 1,000 searches), so set a monthly spend limit in the Anthropic console.

## Old note on the AI chatbot

On your own server, the chatbot runs in demo mode (sample prices) because live AI answers come from Claude's artifact viewer. To make it live for every visitor, add an AI API key and a `/api/ask` route on this server.

## Product catalog

`catalog.js` lists about 186 popular electronics in all 13 categories (Apple, Samsung, Vivo, Redmi, OnePlus, Pixel and more phones; laptops; TVs; and so on). The server adds them on its own in the background: 2 products every 6 minutes (`CATALOG_PER_RUN`, `CATALOG_EVERY_MIN`), one category at a time in turn, and re-checks every tracked product about once a day (`TRACKER_REFRESH_PER_RUN`, `TRACKER_EVERY_MIN`). When the AI says it is rate-limited, background work pauses for 30 minutes so shoppers' own searches keep working.
