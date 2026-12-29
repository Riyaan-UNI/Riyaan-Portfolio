# P M Riyaan — Portfolio

Astro portfolio for projects, notes, interactive experiments, and contact. The site combines server-rendered pages with React and Three.js experiences.

**Live website:** [https://riyaan-portfolio.vercel.app](https://riyaan-portfolio.vercel.app)

## Stack

- Astro 7 with the Node standalone adapter
- React 19, TypeScript, and Three.js
- MDX for long-form notes
- SQLite for contact messages and the interactive notes feed
- Rapier and Matter.js for physics experiments; MediaPipe for optional in-browser camera input

## Routes

- `/` — portfolio homepage, project showcase, and interactive hero
- `/projects/` and `/projects/:slug/` — project index and case studies
- `/notes/` and `/notes/:slug/` — live notes feed and long-form notes
- `/lab/` — optional interactive experiments
- `/resume/` — printable résumé
- `/contact/` — contact form

## Requirements

- Node.js 22 or newer
- npm

## Run locally

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

The app uses `data/portfolio.db` by default and creates it on startup. Database files and `.env` files are ignored by Git. Contact submissions are saved to SQLite; the contact form does not send email.

Useful environment variables:

| Variable | Purpose |
| --- | --- |
| `GITHUB_USERNAME` | Public profile used by the GitHub repositories API route |
| `PORTFOLIO_DB_PATH` | Optional absolute path for the SQLite database |
| `NOTES_ADMIN_PASSWORD` | Optional notes administrator password |
| `NOTES_SESSION_SECRET` | Optional secret used to sign notes administrator sessions; use a long random value in production |
| `NOTES_UPLOADS_DIR` | Optional persistent directory for notes image uploads |

Keep production secrets and database files out of version control. Use persistent storage for the SQLite database and uploads when deploying.

## Checks and production

```powershell
npm run check
npm test
npm run build
npm run preview
```

Run the production server with `npm start`. The Node adapter is configured in `astro.config.mjs`.

## Content and configuration

- Update name, navigation, and profile links in `src/config/site.ts`.
- Edit project data in `src/data/projects.ts` and project pages under `src/pages/projects/`.
- Add long-form notes under `src/content/notes/`.
- API handlers live under `src/pages/api/`.
- Review résumé content before publishing; do not add unverified personal details.

## Deployment

The live site is deployed at [riyaan-portfolio.vercel.app](https://riyaan-portfolio.vercel.app). Vercel production follows the `vercel-deploy` branch. This `main` branch preserves the original Node-adapter website as a rollback point. Push website changes to `vercel-deploy`; to roll back, choose a previous Ready deployment in Vercel or switch Production branch tracking to `main`.

This original branch runs the Node server and uses local SQLite. The production deployment on `vercel-deploy` uses Turso Cloud and Vercel Blob for persistent storage. Keep production secrets and database files out of version control.

GitHub Pages is a static file host and cannot run this project's Astro Node server, SQLite database, or server API routes. Publishing the current app to Pages would leave those features unavailable. Keep the Node deployment for a complete site, or create a separate static edition before switching the production host to GitHub Pages.

## Privacy

- Contact messages and interactive notes are stored in SQLite.
- Camera access is optional and begins only after the visitor enables it; camera frames are processed in the browser.
- `/api/github` reads a configured public GitHub profile and caches the response briefly.
