# Build Road242, my marathon food and training tracker

The app is called **Road242**, read as "road to 42", for the 42 km of a marathon. Use that name in the interface, and `road242` for the repo, the Docker service and the PWA.

You are a senior full-stack engineer. Build me a mobile-first web app that tracks what I eat from photos and adjusts the rest of my day around my marathon training. It is only for me for now, so keep it simple.

Build it in the phases below, starting with phase 1. Make sensible choices without asking me, and list your assumptions at the end of each phase. Ask me only if something blocks you.

## About me

- My sex, birth date and starting weight are in `.env`, not here. Ask for my height on first run.
- Timezone Asia/Kolkata, metric units.
- New runner. Watch for leg pain after runs.
- More about me, such as my routine, is in the comments in `.env`.

## My goal

Finish a full marathon on about 29 August 2027 (date assumed, no race booked). Finishing healthy matters more than time.

Milestones:
- 2027-01-30: Timed 5K
- 2027-02-20: Timed 10K
- 2027-03-05: Long 23K, run-walk
- 2027-05-22: Half marathon distance
- 2027-05-29: 23K, mostly running
- 2027-07-24: Longest training run, 30K
- 2027-08-29: Full marathon

## Food

Targets, all editable in settings:
- Protein: 105 to 120 g a day.
- Calories and carbs: calculate from my height, weight and that day's training. Give more carbs on long-run days and the day before. Never suggest a crash diet or a large deficit.
- During runs over 75 to 90 minutes: 30 to 50 g of carbs an hour, plus water with ORS.

My normal day:

| When | What | Protein, about |
|---|---|---|
| After waking | Black coffee, 40 g oats or muesli, 250 ml milk, banana | 14 g |
| Lunch | PG rice meal (dal rice, kadhi rice or biryani), double dal, 200 g curd | 25 g |
| 30 to 60 min before run | Banana, black coffee, 1 spoon honey | 1 g |
| Within 1 hour after run | 250 ml milk with 1 scoop whey (with breakfast on rest days) | 32 g |
| Dinner, normal days | Roti, sabzi, 50 g dry soya chunks | 35 g |
| Dinner, Wednesday and Sunday | Roti with chicken, egg or paneer | 30 to 35 g |

Preferences:
- I eat eggs, chicken and paneer. No allergies.
- I don't want peanut butter or sattu, and I don't snack between meals. Never suggest these.
- PG breakfast can be bread, puri bhaji, poha, chowmin or paratha.

## What the app does

### 1. Log a meal from a photo
- I take or upload a photo, with an optional note such as "office lunch, ate half".
- A vision model returns each food item, estimated portion, calories, protein, carbs, fat and a confidence level. It must know Indian food: dal, kadhi, sabzi, roti, poha, biryani, thali.
- I can correct items and portions before saving, and the totals update at once. Log only what I confirm.
- Show estimates as estimates. When confidence is low, ask one short question, such as "How many rotis?"
- Also support typing a meal, repeating a recent meal and one-tap logging of my usual meals.

### 2. Shift the day when plans change
This is the main reason I want the app.
- After each meal, or when I tap "I'm in the office" or "I skipped a meal", recalculate what is left for the day.
- Suggest what to eat at my remaining usual meal times, using food I can really get in a PG or office. Example: "Office lunch had 12 g of protein, so add 2 boiled eggs or extra paneer at dinner."
- Change portions or swap items in existing meals. Don't add snacks.
- If the run moves, move the pre-run and post-run food with it.
- If I fall short, don't punish me the next day. Just go back to the normal routine.

### 3. Today screen
- Today's run and strength session from my plan, days left to the marathon and the next milestone.
- Protein first, then calories, carbs and fat: eaten, target and left.
- The next meal suggestion and a large button to add a photo.

### 4. Training plan
- Load the 35-week plan below as seed data. I can mark a session done, moved or skipped, and edit it.
- After a run I can log distance, time, effort from 1 to 10, and leg pain from 0 to 10.
- If I log leg pain of 3 or more, tell me to skip the next hard session. If it lasts more than a few days, or is sharp or swollen, tell me to see a physio. Don't diagnose.
- From 4 January 2027, never shorten a run below 5 km. To ease a week, drop a run instead.
- If I miss a week, repeat the last week I finished instead of jumping ahead.
- Tuesday is Strength A and Thursday is Strength B, as listed below. I use a backpack as weight.

### 5. Weekly review
- Average protein, days on target, km planned against km done, strength sessions done, weight trend and leg pain trend.
- End with one or two practical changes for next week, in plain language.

## Tech

