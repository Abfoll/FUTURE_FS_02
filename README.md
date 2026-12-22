# LeadLoop CRM

A lightweight CRM for growing sales teams and small businesses. It captures leads from website contact forms and helps you track them from first contact to closed deal.

## Features
- **Landing page:** hero, features, use cases, pricing with a monthly/annual toggle, FAQ and animated promo banner
- **Sign up / log in pages** (front-end demo)
- **Dashboard:** pipeline value, open deals, win rate, tasks due today, and a value-by-stage chart
- **Deal pipeline:** drag-and-drop Kanban board (Lead, Qualified, Proposal, Negotiation, Won)
- **Contacts:** searchable table with a detail drawer for notes, follow-up tasks, status and stage updates
- **Tasks and reports:** reminders, stage conversion and revenue by owner
- **Lead management backend:** website contact form endpoint, lead status updates (new, contacted, converted), notes with follow-up dates and protected admin access

## Tech stack
| Layer | Technology |
|---|---|
| Frontend | React (Vite) and a plain HTML/CSS/JS demo |
| Backend | Node.js, Express |
| Database | MySQL |
| Auth | JWT (admin login) |

## Project structure
```
mini-crm/     React + Express + MySQL application
  backend/    API, schema.sql, .env.example
  frontend/   React dashboard and contact form
leadloop/     Standalone front-end demo (index.html, styles.css, app.js)
```

## Getting started

### Full-stack app (Node 20+, MySQL 8)
1. Create the database: `mysql -u root -p < mini-crm/backend/schema.sql`
2. Backend: `cd mini-crm/backend`, copy `.env.example` to `.env` and fill it in, then `npm install` and `npm run dev`
3. Frontend: `cd mini-crm/frontend`, then `npm install` and `npm run dev`
4. Open `http://localhost:5173` for the dashboard and `http://localhost:5173/contact` for the contact form

### Front-end demo
Open `leadloop/index.html` in a browser. Click "Continue with demo account" to explore. Data is saved in your browser only.

## API
| Method | Path | Login required |
|---|---|---|
| POST | /api/login | No |
| POST | /api/leads | No |
| GET | /api/leads | Yes |
| PATCH, DELETE | /api/leads/:id | Yes |
| GET, POST | /api/leads/:id/notes | Yes |

## Notes and limitations
- The LeadLoop demo uses a mock login (passwords are not checked) and stores data in the browser. It is not secure.
- The demo is not yet connected to the Express and MySQL backend.
- Pricing, FAQ content, integrations and the demo-request form are placeholders.

## Roadmap
- Move the LeadLoop design into the React app and connect it to the API
- Real user accounts with hashed passwords
- Email, calendar and Slack integrations
- Touch-friendly drag and drop, report filters and export

## License
MIT