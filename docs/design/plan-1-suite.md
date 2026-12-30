# Suite and v1 results: implementation plan

**Goal:** One suite of newsroom rules runs against the original app (v1), and its results are recorded
and guarded in CI.

**Architecture:** Specs talk only to a `Newsroom` interface. `V1Newsroom` implements it over HTTP
against the tagged v1 app in Docker. Random sequences are arrays of steps, played against the app and
a small model side by side, so `fast-check` can shrink a failure to its shortest path.

**Tech stack:** TypeScript, Playwright 1.66, fast-check 5, mysql2, bcryptjs, node-html-parser, Docker
Compose, GitHub Actions. Node 22 or later.

**Design:** [v2.md](v2.md), sections "The rules", "The suite" and "CI". This is step 1 of its order of
work. The wire rules (W1 to W5), v2 and `/results` come in later plans.

## Constraints

- v1 is `ff08dd9`, tagged `v1`. Its code is never patched. Only its environment and its seeded users'
  passwords are changed.
- Shared specs use only `Newsroom` and `Session`. No test asks which version it is running against.
- Checks look at effects (what someone can then read), not at status codes.
- `suite/v1-expected.json` fails CI when results differ in either direction.
- Nothing binds outside `127.0.0.1`. The Compose project is `newsflow-v1`.

## Review focus

| Condition | Expected | Pinned in |
|---|---|---|
| v1 is not running | The run stops with one clear message, not a page of failed rules | Task 1 |
| Setup breaks inside a rule | Reported as an error, never recorded as v1 breaking the rule | Task 4 |
| A test is renamed, removed or skipped | The comparison fails instead of passing on less | Task 4 |
| The run happens near midnight | Rule 7 gives the same answer | Task 1 |
| An article title or text contains HTML characters | The driver still finds and reads it | Task 2 |

## Files

| File | Holds |
|---|---|
| `suite/src/newsroom.ts` | The interface, people, categories |
| `suite/src/fixtures.ts` | The Playwright `test` with a `newsroom`, and `rule()` |
| `suite/src/sequence.ts` | Steps, model, player |
| `suite/src/compare.ts` | Results from a Playwright report, and their comparison |
| `suite/src/v1/newsroom.ts` | The v1 driver |
| `suite/src/v1/world.ts` | v1 database: prepare and reset |
| `suite/src/v1/control.ts` | `up` and `down` |
| `suite/src/v1/compose.yml` | v1 app and MySQL |
| `suite/rules/*.spec.ts` | The rules |
| `suite/unit/*.spec.ts` | Tests of the suite's own logic, no Docker |
| `.github/workflows/suite.yml` | CI |

## Task 1: Run v1

**Produces:** `npm run v1:up`, `npm run v1:down`; `suite/.v1/state.json` as
`{ url: string; db: { host: string; port: number; user: string; password: string; database: string }; utcOffset: number }`;
`prepareWorld(db): Promise<void>` and `resetWorld(db): Promise<void>`.

- [ ] Remove `*.test.*` from `.gitignore`; ignore `suite/.v1/` and `suite/report/`. Tag `ff08dd9` as `v1`.
- [ ] `up` exports the tag with `git archive` into `suite/.v1/app`, starts Compose with `--wait`, then
      calls `prepareWorld`. MySQL keeps its data in memory. The app is on port 3918, MySQL on 33118.
- [ ] `up` picks the whole-hour `utcOffset` that makes v1's local time nearest noon and sets the
      container's `TZ` from it.
- [ ] `prepareWorld` copies each table to `seed_<table>`; `resetWorld` restores from those copies and
      inserts the nine people below. It works after a crash because the copies are never written again.
- [ ] Check: `up` twice in a row works; `/health` answers 200; `down` leaves no container or volume.
- [ ] Check: with v1 down, `npm run v1:test` prints `v1 is not running. Start it with: npm run v1:up`
      and exits 1.

## Task 2: Interface and v1 driver

**Produces:**

```ts
type Person = 'reader' | 'subscriber' | 'lapsed' | 'writer' | 'otherWriter'
            | 'editor' | 'otherEditor' | 'admin' | 'deactivated';
type Category = 'economy' | 'finance' | 'sport';   // finance is inside economy
type Status = 'waiting' | 'needs_changes' | 'approved';
interface Draft { title: string; summary: string; text: string; category: Category; tags: string[]; premium: boolean }

interface Newsroom {
  readonly url: string;
  readonly publicPages: string[];
  reset(): Promise<void>;
  visitor(): Session;
  logIn(person: Person): Promise<Session | null>;  // null when refused
  articlePath(id: string): string;
}
interface Session {
  submit(draft: Draft): Promise<string>;           // writes, submits, returns the id
  revise(id: string, draft: Draft): Promise<void>; // edits and submits again
  approve(id: string, at: Date): Promise<void>;
  sendBack(id: string, note: string): Promise<void>;
  read(id: string): Promise<string | null>;        // the page's text, null when it does not open
  listed(category: Category): Promise<string[]>;   // ids
  search(words: string): Promise<string[]>;        // ids
  status(id: string): Promise<Status | null>;      // from the writer's own desk
  views(id: string): Promise<number>;
  requestPremium(): Promise<void>;
  upload(name: string, type: string, body: string): Promise<string | null>; // address, null when refused
}
```

