# LeadLoop CRM

LeadLoop is a lightweight CRM for growing sales teams. The HTML, CSS, and JavaScript frontend is served by an Express API and stores accounts, leads, notes, tasks, and activity in MySQL.

Open the Express URL, not a static preview or `index.html` directly, so the browser can reach the API.

## Features

- Marketing site with pricing, FAQ, and a working demo-request form
- Account sign-up and login with bcrypt-hashed passwords and an HTTP-only JWT session cookie
- Email-based password reset links using SMTP, with hashed, expiring, single-use tokens
- User-specific contacts and deals, status updates, notes, follow-up tasks, and activity timeline
- Dashboard metrics, pipeline Kanban, tasks, and reports
- Responsive layout; lead data is shared across authenticated sessions through MySQL

## Requirements

- Node.js 20+
- MySQL 8+

## Run locally

1. Create a MySQL database and tables by running `schema.sql` with a MySQL account that can create databases and tables:

   ```sh
   mysql -u root -p < schema.sql
   ```

   Re-run this command after schema updates; the statements use `IF NOT EXISTS`.

2. Copy `.env.example` to `.env`. Set the database connection values and replace `JWT_SECRET` with a long random secret. For example:

   ```sh
   cp .env.example .env
   openssl rand -hex 32
   ```

   Put the generated value in `JWT_SECRET`. Use a database user with access to the `leadloop` database; do not use the example credentials in production.
   If your MySQL server requires TLS, set `DB_SSL_CA` to the path of its trusted CA certificate. Configure `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` to enable password reset emails. Keep SMTP credentials only in `.env`.
   Use port `587` with `SMTP_SECURE=false` for STARTTLS, or port `465` with `SMTP_SECURE=true` for implicit TLS. Restart the server after changing `.env`.

3. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

4. Open <http://localhost:3001>. Create an account to start using the CRM.

The app and API use the same origin. The browser session cookie is HTTP-only and is cleared by logging out. Each account only sees its own CRM records.

## Deploy to Vercel

The frontend and Express API deploy together from this repository; Vercel detects the root `server.js` Express app, and serves files in `public/` through its CDN. No separate frontend or backend project is needed.

1. Push this repository to GitHub and import it in Vercel. Keep the project root at the repository root; Vercel detects the Express app automatically.
2. Connect a hosted MySQL database that accepts secure connections from Vercel. The local Docker database cannot be used by a deployed app. Apply `schema.sql` to the hosted database once.
3. In Vercel **Project Settings → Environment Variables**, configure `NODE_ENV=production`, `JWT_SECRET`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `APP_BASE_URL` using the production deployment URL or custom domain. For a database CA certificate, set `DB_SSL_CA_CONTENT` to the PEM contents; `DB_SSL_CA` is for a local file path.
4. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` if users should be able to reset passwords. Add secrets in Vercel settings, not to Git.
5. Deploy. Pushes to the connected production branch create production deployments; pushes to other branches create previews.

See Vercel’s [Express deployment guide](https://vercel.com/docs/frameworks/backend/express) and [environment variable documentation](https://vercel.com/docs/environment-variables).

## API

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/signup` | Public, rate-limited | Create an account |
| POST | `/api/auth/login` | Public, rate-limited | Start a session |
| POST | `/api/auth/forgot-password` | Public, rate-limited | Request a password-reset email |
| POST | `/api/auth/reset-password` | Public, rate-limited | Set a new password with a one-time token |
| POST | `/api/auth/logout` | Public | Clear the session cookie |
| GET | `/api/auth/me` | Session required | Return the current account |
| GET | `/api/health` | Public | Check API and database connectivity |
| POST | `/api/public/leads` | Public, rate-limited | Save a website/demo inquiry |
| GET, POST | `/api/leads` | Session required | List or create CRM leads |
| PATCH, DELETE | `/api/leads/:id` | Session required | Update or delete a lead |
| GET, POST | `/api/leads/:id/notes` | Session required | Read or add lead notes |
| POST | `/api/leads/:id/tasks` | Session required | Add a follow-up task |
| PATCH | `/api/tasks/:id` | Session required | Update task completion |

## Security notes

- Passwords are hashed with bcrypt; plaintext passwords are never stored.
- Session JWTs are stored in an HTTP-only, same-site cookie, not in browser storage.
- Authentication routes are rate-limited, and all CRM queries are scoped to the signed-in user.
- Login limits count failed attempts; successful sign-ins do not consume the failure allowance.
- Password reset tokens are stored as SHA-256 hashes, expire after 30 minutes, and are single-use.
- Set `NODE_ENV=production` behind HTTPS so session cookies are marked secure.
- This app does not yet include email verification, password reset, billing, or external integrations.
