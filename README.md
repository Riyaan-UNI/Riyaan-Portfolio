# Riyaan's Portfolio

An Astro 7 server-rendered portfolio with an editorial, branching project index,
typed MDX notes, isolated React experiments, and a SQLite-backed contact inbox.

## Requirements

- Node.js 22.23.4 or newer (Astro 7's minimum)
- npm

## Local development

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

The local server stores contact messages in `data/portfolio.db`. Keep that file
private and out of version control. The contact form stores submissions; it does
not send email. For a deployed portfolio, mount a persistent private volume and
set `PORTFOLIO_DB_PATH` to its absolute path. Back up the database securely.

Set `GITHUB_USERNAME` to the public GitHub account used by `/api/github`.

## Content

- Edit identity, navigation, and repository links in `src/config/site.ts`.
- Update the sample project data in `src/data/projects.ts`.
- Add Markdown or MDX field notes under `src/content/notes/`.
- The depth study uses `public/images/study-photo.jpg` by pixellaphoto
  ([source](https://www.flickr.com/photos/137643065@N06/23697457474)), marked
  CC0 1.0 ([license](https://creativecommons.org/publicdomain/zero/1.0/)).
  `public/images/study-photo-depth.svg` is a hand-authored, image-aligned
  grayscale depth approximation for the local parallax effect.
- Review `public/resume.txt` and `/resume/` before sharing; education details are
  intentionally not invented.
- Replace the sample project descriptions with verified project details.

## Commands

```powershell
npm run check
npm test
npm run build
npm run preview
```

Production runs as a Node server with `npm start`. The lab is optional: Rapier
and Three.js hydrate only when visible, and the camera flow downloads its local
MediaPipe model only after the visitor explicitly enables camera mode.

## Privacy and deployment

- Contact submissions are stored in the private SQLite database.
- The computer-vision demo asks for camera permission only after a click. Frames
  are processed in the browser and are not uploaded.
- `/api/github` proxies one configured public profile, validates the username,
  and caches results briefly.
- Rate limiting is in-memory and per server process. Use a shared edge limiter
  if running multiple server instances.
- Configure HTTPS before enabling camera access in production; browsers restrict
  camera access to secure contexts.
