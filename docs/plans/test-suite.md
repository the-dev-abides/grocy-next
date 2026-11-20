# Plan: a new test suite

## The goal

The tests prove that the app behaves correctly. A developer can rewrite the internals of a module, and the tests stay the same. The tests cover every logic path, and they reach each path through a public interface.

This plan writes the tests that the team should have written from the start. It does not do red, green, refactor now, because the code exists. Each test still has the form that lets a developer use that loop in the future.

## The rules for every test

1. The test calls only a public interface. For a library, the public interface is what `src/index.ts` exports, and the HTTP routes of the controllers that its module registers. For the web app, the public interface is a page, as the user sees it.
2. The test checks only what the caller sees. For a route, that is the status and the body. For a page, that is the text and the controls on the screen.
3. The test fakes only a system boundary. The boundaries are Grocy, Open Food Facts, the Next API (for the web app), time, randomness, and the browser APIs such as the camera.
4. The test has three parts in this order: arrange, act, assert. A blank line separates the parts.
5. The test name says the behaviour, in the words of the domain. Example: "a consume above the stock keeps the Grocy message as the row error". The name never says how the code works.
6. The expected value is a known literal or a worked example from a spec. The test never computes the expected value the way the code does.
7. The test never checks a call count, a call order, a render count, object identity, a private field, or the database directly.
8. The spec file sits next to the module that owns the interface. The end-to-end tests stay in `apps/web-e2e`.
9. The test exports nothing from production code. If a path is not reachable from the interface, the agent reports it. The agent does not add an export.

## The seams

A seam is the public interface where a test watches the behaviour.

### The libraries

Each library gets its own Nest test app. The test app imports the library module, `NextApiModule`, and TypeORM on SQLite in memory. The test sends HTTP calls to the routes with `fetch`, or it calls the exported tool classes. Imposter fakes Grocy and Open Food Facts, with the response files that the end-to-end tests use.

| Library                       | The public interface                                                                                                                                                                               | The spec file                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `libs/shared/next-api`        | The guard, the pipe, the serializer, and the error filter of `NextApiModule`, `Problem`, `toolInputOf`, `NoQuery`, `locationOf`. A small controller in the spec file uses them as a consumer does. | `next-api.module.spec.ts`                                                                                           |
| `libs/inventory/products`     | The routes of the products controller and the master data controller, `ProductsTools`, `MasterDataTools`, `readConsumeProducts`, `grocyRefused`.                                                   | `products.module.spec.ts`, `products.tools.spec.ts`, `master-data.tools.spec.ts`                                    |
| `libs/inventory/review-queue` | The routes of the pending scans controller and the bookings controller, `PendingScansService`, `ReviewQueueTools`, the lookup worker as seen through a poll of a row, the migrations.              | `review-queue.module.spec.ts`, `review-queue.tools.spec.ts`, more files by behaviour area if one file gets too long |

The review queue has many behaviours: create, repeat scans, edits, flips, accept of each booking type, lookup, and problems. If one file gets too long, the agent splits it by behaviour area, for example `pending-scans.spec.ts` and `bookings.spec.ts`. Each file still calls the module through HTTP.

### The API app

The API app holds only its own logic: the MCP token guard, the MCP on and off rule, the storage options, the health routes, and the start-up checks. The tests start the whole app, as a user starts it. No test in the API app tests the behaviour of a library.

| The public interface                                                            | The spec file                         |
| ------------------------------------------------------------------------------- | ------------------------------------- |
| The started app: health, MCP auth, MCP off, a short token, a bad storage option | `apps/api/src/app/app.module.spec.ts` |

### The web app

The web app has no `index.ts`. Its public interface is the pages that the router opens. Each page test renders the page with the real store and the real router. A fake Next API answers the HTTP calls. The test acts as the user does: it types, clicks, and presses keys. The test checks the screen.

| Page                                 | The spec file                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| The shell and the navigation         | `shell/shell.spec.tsx`                                                                            |
| The product list                     | `stock/products-page.spec.tsx`                                                                    |
| The Purchase scan screen             | `scan/purchase-scan-page.spec.tsx`                                                                |
| The Inventory scan screen            | `scan/inventory-scan-page.spec.tsx`                                                               |
| The Consume and Transfer scan screen | `scan/consume-transfer-scan-page.spec.tsx`                                                        |
| The review queue                     | `review-queue/review-queue-page.spec.tsx`, more files by behaviour area if one file gets too long |

The page tests reach the rules in `stock-plan.ts`, `row-state.ts`, `queue-filter.ts`, `bulk-edit.ts`, `scan-outcome.ts`, `repeat-rule.ts`, `hardware-scanner.ts`, and the other modules. These modules get no spec of their own. A page test uses a fake clock for the time rules, such as the one-second repeat gap and the one-second scanner discard.

