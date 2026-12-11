# Phase 8 findings: cost and feasibility spike

Written 2026-12-06. Two kinds of facts are kept apart on purpose:
- VERIFIED = read on the provider's own page on 2026-12-06 (source given). Prices change, re-check before relying on a number older than a few weeks.
- GUESS or ARITHMETIC = my own reasoning. Marked as such.
- MEASURED = comes from a real run of the spike. **There is no measured number in this file yet.** The sandbox I work in has no network and the Anthropic account has no credit, so nothing was run against a model.

## 1. Models and prices (VERIFIED, https://platform.claude.com/docs/en/about-claude/pricing)

USD per million tokens (MTok).

| Model | API id | Input | Output | Cache write (5 min) | Cache hit |
|---|---|---|---|---|---|
| Claude Fable 5.2 | claude-fable-5-2 | 8 | 40 | 10 | 0.20 |
| Claude Opus 5.5 | claude-opus-5-5 | 4 | 20 | 5 | 0.20 |
| Claude Sonnet 5.5 | claude-sonnet-5-5 | 2 | 10 | 2.50 | 0.10 |
| Claude Haiku 5.5 | claude-haiku-5-5 | 0.10 (0.50 over 100,000 prompt tokens) | 0.50 (2.50 over) | 0.125 | 0.01 |
| Claude Fable 5.1 (what models.ts runs today) | claude-fable-5-1 | 10 | 50 | 12.50 | 0.25 |

Other verified facts:
- Batch API is 50 percent cheaper but asynchronous, so it does not fit interactive builds (it could fit a background "rebuild" later).
- Fast mode gives up to 2.5x output speed at double price (Fable 5.2 fast: 16 and 80). It buys time, not money.
- Models from 4.7 on use a newer tokenizer that makes about 30 percent more tokens for the same text. Old token estimates are too low.
- The API has no free tier. Minimum purchase is $5.

What this means for the code (ARITHMETIC and findings):
1. `backend/src/config/models.ts` runs Fable 5.1 at 10 and 50. Fable 5.2 is newer and 20 percent cheaper per token, and Sonnet 5.5 is five times cheaper than Fable 5.1 on output.
   Mode B uses models.ts, so switching its model would change Mode B. I did NOT touch models.ts. It is the owner's separate decision. Mode A gets its own model entries in phase 10 (needs the owner to confirm them, rates above are verified).
2. Output tokens decide the bill (output costs 5x input on every model). Illustration only, the 20,000 is a GUESS, not a measurement: 20,000 output tokens cost $0.80 on Fable 5.2, $0.20 on Sonnet 5.5, $1.00 on Fable 5.1.
   With the 2x credit rule and $0.03 per Starter credit, that is about 54, 14 and 67 credits. A Starter month (300 credits) would be about 5, 22 or 4 such builds.
   This is why "scaffold made by us, model writes only the pages" and a cheaper model for small edits matter. The spike measures both ways for web and mobile.
3. Prompt caching multipliers are verified, but the spike's short system prompt will probably not be cached (the minimum cacheable size per model was not verified). Caching is measured in phase 10 with the real prompts.

## 2. Hosting and runtime facts (VERIFIED)

