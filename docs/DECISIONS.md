# Decisions

One line each, newest last. The target formulas have their own section below.

- 2026-12-27: Next.js 16 with the App Router, server actions for changes, and plain CSS. No component or CSS library.
- 2026-12-27: SQLite through better-sqlite3 and stable Drizzle 0.45, not the v1 release candidate. Migrations run in the server's startup hook, before the first request.
- 2026-12-27: TypeScript 6.0 and ESLint 9, because Next's lint config doesn't support TypeScript 7 or ESLint 10 yet.
- 2026-12-27: `src/lib/plan/seed.json` is generated from the spec by `npm run plan:generate`. A test fails if the two differ.
- 2026-12-27: A session is identified by its original date and position. Seeding only inserts missing ones, so later changes to the spec don't reach sessions already in the database.
- 2026-12-27: The password hash (scrypt) lives only in `.env`. Changing it signs out every device.
- 2026-12-27: Login allows 5 tries per address and 30 in total every 15 minutes.
- 2026-12-27: The service worker stores one public offline page and nothing else.
- 2026-12-27: Long-run days are long runs, the two events, the run-walk practice, and any easy or timed run of 10 km or more.
- 2026-12-27: Light strength sessions stay at 2 sets.
- 2026-12-27: Gemini through the official `@google/genai` SDK and its Interactions API, with `gemini-3.8-flash` by default: stable, reads images, free tier, no shutdown date. The SDK's four automatic retries and Google's one-day storage are both switched off.
- 2026-12-27: Google's newer free model, `gemini-helium`, no longer carries the Flash name. To try it, set `GEMINI_MODEL`.
- 2026-12-27: A meal check runs in the background on the server and stores its own result, so closing the app or a proxy timeout can't lose it. It gives up after two attempts of 45 seconds.
- 2026-12-27: "Ate half" is applied in code, in `src/lib/meals/share.ts`. The model reports the full plate and, for single foods, the share eaten. A note about the whole meal always overrides the model.
- 2026-12-27: Foods match my table on the whole name or an alias, never on part of a name. When units differ the numbers are converted by weight, except for foods weighed dry.
- 2026-12-27: Only corrected nutrition changes the foods table. AI estimates I don't touch are never added to it.
- 2026-12-27: A typed meal my foods table fully understands skips the AI.
- 2026-12-27: Meals made between midnight and 3 am default to the day before.
- 2026-12-27: Photos are stored as JPEG, at most 1600 px, with no metadata. The original is not kept.
- 2026-12-27: Checks still running when the server stops are marked as interrupted at the next start, so I can retry at once.
- 2026-12-27: Repeating a meal never changes the foods table unless I type new numbers.
- 2026-12-27: HEIC is converted in the browser with `heic-to`, loaded only when the browser can't read HEIC. The server can't decode it, and says so.
- 2026-12-27: The rest of the day is worked out by one pure function, `planDay` in `src/lib/day/rules.ts`. It starts from my usual meals and only adds to them, so it can't suggest less than usual, and it sees one day only, so nothing carries over.
- 2026-12-27: A meal gets extra food only up to 50 g of protein and 1,000 kcal (1,200 around a long run), with at most two new protein foods and one main dish. My usual or combined meals may be larger by themselves.
- 2026-12-27: On a normal day calories are topped up only to what my usual meals come to, so a day eaten as planned never changes. The gap to the full target is shown, with the rice or roti there is room for. Around long runs the full target is the aim.
- 2026-12-27: Extra protein goes to dinner first. Lunch is whatever the PG or office serves.
- 2026-12-27: Food before a run is 45 minutes before it, and food after it 30 minutes after the estimated finish. A usual meal from an hour before the run to 30 minutes after that food is combined with it.
- 2026-12-27: Breakfast and lunch stay open for two hours, the food after a run for 90 minutes and dinner until 3 am. A meal that isn't logged by then counts as not eaten.
- 2026-12-27: Which meal a logged one was is guessed from its time and size, and can be corrected on Today.
- 2026-12-27: Food lists and usual meals are filled in once. Unlike the foods table, later app versions add nothing to them.
- 2026-12-27: Cancelling or moving a run changes the food only. The training plan itself waits for phase 3.
- 2026-12-27: The AI only rewords an added-protein suggestion: once per suggestion, six a day at most, 8 seconds, no retry. Its text may use only the given foods and amounts and a fixed list of allowed words, or the template stays.
- 2026-12-28: Phase 3 rules are pure functions in `src/lib/training`: `sessions.ts`, `pain.ts`, `repeat.ts` and `review.ts`. Leg pain, weight and logs never go to the AI.
- 2026-12-28: Every session keeps its original version and the day the plan now has it. Sessions a repeat takes out are marked as removed, never deleted, so seeding can't bring them back and I can undo it.
- 2026-12-28: Long runs, for the hard-session rule, are the long-run days defined above, so both events and the 10 km taper run count as hard.
- 2026-12-28: "Skip the next hard session" is about one session per painful spell, unless new pain comes after it. My choice to keep it holds until I log pain on a later day.
- 2026-12-28: Three painful days with only unlogged days between them also mean a physio, if they are at most 7 days apart. The text then says "logged days", not "in a row". A logged pain-free day ends the spell.
- 2026-12-28: A run is finished by logging it, and the leg question is the only answer needed. Two leg entries on one day count as the worse one.
- 2026-12-28: The 5 km floor is for the plan. A log records what I really ran, even if that was shorter.
- 2026-12-28: The 4 km runs of the first week become 5 km if that week is repeated after 4 January.
- 2026-12-28: A repeat is offered from the Monday after a missed week until I train again. It never repeats a week with an event in it.
- 2026-12-28: When weeks move around a fixed event, only rest and walks stay from 2 days before to 7 days after it, and no other hard session in its week. What drops out is listed before I accept.
- 2026-12-28: A booked race moves only the marathon session. The plan page says when the training no longer lines up with it.
- 2026-12-28: Cancelling today's run now also skips it in the plan, and a skipped session no longer counts towards that day's food. This replaces the phase 2 line about cancelling. Moving the time still changes only the food.
- 2026-12-28: "Days on target" are logged days at or above the lower protein target. Today is left out until 3 am, because it isn't over.
- 2026-12-28: The newest logged weight is also the one the food targets use, and changing it in settings adds an entry.
- 2026-12-28: The review calls weight loss fast above 1% in a week, and then suggests more food.
- 2026-12-28: Phase 4 doesn't use Strava's API. Its policy of 1 June 2026 limits storing data to 7 days (6.2) and doesn't make clear whether an app with AI features may use it (5.3). I import one exported activity file at a time instead, so there are no tokens and no connection.
- 2026-12-28: Run files (FIT, TCX, GPX, also gzipped) are read in memory on the server. Only start, end, distance and time are kept, never the file or the route. My own FIT reader is checked against Garmin's SDK, which is a development dependency only.
- 2026-12-28: An import only fills an empty distance or time, and each of the two remembers whether it came from a file or from me. A number I change becomes mine.
- 2026-12-28: Two files whose times overlap are the same run, whatever their format.
- 2026-12-28: FIT and TCX give their own totals. GPX is measured from its points, and gaps over 30 seconds without movement count as pauses.
- 2026-12-28: Removing an import sets the session back to not done only if the import finished it and nothing else is logged.
- 2026-12-28: Nothing that can start an AI call may import the training log or import code. A test checks this, and another compares every AI request with and without an import.
- 2026-12-28: My sex, birth date and starting weight come from `.env`, so they stay out of the repo. The app stops at start if one is missing.
- 2026-12-28: Pushing to main deploys automatically: GitHub Actions builds the image and pushes it to GHCR, and vm03's ghcr-deploy pulls it. The volume `/data` holds the SQLite database.