The camera and the decoder worker need a real browser. The end-to-end camera test covers them.

### The end-to-end tests

The Playwright tests drive the real app, the real API, and the Imposter mocks, as ADR 0015 decided. They cover the user journeys from spec 88 and spec 140: the camera scan, the typed code, the hardware scanner, the review queue lookup, the new product form, the accept of each booking type, the filters, and the bulk edit. A test checks only the screen. A test never reads the Imposter request log.

The two kept files, `smoke.spec.ts` and `products.spec.ts`, stay.

Three unit spec files also stay for now: `code-forms.spec.ts`, `lookup-options.spec.ts`, and `purchase-unit-proposal.spec.ts`. Each one tests an internal module directly, so ADR 0015 does not allow them. Each one goes when the interface tests cover its paths.

## The decisions

The maintainer accepted these decisions. ADR 0015 records them.

1. Mock Service Worker (MSW) fakes the Next API in the page tests. The handlers use the types of the generated API file.
2. `@testing-library/user-event` sends the user actions in the page tests.
3. One Vitest start file in `tools/mocks` starts the two Imposter mocks for each test project. Each project gets two ports of its own.
4. An agent adds a Grocy response file to the mock when a path needs one. The household stays small and uses no real household name.
5. Every Vitest project measures branch coverage. CI enforces a minimum for each project. The first minimum is the measured value after the first full run. The minimum can go up and never goes down.
6. ADR 0015 is rewritten as the ADR for the whole test suite. The old test seams were a mistake from the start, so the rewrite has no "amended" or "superseded" note. The "Testing Decisions" sections of specs 88, 89, and 140 are corrected to match.

## The steps

### Step 1: fix CI and the documents

1. Remove the exports, files, and packages that knip reports as unused.
2. Correct the comments in the Vitest configs and `docs/development.md` to match ADR 0015.
3. Move the Imposter start file from `apps/api` to `tools/mocks`.
4. Make sure that the lint, the type check, and knip pass.

ADR 0015 and the three specs are already corrected.

### Step 2: the exemplars

The exemplars are the first tests. The agents copy their form. You and I refine them until they are perfect.

1. **A library exemplar:** the product list route of `libs/inventory/products`. It is simple. It shows the Nest test app, the Imposter start, the HTTP call, and the arrange, act, assert form.
2. **A web exemplar:** the product list page in `apps/web`. It is simple. It shows the render with the real store and router, the fake Next API, a user action, and the check of the screen. It adds MSW, `@testing-library/react`, and `@testing-library/user-event` at their latest stable versions. Knip refuses a package that no file uses, so the packages come with the first test that uses them.

I write each exemplar, and you review it. I change it until you approve it. Then I write a short brief for the agents. The brief points at the exemplars and repeats the rules of this plan.

### Step 3: the end-to-end exemplar

After you approve the two exemplars, I write one end-to-end test the same way: the Consume of 5449000000996 on the Consume and Transfer scan screen. You review it until you approve it.

### Step 4: the agents

Each agent works on one area, in its own git worktree, on its own branch. Each agent gets the brief, the exemplars, and a narrow list of interfaces.

| Agent | The area                                                                                |
| ----- | --------------------------------------------------------------------------------------- |
| 1     | `libs/shared/next-api`                                                                  |
| 2     | `libs/inventory/products`                                                               |
| 3     | `libs/inventory/review-queue`: create, repeat scans, edits, flips, delete               |
| 4     | `libs/inventory/review-queue`: accept of each booking type, problems, lookup, the tools |
| 5     | `apps/api`                                                                              |
| 6     | The web shell, the product list, and the three scan screens                             |
| 7     | The review queue page                                                                   |
| 8     | The end-to-end journeys                                                                 |

An agent does not change production code. If a path needs a change, the agent stops and reports it to me. I bring each change to you.

### Step 5: the review of each area

A separate review agent reads each area. It did not write the tests, so its view is not tied to the author. It checks every test against the rules of this plan. It asks: "Will a technical lead approve this test, or ask for a change?" A test that fails the review goes back to its author.

The review also proves that each test can fail. For a sample of tests in each area, the reviewer breaks the behaviour in the production code, sees the test fail, and restores the code.

### Step 6: the coverage report

1. I run the coverage report for each project.
2. For each branch that no test reaches, I find the reason.
3. If the branch is dead code, I report it, and you decide if it goes.
4. If only a real browser or a real device reaches the branch, I check that an end-to-end test or a QA case covers it.
5. Otherwise an agent adds a test through the public interface.

### Step 7: the merge

I merge the branches of the agents into the working branch, one at a time. The lint, the type check, knip, and all tests must pass after each merge. Then you review the result.

## What this plan does not do

- It does not change the behaviour of the app.
- It does not refactor production code. A refactor that a test needs comes to you first.
- It does not test a module directly when its page or its library interface reaches the module.
