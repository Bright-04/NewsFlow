# The suite

Twelve rules a newsroom must keep, written once and run against any version of NewsFlow. The rules and
the reasons for them are in [docs/design/v2.md](../docs/design/v2.md#the-rules).

## Run it against the original app

Needs Node 24.2 or later, Docker, and the tag `v1`.

```sh
npm ci
npx playwright install chromium
npm run v1:up     # builds and starts the original app and its database
npm run v1:test   # runs the rules and compares with v1-expected.json
npm run v1:down   # removes the containers and the image
```

The original breaks 11 of the 12 rules, so failed tests are expected in the output. The last line says
whether the results are the recorded ones.

| Result  | Meaning                                                            |
| ------- | ------------------------------------------------------------------ |
| `pass`  | The rule held                                                      |
| `fail`  | The newspaper broke the rule                                       |
| `error` | The rule could not be judged. Never recorded, and always a failure |

## Random sequences

`rules/sequences.spec.ts` lets writers, editors and subscribers act in random order, and compares what
people can see with a small model after every step. A sequence that breaks a rule is shortened as far
as it will go. For rule 6 that leaves:

1. writer submits a premium article in economy
2. subscriber asks for premium
3. editor approves article 1 for yesterday
4. subscriber cannot read article 1, which is premium

The seed is fixed, so results can be compared. `SEED=7 npx playwright test sequences` tries others.

`npm run unit` tests the suite itself: each fault, planted in an in-memory newsroom, must be found from
40 different seeds, and a correct newsroom must never be blamed.
