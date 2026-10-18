# SOrange production topology

Last observed: 2026-08-04. Treat operational state as mutable and verify it on every run.

## Endpoints and paths

- Production URL: `https://www.sorange.cn/`
- Alternate hostname: `https://sorange.cn/`
- SSH host: `121.41.51.134`
- SSH user: `root`
- Server repository: `/root/app/super-orange-web`
- Next.js website source: `/root/app/super-orange-web/frontend-next`
- Next.js export: `/root/app/super-orange-web/frontend-next/out`
- Live static root: `/root/app/super-orange-web/frontend/dist`
- Static backups: `/root/backups/sorange-frontend/<UTC timestamp>`

Do not put the SSH password in this Skill. Use interactive authentication or a securely configured SSH key.

## Runtime layout

Docker Compose runs:

- `web`: FastAPI/uvicorn backend, internally on port 8000;
- `nginx`: public ports 80 and 443.

The Nginx container mounts `./frontend/dist` read-only at `/usr/share/nginx/html`. Static frontend publication therefore becomes live without restarting Nginx or the backend. Still run `docker compose exec -T nginx nginx -t` after publication.

The Next.js configuration uses `output: "export"`. The public site is built for the root path with `NEXT_PUBLIC_BASE_PATH` unset. `/agent` redirects to `/`; do not build the current root website with `/agent` as its base path.

The live static root also contains legacy Vite assets and routes such as `/admin`. Do not replace `frontend/dist` with a global `rsync --delete`. Clean only Next-owned paths such as `_next`, `workbuddy-assets`, and `space-scroll`, then merge the rest of the export.

## Known repository state and authentication caveats

At the last observation, the server intentionally had local production configuration changes:

- tracked modification: `backend/.env`;
- untracked backup: `backend/.env.backup-20260701135810`.

Never stage, overwrite, display, or remove these files.

The GitHub remote is `git@github.com:bannyxu/super-orange-web.git`. On 2026-08-03, fetch/`ls-remote` worked but push failed because the SSH deploy key was marked read-only. Re-test rather than assuming this remains true. Production deployment does not depend on a successful GitHub push, but a release not pushed to GitHub can be overwritten later and must be reported as unpersisted.

## Frontend-only boundary

Use this Skill for public website frontend changes under `frontend-next` and their static deployment. If a request changes the backend, database schema, secrets, Docker image, Nginx routing, or certificates, stop using the frontend-only script and plan the broader deployment separately. Read the repository deployment documentation and require proportionate validation before mutating those systems.
