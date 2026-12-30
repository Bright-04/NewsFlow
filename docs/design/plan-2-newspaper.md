# The newspaper: implementation plan

**Goal:** NewsFlow runs on Cloudflare's free plan, keeps all twelve rules and the five wire rules, and
shows the results.

**Architecture:** One Worker renders every page as HTML. Newsroom data belongs to a workspace, and one
module, `store.ts`, is the only code that queries it. Permissions are pure functions in `rules.ts`. The
suite drives v2 over HTTP through the same `Newsroom` interface as v1.

**Tech stack:** TypeScript, Hono (JSX on the server), D1, markdown-it, Vitest, wrangler. No JavaScript
reaches the browser.

**Design:** [v2.md](v2.md).

## Decisions

- The old application leaves the working tree. It stays in history and at the tag `v1`.
- Categories are fixed in code: world, politics, economy (with finance), culture, science, sport.
- The people in every workspace are those of the suite, with names. `editor` covers world, politics and
  economy; `otherEditor` covers culture, science and sport.
- A visitor inside a workspace is a session without a person. It sees the workspace's newspaper as
  anyone would, which is also how the suite looks at it.
- Switching people makes a new session in the same workspace.
- Premium articles show their summary to everyone and their text to current subscribers, their writer,
  editors of the category and admins.
- An article made from a wire story keeps its own copy of the credit, so old wire stories can be
  deleted without exceptions.
- Views are counted only in workspaces, so that browsing the public newspaper never writes.
- Times are entered and shown in UTC, because there is no script to convert them.

## Look

Offset printing: two inks per category, overprinted, in artwork drawn from each story's title.

| Token | Light | Dark |
|---|---|---|
| Paper | `#ffffff` | `#1c2030` |
| Key (text) | `#1a1d2b` | `#f1f2f6` |
| Blue ink | `#0a6fc2` | `#5fb2f5` |
| Red ink | `#d81e5b` | `#ff6f9c` |
| Yellow ink | `#ffc517` | `#ffd34d` |
| Quiet text | `#565b70` | `#aeb4c8` |

Headlines and controls in Schibsted Grotesk, reading text in Newsreader, both self-hosted.

## Tasks

1. **Rules and data.** `rules.ts` with unit tests for every person, action and status. Migration,
   `store.ts`, sample newsroom, workspaces and sessions, tested against a local D1.
2. **Pages.** Front page, category, tag, search, article, choosing a person, the three desks. The v2
   driver, then the twelve rules until they pass.
3. **Wire.** Feed reader with unit tests, import, writer's wire desk, W1 to W5 against a fake feed.
4. **Care.** Workspace clean-up, rate limit, security headers.
5. **Results page and look.** `/results` from both recorded runs. Check every page at 375, 768 and 1280
   pixels, light and dark, with a contrast and accessibility scan.
6. **CI and README.** Deployment waits for the owner's Cloudflare token.
