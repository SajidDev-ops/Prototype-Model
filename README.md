# DealMind AI: website with login and signup (MySQL)

Owner: Mohammed Sajid

## What's inside

| File | What it does |
|---|---|
| `server.js` | The server: shows the website and handles sign up, log in and log out |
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

## Put it online on Railway (about 10 minutes)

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

## Note on the AI chatbot

On your own server, the chatbot runs in demo mode (sample prices) because live AI answers come from Claude's artifact viewer. To make it live for every visitor, add an AI API key and a `/api/ask` route on this server.