## How daily targets are worked out

The code is `src/lib/targets/calculate.ts`. The aim is maintenance: eat what the day uses.

1. **Resting energy**, Mifflin-St Jeor for men: `10 × kg + 6.25 × cm - 5 × age + 5` kcal [1].
2. **A day without training** is resting energy × 1.5. FAO/WHO/UNU class 1.40 to 1.69 as a sedentary or light lifestyle, and their worked example comes to 1.53 [2]. Editable in settings.
3. **Training is added on top**, counting only what it uses beyond rest:
   - Running: 1.0 kcal per kg per km. The ACSM running equation on the flat is `VO2 = 0.2 × speed + 3.5` ml/kg/min [3]. Without the resting 3.5 that is 200 ml of oxygen per kg per km, at about 5 kcal a litre.
   - Walking: 0.5 kcal per kg per km, from the ACSM walking equation, `0.1 × speed + 3.5` [3].
   - Strength: 3.5 METs, Compendium code 02054 [4], less 1 for rest. Assumes 40 minutes, or 30 if light.
4. **Protein** is the middle of my range, 105 to 120 g, so 113 g is used in the sum.
5. **Fat** is 28% of calories, or 20% on long-run days and the day before. It never goes under 20%, the bottom of the recommended 20 to 35% [5].
6. **Carbs** take the rest, up to 12 g per kg, the top of the published range [6]. Only the marathon reaches it, and fat then covers the difference.
7. The calorie target shown is the sum of the rounded grams at 4, 4 and 9 kcal, so it always adds up. That moves it by 2 kcal at most.

Rest-day calories can be set by hand, but the code never goes more than 10% under maintenance.

Worked examples for a made-up man of 80 kg, 180 cm and 36 years:

| | Rest day, 3 Jan 2027 | Easy 4 km, 28 Dec 2026 |
|---|---|---|
| Resting | 800 + 1125 - 180 + 5 = 1750 | 1750 |
| × 1.5 | 2625 | 2625 |
| Training | 0 | 4 × 80 = 320 |
| Protein | 113 g | 113 g |
| Fat, 28% | 82 g | 92 g |
| Carbs | 359 g | 416 g |
| Total | 452 + 1436 + 738 = 2626 kcal | 452 + 1664 + 828 = 2944 kcal |

These are population estimates and can be off by 10% or more for one person. My weight trend is the real check.

Sources:
1. Mifflin et al. 1990, Am J Clin Nutr 51:241-247. https://pubmed.ncbi.nlm.nih.gov/2305711/
2. FAO/WHO/UNU, Human energy requirements, 2001, chapter 5, tables 5.1 and 5.3. https://www.fao.org/4/y5686e/y5686e07.htm
3. ACSM metabolic equations. https://www.depts.ttu.edu/ksm/_documents/grad/acsm_comps/6c-23-2013_HFI_Metabolic_Calculations.pdf
4. Compendium of Physical Activities, conditioning exercise. https://pacompendium.com/conditioning-exercise
5. ADA, DC and ACSM, Nutrition and Athletic Performance, 2009.
6. AND, DC and ACSM, Nutrition and Athletic Performance, 2016. doi 10.1016/j.jand.2015.12.006
