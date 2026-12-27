# Road242

My single-user food and marathon training tracker. `docs/SPEC.md` is the source of truth. Read it before planning any work, and tell me when something you build has to differ from it.

## Rules that are easy to break

- Build only the phase I asked for. Strava (phase 4) is off until I ask.
- "Today" is always worked out on the server in Asia/Kolkata, through one shared helper. Never use the container's timezone or the phone's clock.
- All arithmetic is in plain, tested functions with no database or AI calls inside. The model only identifies food and words suggestions.
- Only server code calls the AI provider. It may receive the meal photo, my note or typed meal, and the food gap and food options for a suggestion. It must never receive weight, height, birth date, leg pain or training logs.
- Nothing counts towards my totals until I confirm it.
- Never suggest snacks, peanut butter, sattu, a crash diet or a large deficit. Enforce this in code, not only in the prompt to the model.
- Never commit `.env`, the database or photos. My sex, birth date and weight belong in `.env`; tests and examples use a made-up person.
- Every table has `user_id`, and every query filters by it.
- Change the database only through migrations. My real data is in it from phase 1 onwards.

## Done means

Typecheck, lint, tests and the production build pass, and you have used the feature in the running app at 390 px wide. Then give me the exact commands to run it, your assumptions, and anything you could not check yourself.

Record lasting decisions in `docs/DECISIONS.md`, one line each. Add the project's commands here once they exist.

## Commands

- `npm run dev`: development server (needs the `AUTH_` and `OWNER_` lines in `.env`; data goes to `./data`)
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`
- `AI_PROVIDER=practice` in `.env`: made-up meal results. Notes containing `test-limit`, `test-limit-day`, `test-timeout`, `test-network`, `test-busy`, `test-invalid` or `test-empty` show each failure
- `npm run plan:generate`: rebuild `src/lib/plan/seed.json` from `docs/SPEC.md`
- `npm run db:generate -- --name <what-changed>`: new migration after editing `src/db/schema.ts`
- `docker compose up -d --build --wait`: build and start the real app
- `sh scripts/backup.sh` and `sh scripts/restore.sh <file>`: run a backup before every update