- **Vercel Hobby is for non-commercial personal use only** (https://vercel.com/docs/plans/hobby, fair use guidelines). The brief says Synkrave runs on Hobby (100 deployments per day is the Hobby limit, confirmed on https://vercel.com/docs/concepts/limits, Pro is 6,000).
  **Selling plans from a Hobby account breaks Vercel's own terms. Moving the website and backend to Pro is a launch blocker.** Added to the brief. Pro price was not verified here.
- Functions: 300 seconds is the default and the Hobby maximum (third party summary, not Vercel's own page: treat as a GUESS to re-check).
- **Vercel Sandbox** (a rented machine that can run `npm install` and `next build`): Pro and Enterprise rates are $0.128 per active CPU hour, $0.0212 per GB hour of memory, $0.60 per million creations (https://vercel.com/docs/sandbox/pricing, updated 2026-09-10). Hobby includes 5 CPU hours, 420 GB hours and 5,000 creations a month, but Hobby is non-commercial. A third-party article estimates $0.085 to $0.34 per hour for a 2 vCPU and 4 GB sandbox; ARITHMETIC on that: a 10 minute preview costs roughly 1.4 to 5.7 cents. Boot time was NOT measured.
- **WebContainers** (runs Node in the customer's browser): free for prototypes, but production use in a for-profit product needs a commercial license, price not public, sales contact (https://webcontainers.io/enterprise). Whether Next.js 16 server features run inside it was NOT verified.
- **Vercel Cron** (for automation projects on the customer's side): the pages disagree. One says Hobby cron runs once per day, another (Schedules, beta) says Hobby at most every 15 minutes, Pro per minute. Re-check on the day the automation generator is built (phase 14).

## 3. Preview options

Web (Next.js):

| Option | Real Next.js? | Cost to Synkrave | Main risk | Status |
|---|---|---|---|---|
| A. Rented sandbox (Vercel Sandbox first candidate) | Yes, real `npm install` and `next dev` or `next build` | Per use, cents per preview (arithmetic above) | Needs Pro plan to be commercial. Boot time unknown. Runs untrusted code: must have no secrets and a separate origin | Recommended to try first (provisional) |
| B. WebContainers in the browser | Unverified for Next 16 | License fee unknown, runtime cost on the customer's machine | Sales contact needed, Next support unverified | Not chosen yet |
| C. Static export shown in a sandboxed frame | Only for sites without server features | Lowest at run time, but the build still needs a machine somewhere | Misses server features, still needs A or GitHub Actions to build | Fallback |
| D. GitHub Actions build | Yes | Free minutes quota (not verified) | Slow, not interactive | Used for the spike build check and as a validation idea, not for live preview |

Mobile (Expo):

| Option | What the customer sees | Facts (VERIFIED from github.com/expo/snack) | Not verified |
|---|---|---|---|
| Expo Snack | Runs in the browser, or in Expo Go | Open source, has an SDK and embeds, web player or phone previews, not all native modules work | Snack's terms for commercial embedding, rate limits, Expo SDK 57 support, price of the iOS and Android previews (they use a third party, Appetize) |
| react-native-web in our own sandbox | A web page that imitates the phone | The Synkrave Mobile App already depends on react-native-web, so the team has a working example | Fidelity for native-module apps is lower |
| Expo Go with a QR code | The real app on the customer's phone | Needs a running bundle server per preview | Needs Expo Go with the right SDK, and a tunnel or EAS Update. Not researched. Heavier |

**Mobile verdict (PROVISIONAL, final only after the measured run shows that generated Expo projects build):** deliver mobile. Default preview = react-native-web in the same kind of sandbox as the website preview, labelled "approximate preview". Real phone testing = download the ZIP or push to GitHub (phase 16), Expo Go QR only as a later extra. Nothing is dropped. If the measured Expo build check fails often, I will say so here and propose a change.

## 4. Backend options for generated apps (costs VERIFIED)

- **Supabase Free:** 2 active projects, projects pause after a week of inactivity, 500 MB database, 50,000 monthly active users, 5 GB egress. **Pro: $25 a month** with the first project included (https://supabase.com/pricing).
- **Neon Free:** 100 projects, each with 100 compute hours a month and 1 GB storage, compute sleeps after 5 minutes, no card needed. Launch plan is pay per use: $0.106 per compute hour and $0.35 per GB month (https://neon.com/faqs/free-plan-limits-and-quotas).
- Effect on the open decision: a generated app on Supabase Free **pauses after a week without visitors**, which is bad for a customer's live product. Neon Free suits small sample-size apps but gives no login by itself. My proposal is unchanged: version 1 = option A (frontend only with sample data, clearly labelled), later option B. The owner still decides before phase 10.

## 5. Security decisions made now

1. **Previews must not run on synkrave.com.** Generated code is untrusted. It runs on a different registrable domain or in a frame without access to Synkrave cookies, and the machine that runs it holds no secrets.
2. The spike workflow follows the same rule: job 1 has the API key and runs only our script, job 2 runs `npm install` and `next build` on model-written code with no secrets and read-only rights.
3. Agent and automation projects run on the customer's own accounts, so their keys never pass through Synkrave.

## 6. Timeouts (GUESS until measured)

The backend gives one model call 100 seconds (`backend/src/lib/anthropic.ts`). The spike records the real seconds of each call and whether it fits. My guess is that a whole multi-file project in one call will not fit, so phase 10 must split a build into steps that each write a small group of files, whatever the spike shows.

## 7. What was built for the measurement (nothing here ran against a model)

- `backend/spike/run-spike.ts`: for web, mobile, agent and automation it sends one fixed prompt, forces the answer through a file-list tool, records tokens, cache use, seconds, cost and stop reason, writes the files, and stops by itself at a dollar cap. Web and mobile are measured two ways: model writes everything, or our scaffold plus model writes the pages.
- `backend/spike/build-check.sh`: tries `npm install` and a real build or type check on every generated project.
- `.github/workflows/spike.yml`: manual workflow that runs both, shows the results in the run summary.
- `backend/tests/lib/spike-rates.test.ts`: checks the cost table (including the official worked example) and that it agrees with models.ts.

## 8. How to run the measurement (needs the owner, about 10 minutes)

1. Anthropic Console: make a NEW API key just for this and add credit (minimum purchase is $5). Worst case for the default cap is about $8; the real cost should be lower but is unknown. If the Console offers a spend limit for the key or workspace, set it (not verified).
2. GitHub, this repository, Settings, Secrets and variables, Actions: add a repository secret named `ANTHROPIC_API_KEY` with that key.
3. Put this phase on the branch GitHub shows the "Run workflow" button for. As far as I know GitHub lists a manual workflow only if its file is on the default branch (not verified here). `main` and `next-migration` are the same commit today, so after the phase is on `next-migration`, this one command in Termux copies it to `main` without changing anything else (new files only, nothing imports them):

```
cd ~/Universal-Repo-Updater/repos/Synkrave.com
git push origin next-migration:main
```

4. GitHub, Actions tab, "spike-generate-and-build", Run workflow. Leave the defaults for the first try (Fable 5.2, 1 run, all four targets, cap $8).
5. When it finishes, open the run. The page's Summary shows the cost table and the build results. Send me that text or a screenshot. Then run it again for the other models you want to compare (Sonnet 5.5 is the interesting one) and with 3 runs once the first looks sane.

## 9. NOT done in this phase

- Every measured number (tokens, dollars, seconds, whether generated projects build). Pending the run above.
- Boot time of a Vercel Sandbox, WebContainers support for Next 16, Snack terms and SDK 57 support, Appetize price, Inngest limits, Vercel Pro price, minimum cacheable prompt size, effect of the Dependabot SDK 1.8.0 bump (the spike uses whatever SDK the lockfile has).
- Any change to the app. Mode B and every existing route are untouched.
