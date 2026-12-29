# P M Riyaan — Portfolio

Astro portfolio for projects, notes, interactive experiments, and contact. The site combines server-rendered pages with React and Three.js experiences.

**Live website:** [https://riyaan-portfolio.vercel.app](https://riyaan-portfolio.vercel.app)

## Stack

- Astro 7 with the Vercel serverless adapter
- React 19, TypeScript, and Three.js
- MDX for long-form notes
- Turso/libSQL for contact messages and the interactive notes feed in production; local SQLite in development
- Vercel Blob for note image uploads in production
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

Without Turso variables, local development uses `data/portfolio.db` and creates its schema on first use. Database files and `.env` files are ignored by Git. Contact submissions are saved to the database; the contact form does not send email.

Useful environment variables:

| Variable | Purpose |
| --- | --- |
| `GITHUB_USERNAME` | Public profile used by the GitHub repositories API route |
| `TURSO_DATABASE_URL` | Production Turso database URL, supplied by the Vercel Turso integration |
| `TURSO_AUTH_TOKEN` | Production Turso auth token, supplied by the Vercel Turso integration |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token for production notes images |
| `PORTFOLIO_DB_PATH` | Optional local SQLite file path |
| `NOTES_ADMIN_PASSWORD` | Optional notes administrator password |
| `NOTES_SESSION_SECRET` | Long random secret used to sign notes administrator sessions in production |
| `NOTES_UPLOADS_DIR` | Local upload directory when Vercel Blob is not configured |

Keep production secrets and database files out of version control. Use persistent storage for the SQLite database and uploads when deploying.

## Checks and production

```powershell
npm run check
npm test
npm run build
npm run preview
```

`npm run preview` serves the production build locally. Vercel builds and runs the server-rendered routes through its Astro adapter.

## Content and configuration

- Update name, navigation, and profile links in `src/config/site.ts`.
- Edit project data in `src/data/projects.ts` and project pages under `src/pages/projects/`.
- Add long-form notes under `src/content/notes/`.
- API handlers live under `src/pages/api/`.
- Review résumé content before publishing; do not add unverified personal details.

## Deployment

The live site is deployed on Vercel at [riyaan-portfolio.vercel.app](https://riyaan-portfolio.vercel.app). Production follows the `vercel-deploy` branch; `main` is preserved as the original website and rollback point. Push changes to `vercel-deploy` to deploy them. To roll back, use the previous Ready deployment in Vercel or switch Production branch tracking back to `main`.

The project is connected to Turso Cloud and Vercel Blob. Their integration supplies `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `BLOB_READ_WRITE_TOKEN`. `NOTES_SESSION_SECRET` is stored as a Production secret. Set `GITHUB_USERNAME` only if the repository API should use a different public profile. Do not commit production secrets or database files.

The Turso schema is created automatically the first time the database is used. The contact form and live notes feed require the Turso integration. Note images are stored in Vercel Blob; local development keeps using a SQLite file and the local upload directory.

GitHub Pages is a static file host and cannot run this project's server-rendered routes or APIs. The Vercel Hobby plan is intended for personal, non-commercial use and has usage limits; check current plan limits before deploying.

## Privacy

- Contact messages and interactive notes are stored in SQLite.
- Camera access is optional and begins only after the visitor enables it; camera frames are processed in the browser.
- `/api/github` reads a configured public GitHub profile and caches the response briefly.