- One Next.js app in TypeScript with the App Router, for both the pages and the backend. No separate API server. Use the current stable version and check its docs.
- Installable PWA. Design for a phone at 390 px first. Support light and dark mode.
- Database: SQLite with an ORM and migrations, easy to move to Postgres. Keep the database file and photos in a Docker volume, not in the build or `public` folder. Serve photos only to me when logged in.
- Work out "today" in Asia/Kolkata on the server, whatever timezone the container uses.
- Runs on my homelab with one `docker compose up`, using the Next.js standalone build. Include a `.env.example`, a health check and a simple backup script for the database and photos.
- Camera capture needs HTTPS on a phone, so explain how to put it behind my reverse proxy.
- AI: call the vision model from server code only (route handlers or server actions), with the key in an environment variable that never starts with `NEXT_PUBLIC_`. Put the provider behind one small interface and make the model name configurable. Check the provider's current docs for the latest vision model and for structured output. Validate every response against a schema, and retry once if it's invalid.
- Do the arithmetic in code, never in the model. The model identifies food and words the suggestions. Code calculates totals, targets and what is left.
- Keep a small local table of my usual foods with nutrition per portion. Use it before asking the model, and let my corrections update it.
- Resize photos before upload and strip their location data.
- One login for me. Put `user_id` on every table so more users can be added later, but don't build sign-up or sharing now.
- My health data stays on my server, except for the photo and text sent to the AI provider.

## Phases

1. Photo and text logging, corrections, daily totals and the Today screen with the seeded plan.
2. Shifting the day, usual meals and run-time changes.
3. Session logging, leg pain checks and the weekly review.
4. Strava import, only if I ask. Check Strava's current API terms first, including whether its data may be sent to an AI model.

For each phase, give me complete working code, tests for the calculations and the day-shifting rules, and the exact commands to run it.

## Phase 1 is done when

- I can photograph a thali on my phone, fix a wrong portion and see correct totals in under 30 seconds, not counting AI wait time.
- The Today screen shows the right session for the date in Asia/Kolkata. 28 December 2026 is an easy 4 km.
- If the AI call fails, my photo and note are kept and I can retry or type the meal.
- Everything still works after a container restart.

## Strength sessions

2 sets of each for the first two weeks, then 3. Rest a minute between sets.

- **Strength A:** split squat 8 to 12 each leg, single-leg deadlift with backpack 8 to 10 each leg, straight-knee calf raise 12 to 15, push-up 8 to 15, side plank 20 to 40 seconds each side.
- **Strength B:** step-up 8 to 12 each leg, single-leg glute bridge 10 to 12 each leg, bent-knee calf raise 12 to 15, backpack row 10 to 12 each arm, plank 30 to 60 seconds.

## My 35-week plan

Easy runs are 8:45 to 9:30 per km. Long runs are 9:30 to 10:30 per km with walk breaks if needed. The km column counts running only, including the 23K and the marathon.

