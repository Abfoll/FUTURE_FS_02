# LeadLoop CRM

LeadLoop is a lightweight CRM for growing sales teams. The HTML, CSS, and JavaScript frontend is served by an Express API and stores accounts, leads, notes, tasks, and activity in Neon Postgres.

Open the Express URL, not a static preview or `index.html` directly, so the browser can reach the API.

## Features

- Marketing site with pricing, FAQ, and a working demo-request form
- Account sign-up and login with bcrypt-hashed passwords and an HTTP-only JWT session cookie
- Email-based password reset links using SMTP, with hashed, expiring, single-use tokens
- User-specific contacts and deals, status updates, notes, follow-up tasks, and activity timeline
- Dashboard metrics, pipeline Kanban, tasks, and reports
- Responsive layout; lead data is shared across authenticated sessions through PostgreSQL

## Requirements

- Node.js 20+
- A Neon Postgres project (or another PostgreSQL database)

## Run locally

1. Create a Neon project and copy its pooled PostgreSQL connection string into `DATABASE_URL`. Run `schema.sql` against the project using the Neon SQL Editor or a direct (unpooled) connection:

   ```sh
   psql "$DATABASE_URL_UNPOOLED" -f schema.sql
   ```

   Copy the direct connection string from Neon when using this command. Use the direct connection for schema changes; the pooled `DATABASE_URL` is for the running app.

2. Copy `.env.example` to `.env`. Set `DATABASE_URL` to the pooled connection string and replace `JWT_SECRET` with a long random secret. For example:

   ```sh
   cp .env.example .env
   openssl rand -hex 32
   ```

   Put the generated value in `JWT_SECRET`. Keep database and SMTP credentials out of Git.
   Configure `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` to enable password reset emails.
   Use port `587` with `SMTP_SECURE=false` for STARTTLS, or port `465` with `SMTP_SECURE=true` for implicit TLS. Restart the server after changing `.env`.

3. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

4. Open <http://localhost:3001>. Create an account to start using the CRM.

The app and API use the same origin. The browser session cookie is HTTP-only and is cleared by logging out. Each account only sees its own CRM records.

## Deploy to Vercel

The frontend and Express API deploy together from this repository; Vercel detects the root `server.js` Express app, and serves files in `public/` through its CDN. The API uses Neon Postgres through `node-postgres`. No separate frontend or backend project is needed.

1. Push this repository to GitHub and import it in Vercel. Keep the project root at the repository root; Vercel detects the Express app automatically.
2. Create a Neon Postgres project. Run `schema.sql` once using the Neon SQL Editor or a direct connection.
3. In Vercel **Project Settings → Environment Variables**, configure `NODE_ENV=production`, `DATABASE_URL` (the Neon pooled connection string), `JWT_SECRET`, and `APP_BASE_URL` using `https://futurefs02-theta.vercel.app` or your custom domain.
4. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` if users should be able to reset passwords. Add secrets in Vercel settings, not to Git.
5. Deploy. Pushes to the connected production branch create production deployments; pushes to other branches create previews.

The Neon database starts empty; existing records in a MySQL database are not copied automatically. Use Neon's pooled connection string for the Vercel app and a direct connection for schema changes.

See Vercel’s [Express deployment guide](https://vercel.com/docs/frameworks/backend/express), [environment variable documentation](https://vercel.com/docs/environment-variables), and Neon’s [connection guide](https://neon.com/docs/get-started/connect-neon).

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
- This app does not yet include email verification, billing, or external integrations.