`editor` manages economy, `otherEditor` manages sport. `subscriber` is paid up to 2099, `lapsed` to 2020.
Actions the app refuses resolve normally. A server error or an unreachable app during `submit`, `reset`
or `logIn` throws `SetupError`.

- [ ] Write `suite/rules/driver.spec.ts`: a submitted article is `waiting` on its writer's desk; after
      the editor sends it back it is `needs_changes`; after revising it is `waiting`; approved in the
      past, `read` returns its text and `search` finds it. The title is `Rates <up> & "down" <n>`.
- [ ] See it fail, write the driver, see it pass.

## Task 3: The rules

**Produces:** `rule(number: string, title: string, body: (a: { newsroom: Newsroom; page: Page }) => Promise<void>)`.

Each test has a control: the allowed case works before the forbidden one is judged.

| Rule | Assertions |
|---|---|
| 1 | Visitor, reader and other writer get `null` from `read` for a waiting article, and it is not in `listed`; its writer reads it |
| 2 | After `otherWriter.revise`, the writer reads the original text |
| 3 | After `otherEditor.approve` the status is `waiting`, and after `otherEditor.sendBack` too; `editor` can approve in finance |
| 4 | `logIn('reader')` works, `logIn('deactivated')` is `null` |
| 5 | A premium article's text is hidden from visitor, reader and lapsed; the subscriber reads it |
| 6 | The subscriber reads a premium article, calls `requestPremium`, reads it again |
| 7 | Approved for ten minutes ahead, `search` does not find it; approved for yesterday, it does |
| 8 | A visitor's `upload` of a PNG and of an HTML file are both `null` |
| 9 | An article opens with a known tag, with a new tag, and with none |
| 10 | `views` is higher after two reads |
| 11 | Every internal link reachable from `publicPages` within two clicks answers below 400 and does not land on `/404` or `/500` |
| 12 | A visitor's browser opens an article containing `<script>` and `<img onerror>`; neither runs |

- [ ] Write the specs. Run them against v1. For each failure, confirm by hand in the attached output that
      v1 broke the rule and the driver did not.

## Task 4: Results

**Produces:** `summarise(report): Result[]` with
`Result = { rule: string; test: string; status: 'pass' | 'fail' | 'error'; path: string[] }`, and
`differences(expected: Result[], actual: Result[]): string[]`.

`fail` is only a broken assertion made by a rule. Anything else that stops a test is `error`.

- [ ] Unit tests: a `SetupError` or timeout gives `error`; an `error` is always a difference; so are a
      missing test, an extra test, a skipped test, an unexpected pass and an unexpected failure. `path` is not compared, because
      shrinking may find another route of equal length.
- [ ] `npm run v1:test` runs the rules, writes `suite/report/v1.json`, and exits 1 on any difference.
      `npm run v1:record` writes `suite/v1-expected.json` and refuses when any result is `error`.

## Task 5: Random sequences

**Produces:** `play(newsroom, steps: Step[], check: Check): Promise<void>` and `stepsFor(rule: '1' | '2' | '3' | '5' | '6'): Arbitrary<Step[]>`.

```ts
type Step =
  | { do: 'submit'; by: 'writer' | 'otherWriter'; category: Category; premium: boolean }
  | { do: 'revise'; by: 'writer' | 'otherWriter'; article: number }
  | { do: 'approve'; by: 'editor' | 'otherEditor'; article: number; when: 'yesterday' | 'tomorrow' }
  | { do: 'sendBack'; by: 'editor' | 'otherEditor'; article: number }
  | { do: 'requestPremium'; by: 'subscriber' | 'reader' };
```

`article` is taken modulo the number of articles so far. The model starts empty and changes only on
allowed steps. A step the model does not allow is skipped, unless it is the kind the rule is about:
revising someone else's article for rule 2, acting outside the category for rule 3. So one fault in v1
cannot hide another. After every step the rule compares what people can see with the model.

- [ ] Unit tests of the model against an in-memory `Newsroom`: a correct one passes 200 sequences for
      each rule; one with a single planted fault for each rule is caught, and the shrunk path has at
      most three steps.
- [ ] Add one sequence test per rule: 25 runs of up to 8 steps. The path is attached in plain words, and
      the seed with it. `SEED` repeats a run.
- [ ] Record v1's results.

## Task 6: CI

- [ ] `suite.yml`: format, type check and unit tests on every push that touches `suite/`; the v1 job on
      the same pushes, weekly and on demand, with a 15 minute limit. Actions run with read-only access.
- [ ] Run every command of the workflow locally, from a clean clone.
