# Plan: a new test suite

## The goal

The tests prove that the app behaves correctly. A developer can rewrite the internals of a module, and the tests stay the same. The tests cover every logic path, and they reach each path through a public interface.

This plan writes the tests that the team should have written from the start. It does not do red, green, refactor now, because the code exists. Each test still has the form that lets a developer use that loop in the future.

## The kinds of test

- **Unit tests.** Every test in a library, in the API app, and in the web app is a unit test. A unit is a unit of behaviour, not one class or one function. The test runs the real internal modules together, inside the test process. It starts no other process, it needs no installed tool, and it opens no network port. It fakes only the external systems.
- **End-to-end tests.** The Playwright tests in `apps/web-e2e` run the real web app and the real API against the Imposter mocks. Imposter serves only these tests.

## The rules for every unit test

1. The test calls only a public interface. For a library, the public interface is what `src/index.ts` exports, and the HTTP routes of the controllers that its Nest module registers. For the web app, the public interface is a page, as the user sees it.
2. The test checks only what the caller sees. For a route, that is the status and the body. For a page, that is the text and the controls on the screen.
3. The test fakes only an external system:
   - Grocy and Open Food Facts: MSW answers the HTTP calls inside the test process.
   - The Next API, for the web app: MSW answers the HTTP calls inside the test process.
   - The database: SQLite in memory, inside the test process.
   - Time and randomness: the Vitest fake timers.
   - The browser APIs, for example the camera: a fake in the test.
4. The test declares every fake answer that it needs in its arrange section. The reader sees where each value comes from. No test depends on a hidden fixture file.
5. Each test is independent of every other test. Each test gets a new database, new fake answers, and a new store. A test never depends on the data or the order of another test.
6. The test never checks what the code sent to a fake. A fake only answers. The test checks the result through the public interface.
7. The test never checks a call count, a call order, a render count, object identity, a private field, or the database directly.
8. The comments `// Arrange`, `// Act`, and `// Assert` mark the start of each part of the test, in this order.
9. The test name says the behaviour in the words of the domain. Example: "a consume above the stock keeps the Grocy message as the row error". The name never says how the code works.
10. The expected value is a known literal, a value that the arrange section declares, or a worked example from a spec. The test never computes the expected value the way the code does.
11. The spec file sits next to the module that owns the public interface. A module that an interface reaches gets no spec file of its own.
12. Production code exports nothing only for a test. If no test can reach a path through a public interface, the agent reports the path. The agent does not add an export.

## The check of the old setup

Each part of the old test setup gets a check against these rules before it stays. No part stays only because an old document decided it. If an old decision conflicts with the rules, I tell the maintainer before I continue.

## The steps

### Step 1: undo the Imposter setup for the unit tests

Commit 91530b2 moved the Imposter start to `tools/mocks`, so that each unit test project could start the mocks. The unit tests do not use Imposter, so this step removes that work:

1. Delete `tools/mocks/src/start-mocks.ts` and `tools/mocks/src/imposter-options.ts`.
2. Delete `apps/api/vitest.global-setup.mts`. Remove the global setup and the mock URLs from `apps/api/vitest.config.mts`.
3. Remove the `exports` field from `tools/mocks/package.json`, the `@grocy-next/mocks` dev dependency from `apps/api/package.json`, and the TypeScript include and the project reference that the move added.
4. Correct `docs/development.md`: Imposter serves only the end-to-end tests.
5. Tell the maintainer that the `test` CI job no longer needs the Imposter CLI. The maintainer changes the workflow file.
6. Make sure that the lint, the type check, the format check, and knip pass.

### Step 2: correct the documents

1. Correct ADR 0015 to match this plan. It has no "amended" or "superseded" note.
2. Correct the "Testing Decisions" sections of specs 88, 89, and 140 on GitHub to match this plan.

### Step 3: the library exemplar

The file is `libs/inventory/products/src/lib/products.module.spec.ts`. It tests the product list route, `GET /products`.

The setup:

1. The packages: `msw` and `light-my-request`, each at its latest stable version that the release age rule of the repo allows. `light-my-request` sends a request to the Express handler of the app inside the process, with no port.
2. The Vitest config of the library gets the SWC plugin, so that Nest reads the decorators. It sets `GROCY_URL` to `http://grocy.test` and `GROCY_API_KEY` to `test`. No real host has the name `grocy.test`.
3. The spec file creates one MSW server with `setupServer()` from `msw/node`. It starts the server before the tests with `onUnhandledRequest: 'error'`, so a Grocy call that no test declared fails the test. It resets the handlers after each test, and it closes the server after the tests.
4. A test fixture starts a new app for each test: `NestFactory.create` with a test module that imports `NextApiModule` and `ProductsModule` from the library's `index.ts`, then `app.init()`. The fixture closes the app after the test.