| Week starting | Focus | Mon | Tue | Wed | Thu | Fri | Sat | Sun | km |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-28 | Ease back in | Easy 4 km | Strength A | Easy 4 km | Strength B | Rest | Easy 4 km | Rest or walk | 12 |
| 2027-01-04 | Ease back in | Easy 5 km | Strength A | Easy 5 km | Strength B | Rest | Long easy 6 km | Rest or walk | 16 |
| 2027-01-11 | Base | Easy 5 km | Strength A | Easy 5.5 km | Strength B | Rest | Long easy 6.5 km | Rest or walk | 17 |
| 2027-01-18 | Base | Easy 5 km | Strength A | Intervals 6×400 m (5 km total) | Easy 5 km, then Strength B | Rest | Long easy 7 km | Rest or walk | 22 |
| 2027-01-25 | Lighter + timed 5K | Easy 5 km | Strength A | Easy 5 km + 4 strides | Rest | Rest | Timed 5K (7.5 km with warm-up and cool-down) | Rest or walk | 17.5 |
| 2027-02-01 | Build to 10K | Easy 5 km | Strength A | Tempo 2×1.5 km (5.5 km total) | Easy 5 km, then Strength B | Rest | Long easy 8.2 km | Easy walk 4 km | 23.7 |
| 2027-02-08 | Build to 10K | Easy 5.5 km | Strength A | Intervals 6×400 m (6 km total) | Easy 5 km, then Strength B | Rest | Long easy 9 km | Easy walk 5 km | 25.5 |
| 2027-02-15 | Timed 10K | Easy 5 km | Strength A | Easy 5 km + 4 strides | Rest | Rest | Timed 10K (warm up by walking) | Easy walk 6 km | 20 |
| 2027-02-22 | Lighter | Easy 5 km | Strength A | Easy 5 km | Rest | Rest | Easy 8 km, run-walk practice | Rest or walk | 18 |
| 2027-03-01 | 23K week | Easy 5 km | Rest | Rest | Rest | Long 23K, easy run-walk (about 4 hours) | Rest | Rest | 28 |
| 2027-03-08 | Recover | Rest | Rest or walk | Rest or easy walk | Rest | Rest | Easy 5 km | Rest or walk | 5 |
| 2027-03-15 | Easy rebuild | Easy 5 km | Strength A (light) | Easy 5 km | Rest | Rest | Long easy 10 km | Rest or walk | 20 |
| 2027-03-22 | Build to half | Easy 5 km | Strength A | Easy 6 km + 4 strides | Easy 5 km, then Strength B | Rest | Long easy 12 km | Rest or walk | 28 |
| 2027-03-29 | Build to half | Easy 6 km | Strength A | Tempo 2×2 km (6.5 km total) | Easy 5 km, then Strength B | Rest | Long easy 13.2 km | Rest or walk | 30.7 |
| 2027-04-05 | Build to half | Easy 6 km | Strength A | Intervals 5×800 m (7 km total) | Easy 6 km, then Strength B | Rest | Long easy 14.5 km | Rest or walk | 33.5 |
| 2027-04-12 | Build to half | Easy 6.5 km | Strength A | Tempo 3×1.5 km (7 km total) | Easy 6 km, then Strength B | Rest | Long easy 16 km | Rest or walk | 35.5 |
| 2027-04-19 | Lighter | Easy 5 km | Strength A | Easy 6 km | Easy 5 km | Rest | Long easy 12 km | Rest or walk | 28 |
| 2027-04-26 | Build to half | Easy 6.5 km | Strength A | Tempo 2×2 km (7.5 km total) | Easy 6 km, then Strength B | Rest | Long easy 17.5 km | Rest or walk | 37.5 |
| 2027-05-03 | Build to half | Easy 6.5 km | Strength A | Tempo 3×2 km (8 km total) | Easy 6.5 km, then Strength B | Rest | Long easy 19 km | Rest or walk | 40 |
| 2027-05-10 | Lighter | Easy 5 km | Strength A | Easy 6.5 km | Easy 5 km | Rest | Long easy 14 km | Rest or walk | 30.5 |
| 2027-05-17 | Half marathon | Easy 6.5 km | Strength A | Easy 8 km + 4 strides | Easy 5 km, then Strength B | Rest | Half marathon distance, easy, 21 km | Rest or walk | 40.5 |
| 2027-05-24 | Past the half | Easy 6.5 km | Strength A | Easy 7.5 km | Easy 6 km, then Strength B | Rest | Long easy 23 km | Rest or walk | 43 |
| 2027-05-31 | Lighter | Easy 5 km | Strength A | Easy 6 km | Easy 5 km | Rest | Long easy 16 km | Rest or walk | 32 |
| 2027-06-07 | Marathon block | Easy 7 km | Strength A | Tempo 3×2 km (8 km total) | Easy 6.5 km | Rest | Long easy 25 km | Rest or walk | 46.5 |
| 2027-06-14 | Shorter long run | Easy 6 km | Strength A | Easy 8 km | Easy 6 km | Rest | Long easy 18 km | Rest or walk | 38 |
| 2027-06-21 | Marathon block | Easy 7 km | Strength A | Marathon pace 5 km (8 km total) | Easy 6 km | Rest | Long easy 27.5 km | Rest or walk | 48.5 |
| 2027-06-28 | Shorter long run | Easy 6 km | Strength A | Easy 7 km | Easy 6 km | Rest | Long easy 18 km | Rest or walk | 37 |
| 2027-07-05 | Marathon block | Easy 7 km | Strength A | Marathon pace 5 km (8 km total) | Easy 6 km | Rest | Long easy 29 km | Rest or walk | 50 |
| 2027-07-12 | Shorter long run | Easy 6 km | Strength A | Easy 8 km | Easy 6 km | Rest | Long easy 20 km | Rest or walk | 40 |
| 2027-07-19 | Peak week | Easy 7 km | Strength A | Marathon pace 5 km (8 km total) | Easy 6 km | Rest | Longest run, 30 km (stop at 5 hours) | Rest or walk | 51 |
| 2027-07-26 | Recover | Easy 6 km | Strength A | Easy 7 km | Easy 6 km | Rest | Long easy 18 km | Rest or walk | 37 |
| 2027-08-02 | Last big week | Easy 7 km | Strength A | Marathon pace 5 km (8 km total) | Easy 6 km | Rest | Long easy 24 km | Rest or walk | 45 |
| 2027-08-09 | Taper | Easy 6 km | Strength A (light) | Marathon pace 3 km (7 km total) | Easy 5 km | Rest | Long easy 16 km | Rest or walk | 34 |
| 2027-08-16 | Taper | Easy 5 km | Rest or walk | Easy 6 km + 4 strides | Rest | Rest | Easy 10 km | Rest or walk | 21 |
| 2027-08-23 | Race week | Easy 5 km | Rest | Easy 5 km + 4 strides | Rest | Rest | Rest or 15 min walk | Marathon, 42.2 km | 52.2 |
