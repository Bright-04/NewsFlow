# Handover

NewsFlow is being turned into a newspaper that runs on Cloudflare's free plan, with one test suite that
runs against both the first version and this one. The work is on the branch `v2-design` and is not
finished or deployed.

- Design: [docs/design/v2.md](docs/design/v2.md)
- Plan for this stage: [docs/design/plan-2-newspaper.md](docs/design/plan-2-newspaper.md)
- The first version is commit `ff08dd9`. It is no longer in the working tree. The suite exports it from
  the tag `v1`; if a clone lacks the tag, run `git tag v1 ff08dd9`.

## Where things are

| Path | What |
|---|---|
| `src/index.tsx` | All routes, and the two scheduled jobs |
| `src/newsroom/rules.ts` | Who may do what, without database access |
| `src/newsroom/store.ts` | The only code that queries a workspace's articles and people |
| `src/newsroom/workspaces.ts` | Private copies of the newsroom, sessions, clean-up |
| `src/wire/` | Reads the Global Voices feed |
| `src/art.ts` | Draws the two-ink pictures |
| `src/views/`, `public/style.css` | Pages and look |
| `suite/rules/` | Rules 1 to 12, for both versions |
| `suite/wire/` | Rules W1 to W5, for this version only |

## Running it

Needs Node 24.2 or later. The first version also needs Docker.

```sh
npm install
npm run dev         # the newspaper, with a local database
npm run check       # format and types
npm test            # unit tests

cd suite
npm install
npx playwright install chromium
npm run v2:test     # the rules against this version, which it starts itself
npm run v1:up       # then v1:test and v1:down, for the first version
```

## State

- **Unit tests:** 59 passed on their last run. That was before the pages and routes were written, and
  those have no unit tests yet.
- **First version:** 23 results recorded in `suite/v1-expected.json`. It breaks 11 of 12 rules.
- **This version:** the only full run so far was stopped early. Of 33 tests, 18 had passed, one had
  failed, and the other 14 had no result.
- **Not checked:** no page has been looked at in a browser, and no GitHub workflow has run.

## Next steps

1. **Rule 12 fails** (scripts in the text of an article). The cause is unknown. Treat it as a possible
   security fault, and do not deploy before it is settled.
2. Finish a full `npm run v2:test`. The random-sequence test for rule 5 took 1.8 minutes, which is too
   slow for the target of five minutes for the whole suite.
3. If the wire tests cannot start the hourly job, check its address in `suite/src/v2/feed.ts`. It uses
   `/cdn-cgi/handler/scheduled`, while wrangler printed `/cdn-cgi/local/scheduled`.
4. Run `npm run v2:record` once everything passes. `suite/v2-expected.json` is an empty list until then,
   so `/results` shows this version as not tested.
5. Look at every page at 375, 768 and 1280 pixels, in light and dark, and check contrast and keyboard
   use.
6. Update `suite/README.md` for the `v2:*` commands, and replace `README.MD`, which still describes the
   first version.
7. Add a workflow for this version. `.github/workflows/suite.yml` covers only the suite and the first
   version.
8. Deploy. This needs a D1 database, whose id replaces `local` in `wrangler.jsonc`, a Cloudflare API
   token as a GitHub secret, and two free Cron Triggers. Then confirm that reading the wire stays within
   10 ms of CPU time.