The tests:

1. **"lists every active product of the household".**
   - Arrange: an MSW handler for `GET http://grocy.test/api/objects/products` answers two product rows. Each row is a full Grocy product row, as `docs/reference/grocy-openapi.json` defines it. The two products are "Coca-Cola Original 330 ml" with id 1, and "Philadelphia Original 150 g" with id 2.
   - Act: the test sends `GET /products` to the app.
   - Assert: the status is 200. The body is `{ items: [...] }` with the id, the name, and the description of the two products, as literals.
2. **"refuses a query field with the validation problem".**
   - Arrange: no Grocy handler.
   - Act: the test sends `GET /products?name=Yoghurt` to the app.
   - Assert: the status is 400. The body has the four fields that ADR 0014 defines: `type` is `/problems/validation`, `status` is 400, `instance` is `/products`, and `errors` is `[{ path: 'name', message: 'unknown field' }]`. The test does not check `title` or `detail`, because no spec defines their text.

The proof: for each test, I break the behaviour in the production code, I see the test fail, and I restore the code. The maintainer reviews the exemplar until the maintainer approves it.

### Step 4: the web exemplar

The file is `apps/web/src/app/stock/products-page.spec.tsx`. It tests the product list page at the route `/stock`.

The setup:

1. The packages: `@testing-library/react` and `@testing-library/dom`, each at its latest stable version that the release age rule of the repo allows. `msw` is already there from step 3. `@testing-library/user-event` comes with the first test that has a user action.
2. The spec file creates one MSW server with `setupServer()` from `msw/node`, with `onUnhandledRequest: 'error'`. It resets the handlers after each test.
3. Each test renders `App` inside `MemoryRouter` at `/stock` and inside a Redux `Provider` with a new store. The store module now exports one shared store. A new store for each test needs a store factory in `apps/web/src/app/store.ts`. That is a production code change, so I bring it to the maintainer first.
4. Each MSW handler answers with the types of the generated API file, `apps/web/src/app/api/next-api.ts`. The type check then finds a fake answer that differs from the API.

The test:

1. **"shows every product of the household".**
   - Arrange: an MSW handler for `GET /api/v2/products` answers `{ items: [...] }` with two products: "Coca-Cola Original 330 ml" and "Philadelphia Original 150 g".
   - Act: the test renders the page at `/stock`.
   - Assert: the screen shows "2 products" and the names of the two products.

The proof and the review are the same as in step 3.

### Step 5: the end-to-end exemplar

The file is `apps/web-e2e/src/consume-transfer.spec.ts`. The test is **"a typed code makes one Consume row"**:

- Arrange: open the Consume and Transfer scan screen from the top bar.
- Act: type 5449000000996 in the typed code field.
- Assert: one Consume row shows, with the fork and knife icon and "Opens a new pack".

The test checks only the screen. The proof and the review are the same as in step 3.

### Step 6: the agents

After the maintainer approves the three exemplars, agents write the other tests. Each agent works on one area, in its own git worktree, on its own branch. Each agent gets the rules of this plan, the three exemplars, and its area. An agent does not change production code. If a path needs a change, the agent stops and reports it.

### Step 7: the review

A separate review agent reads each area. It checks every test against the rules of this plan. It asks: "Will a technical lead approve this test, or ask for a change?" A test that fails the review goes back to its author. For a sample of tests in each area, the reviewer breaks the behaviour, sees the test fail, and restores the code.

### Step 8: the coverage

1. I run the branch coverage report for each project.
2. For each branch that no test reaches, I find the reason.
3. If the branch is dead code, I report it, and the maintainer decides if it goes.
4. If only a real browser or a real device reaches the branch, I check that an end-to-end test or a QA case covers it.
5. Otherwise an agent adds a test through the public interface.
6. CI enforces a minimum for each project at the measured value. The minimum can go up and never goes down.

### Step 9: the merge

I merge the branches of the agents into the working branch, one at a time. The lint, the type check, knip, and all tests must pass after each merge. Then the maintainer reviews the result.

### Step 10: the old unit spec files

`code-forms.spec.ts`, `lookup-options.spec.ts`, and `purchase-unit-proposal.spec.ts` test internal modules directly. Each one goes when the interface tests cover its paths.

## What this plan does not do

- It does not change the behaviour of the app.
- It does not refactor production code. A change that a test needs goes to the maintainer first.
