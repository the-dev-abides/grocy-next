# Plan: a new test suite

## The goal

LLM agents write most of the tests in this repo. Their main failure is a test that checks the implementation instead of the behaviour. The rules, the exemplars, the review agent, and the mutation testing in this plan exist to stop that failure.

The tests prove that the app behaves correctly. A developer can rewrite the internals of a module, and the tests stay the same. The tests cover every logic path, and they reach each path through a public interface.

This plan writes the tests that the team should have written from the start. It does not do red, green, refactor now, because the code exists. Each test still has the form that lets a developer use that loop in the future.

## The kinds of test

The names of the kinds of test are not the same across the industry. This section defines the names that this repo uses.

- **Integration tests.** In this repo, an integration test runs the real modules of one app or library together, in one process, and fakes only the external systems. Kent C. Dodds uses the name "integration test" for this kind of test. Martin Fowler calls the same kind of test a "sociable unit test". We use the name "integration test". This repo has no tests that test one module alone. One exception applies, for a pure rule function. The section "The exception for a pure rule function" gives its conditions.
  - Every test in a library, in the API app, and in the web app is an integration test.
  - An integration test starts no other process, needs no installed tool, and opens no network port. The storage tests are the one exception, and only in CI.
- **Storage tests.** A storage test is an integration test where the database engine decides the result. Its file name ends in `.storage.spec.ts`. On a developer machine, it runs with the other integration tests on SQLite in memory. In CI, a separate job runs it a second time on a real PostgreSQL. The app supports both engines in production. An ORM (object-relational mapper, a library that turns code objects into database rows) hides the SQL syntax of each engine, but not how each engine behaves. For example, the two engines put NULL values in a different place in a sort.
- **End-to-end tests.** An end-to-end test runs the real web app and the real API in a browser. The Playwright tests in `apps/web-e2e` are the end-to-end tests. Imposter mocks replace Grocy and Open Food Facts. Imposter serves only these tests.

## The rules for every integration test

1. The test calls only a public interface. For a library, the public interface is what `src/index.ts` exports, and the HTTP routes of the controllers that its Nest module registers. For the web app, the public interface is a page, as the user sees it. The routes and the shell are a second public interface, with a spec file of their own.
2. The test checks only what the caller sees. For a route, that is the status and the body. For a page, that is the text and the controls on the screen.
3. The test fakes only an external system:
   - Grocy and Open Food Facts: MSW answers the HTTP calls inside the test process.
   - The Next API, for the web app: MSW answers the HTTP calls inside the test process.
   - The database: SQLite in memory, inside the test process. In CI, the storage tests also run on a real PostgreSQL.
   - Time and randomness: the Vitest fake timers. A test that needs a Next API answer that has not arrived yet does not use a timer. Its handler waits with `delay('infinite')` from MSW.
   - The browser APIs, for example the camera: a fake in the test.
4. The test declares every fake answer that it needs in its arrange section. The reader sees where each value comes from. No test depends on a hidden fixture file. A builder can make a full row: a builder is a function that fills each field with a valid default, and the test gives the fields that matter. The test itself sets each value that it checks and each value that decides its result. No test depends on a default of a builder.
5. Each fake answer has the type of the API that it replaces. A fake Grocy answer has a type from the generated Grocy types. A fake Next API answer has a type from the generated Next API file. The type check then finds a fake answer that differs from the real API. The Grocy types say what Grocy sends, not what the Grocy OpenAPI document says, because that document is wrong in many places.
6. Each test is independent of every other test. Each test gets a new database, new fake answers, and a new store. A test never depends on the data or the order of another test.
7. A fake answers, and the test checks the result through the public interface. One exception applies: a command to an external system. A command is a request that changes data in that system, for example a consume in Grocy. For a command, the test can check the method, the URL, and the body of the request that the code sent. For a request that only reads data, the test never checks the request. To prove what a read request sends, the handler answers as the external system does. Example: the handler of the product list gives only the active rows when the request has the filter `query[]=active=1`, and it gives every row when the request has no filter.
8. The test never checks a call count, a call order, a render count, object identity, a private field, or the database directly.
9. The comments `// Arrange`, `// Act`, and `// Assert` mark the start of each part of the test, in this order.
10. The test name says the behaviour in the words of the domain. Example: "a consume above the stock keeps the Grocy message as the row error". The name never says how the code works.
11. The expected value is a known literal, a value that the arrange section declares, or a worked example from a spec. The test never computes the expected value the way the code does.
12. One spec file holds the tests of one behaviour or one feature, and its name says the behaviour, for example `product-create-id-check.spec.ts`. The file sits next to the code that owns the public interface. A module that an interface reaches gets no spec file of its own. The lint permits 600 lines in a spec file. A file that is too long is split into two behaviours, never by size alone. The shared setup of the spec files of a library is in its `src/testing` folder: the mock server, the app start, and the builders.
13. Production code exports nothing only for a test. If no test can reach a path through a public interface, the agent reports the path. The agent does not add an export.
14. The test checks the correct behaviour, not the behaviour of the current code. The section "The tests for a bug" tells how.
15. Each fake answer in the arrange section serves a check in the assert section. If no check needs a fake answer, the test does not declare it.
16. A test fails when the code makes a call to an external system that the test did not declare. MSW gives such a call a network error, and the code reads that error as "the system does not answer". The test then continues, and it can pass for the wrong reason. Thus each spec file records these calls and fails the test after it ends.

## The tests for a bug

The tests come after the code, so a test that copies the current code can lock in a bug. These rules prevent that:

1. The agent takes each expected behaviour from `docs/requirements` or from a spec on GitHub. The agent never takes it from the current code.
2. If the source does not say what is correct, the agent stops and asks the maintainer. The agent does not guess.
3. If the code does not do the correct behaviour, the test still checks the correct behaviour. The agent reports the bug. I open a GitHub issue for it.
4. The agent marks that test with `test.fails` from Vitest, and puts the issue link in a comment above it. `test.fails` passes while the test fails. CI then stays green while the bug exists.
5. When a developer fixes the bug, the test passes, so `test.fails` fails. The developer then removes the marker and closes the issue.
6. A test with `test.fails` has no proof step, because it fails from the start. The issue and the review of the maintainer replace the proof.

## The exception for a pure rule function

A pure function reads nothing and changes nothing outside its inputs. A direct test of a pure rule function is permitted only when all these conditions are true:

1. The maintainer approves the exception, by file name. An agent can propose an exception. An agent cannot add one.
2. The function is pure. Its test needs no fake.
3. The function is a rule that the glossary or a spec names.
4. The expected values come from a spec or from the Grocy source code, as a table of cases.
5. A page test or a route test still covers one case or more of the rule through the public interface. This proves that the app uses the rule.
6. The production code already exports the function for its own use.

The reason for the limits: an agent uses the easy option. Without the limits, an agent tests each helper directly, and that is a test of the implementation.

The trigger for a proposal is a measured gap. The mutation testing report shows changes to a rule module that no test finds, and the tests through the public interface need many slow cases to find them.

The approved files:

- `libs/inventory/review-queue/src/lib/code-forms.spec.ts`: the code forms rule.
- `apps/web/src/app/review-queue/purchase-unit-proposal.spec.ts`: the purchase unit proposal.

## The rules for a storage test

A storage test obeys every rule for an integration test. It also obeys these rules:

1. A behaviour gets a storage test only if the database engine decides the result. These are the cases:
   - Sort order, and the place of NULL values in a sort.
   - Text match, upper and lower case, and accents.
   - Values that must come back unchanged: dates, times, time zones, decimals, booleans, and NULL.
   - Unique constraints and foreign keys.
   - Transactions, where a failure must undo every write.
   - Migrations, which must run on an empty database.
2. A behaviour where the code decides the result gets no storage test. Example: the sum of the amounts when a repeat scan merges into a row.
3. When a developer adds a query that sorts, filters, or matches text, the developer adds a storage test for it.

## The check of the old setup

Each part of the old test setup gets a check against these rules before it stays. No part stays only because an old document decided it. If an old decision conflicts with the rules, I tell the maintainer before I continue.

## The steps

### Step 1: undo the Imposter setup for the integration tests

Commit 91530b2 moved the Imposter start to `tools/mocks`, so that each test project could start the mocks. The integration tests do not use Imposter, so this step removes that work:

1. Delete `tools/mocks/src/start-mocks.ts` and `tools/mocks/src/imposter-options.ts`.
2. Delete `apps/api/vitest.global-setup.mts`. Remove the global setup and the mock URLs from `apps/api/vitest.config.mts`.
3. Remove the `exports` field from `tools/mocks/package.json`, the `@grocy-next/mocks` dev dependency from `apps/api/package.json`, and the TypeScript include and the project reference that the move added.
4. Correct `docs/development.md`: Imposter serves only the end-to-end tests.
5. Tell the maintainer that the `test` CI job no longer needs the Imposter CLI. The maintainer changes the workflow file.
6. Make sure that the lint, the type check, the format check, and knip pass.

### Step 2: correct the documents

1. Done: ADR 0015, ADR 0008, ADR 0016, `AGENTS.md`, `tools/mocks/README.md`, and `libs/inventory/products/README.md` match this plan. ADR 0015 has no "amended" or "superseded" note.
2. Correct the "Testing Decisions" sections of specs 88, 89, and 140 on GitHub to match this plan.
3. `tools/mocks/README.md` still names the fixtures that only the API tests use, for example the lookup codes and the product with id 10. When the API tests no longer use Imposter, remove those lines and the fixtures that no end-to-end test uses.

### Step 3: the Grocy types

The fake Grocy answers need types from the Grocy OpenAPI spec.

1. The package: `openapi-typescript`, at its latest stable version that the release age rule of the repo allows. It writes TypeScript types from an OpenAPI spec.
2. The source is the completed Grocy spec, `tools/mocks/grocy/grocy-openapi.json`. The script `tools/mocks/src/complete-grocy-spec.mjs` writes it. The script adds the schemas that the copy in `docs/reference/grocy-openapi.json` does not hold. It also corrects the schemas of the answers that the tests fake, so that they match what Grocy 4.7.1 sends. The source of each correction is the Grocy source code: the database migrations and the API code. Git does not track the completed spec.
3. The types go in a new library, `libs/shared/grocy-api`. Its Nx name is `shared-grocy-api`, and its tags are `scope:shared` and `type:util`. The generated file is `src/grocy-api.ts`, and `src/index.ts` exports only its types. Git tracks the generated file, as it tracks `apps/web/src/app/api/next-api.ts`.
4. The library has a `generate-types` target. The target runs the script that completes the spec, then runs `openapi-typescript` on the completed spec.
5. The projects that fake Grocy import the types with `import type`, as a dev dependency. These are the products library, the review queue library, and the API app.
6. The type check fails when a fake answer differs from the spec.

The reasons for this location:

- Two libraries and the API app fake Grocy. One library under `libs/shared` lets all three import the types, and the module boundary rule allows it, because the `scope:inventory` and `scope:api` projects can depend on `scope:shared`.
- The products library cannot hold the types. The review queue library would then import them from the products `index.ts`, and the products library would export something only for a test. The rule about exports forbids that.
- `tools/mocks` cannot hold the types. It is the Imposter project for the end-to-end tests, and this plan removes its package exports.

### Step 4: the library exemplar

The file is `libs/inventory/products/src/lib/product-list.spec.ts`. It tests the product list route, `GET /products`.

The setup:

1. The packages: `msw` and `light-my-request`, each at its latest stable version that the release age rule of the repo allows. `light-my-request` sends a request to the Express handler of the app inside the process, with no port.
2. The Vitest config of the library gets the SWC plugin, so that Nest reads the decorators. It sets `GROCY_URL` to `http://grocy.test` and `GROCY_API_KEY` to `test`. No real host has the name `grocy.test`.
3. The shared setup is in `libs/inventory/products/src/testing/test-app.ts`. Each spec file calls `setUpTestApp()` one time.
4. The setup creates one MSW server with `setupServer()` from `msw/node`. It starts the server before the tests with `onUnhandledFrame: 'error'`, so a Grocy call that no test declared gets a network error and never reaches the real network. The setup records each such call. After each test, it resets the handlers, and it fails the test if the record is not empty. It closes the server after the tests.
5. The setup returns a function that starts a new app for each test: `NestFactory.create` with a test module that imports `NextApiModule` and `ProductsModule` from the library's `index.ts`, then `app.init()`. The setup closes the app after the test.
6. The builders of the fake Grocy rows are in `libs/inventory/products/src/testing/grocy/grocy-rows.ts`. Each builder returns a type from the generated Grocy types.
7. Each Grocy table has its own range of ids in the fake rows, for example 1 to 99 for the locations and 300 to 399 for the quantity units. An id then names one table only, and a test fails when the code checks an id against the wrong table. The builders file holds the list of the ranges.

The tests:

1. **"lists every active product of the household".** Grocy has two active products and one product that is not active. The handler answers as Grocy does for the filter `query[]=active=1`. The body has the id, the name, and the description of the two active products, as literals.
2. **"lists no products for a household that has none".**
3. **"reads the products with the API key of the household".** The handler answers 401 to a call that does not have the key, as Grocy does.
4. **"answers the Grocy unavailable problem when Grocy answers 500".** The status is 502, and the content type is `application/problem+json`.
5. **"answers the Grocy unavailable problem when Grocy does not answer".**
6. **"refuses a query field with the validation problem".** The test sends `GET /products?name=Yoghurt`. The status is 400. The body has the four fields that ADR 0014 defines: `type` is `/problems/validation`, `status` is 400, `instance` is `/products`, and `errors` is `[{ path: 'name', message: 'unknown field' }]`. The test does not check `title` or `detail`, because no spec defines their text.

The other spec files of the products library use the same setup. Each one holds one behaviour, for example the id check of the product create.

The proof: for each test, I break the behaviour in the production code, I see the test fail, and I restore the code. The maintainer reviews the exemplar until the maintainer approves it.

### Step 5: the web exemplar

The file is `apps/web/src/app/stock/products-page.spec.tsx`. It tests the product list page.

The setup:

1. The packages: `@testing-library/react`, `@testing-library/dom`, and `@testing-library/jest-dom`, each at its latest stable version that the release age rule of the repo allows. `@testing-library/jest-dom` gives the check `toBeVisible()`. `msw` is already there from the library exemplar. `@testing-library/user-event` comes with the first test that has a user action.
2. The shared setup is in `apps/web/src/testing/next-api-mock.ts`. Each spec file calls `setUpNextApiMock()` one time. The setup creates one MSW server with `setupServer()` from `msw/node`, with `onUnhandledFrame: 'error'`. It resets the handlers after each test. It records each call that no test declared, and it fails the test if the record is not empty. This check runs in `onTestFinished`, after Testing Library removes the page. A check in `afterEach` stops that removal when it throws, and the next test then fails too.
3. Each test renders the page, `ProductsPage`, inside a Redux `Provider` with a new store. The function `setupStore` in `apps/web/src/app/store.ts` makes the store. The app calls the same function one time at its start. The page uses no router and no shell, so the test starts neither. A test of a page that uses the router also renders the page inside `MemoryRouter`.
4. Each MSW handler answers with the types of the generated API file, `apps/web/src/app/api/next-api.ts`.
5. The setup file `apps/web/src/test-setup.ts` replaces the `Request` class of Node. Node cannot read a URL that has no host, for example `/api/v2/products`. The replacement adds the host of the test page.
6. A test finds an element by its role first, for example the heading and the list items. It finds an element by its text when the element has no role.

The tests:

1. **"shows every product of the household in the order of the list".** The handler for `GET /api/v2/products` answers two products. The screen shows the heading "Products", the text "2 products", and the two names in the order of the answer.
2. **"shows the description of a product that has one".**
3. **"shows the loading text while the product list is on its way".** The handler never answers.
4. **"removes the loading text when the product list arrives".**
5. **"shows an error message when the product list does not load".** The handler answers the 502 problem.
6. **"says that Grocy has no products when the product list is empty".**

The proof and the review are the same as for the library exemplar.

The routes and the shell get one spec file of their own, `apps/web/src/app/app.spec.tsx`. This file is not written yet. Each test renders `App` inside `MemoryRouter` and inside a Redux `Provider` with a new store. The tests check that each path opens its page, that an unknown path opens the review queue, and that the sidebar badge shows the count of pending scans. A page test does not check these.

### Step 6: the storage exemplar

The review queue library is the only library that uses the database. It stores the pending scans. The file is `libs/inventory/review-queue/src/lib/pending-scans.storage.spec.ts`.

The setup:

1. The setup is the same as for the library exemplar. The test module also imports the storage module of the app.
2. With no `DB_ENGINE` value, the test uses SQLite in memory.
3. With `DB_ENGINE=postgres`, the test uses the PostgreSQL that the variables name. Each test gets an empty database.

The tests:

1. **"the startup check passes on an empty database".**
   - Arrange: an empty database.
   - Act: the test sends `GET /health/startup` to the app.
   - Assert: the status is 200. This proves that every migration ran on the engine.
2. **"a repeat scan adds its amount to the newest matching row".**
   - A repeat scan merges into a matching row, so `POST /pending-scans` alone cannot make two matching rows. The update route can, because `code` is a writable field.
   - Arrange: MSW handlers answer the Grocy lookups for two codes, A and B. At 09:00 on the fake clock, the test sends a Purchase scan of code A with amount 1. At 09:05, it sends a Purchase scan of code B with amount 2. The two codes differ, so the two scans do not merge. Then the test sends `PATCH /pending-scans/{id}` that sets the code of the second row to A. Now two Purchase rows hold code A. The scan time of a row does not change on an update, so the second row is the newest.
   - Act: at 09:10, the test sends a Purchase scan of code A with amount 1.
   - Assert: `GET /pending-scans` shows the second row with amount 3 and the first row with amount 1.

The CI job:

1. Tell the maintainer to add one CI job. The job starts PostgreSQL as a service container, with the latest stable PostgreSQL image. A service container is a container that the CI system starts next to the job.
2. The job sets `DB_ENGINE=postgres` and the connection variables. It runs only the files that end in `.storage.spec.ts`.
3. The maintainer changes the workflow file.

The proof and the review are the same as for the library exemplar. The proof also runs on PostgreSQL.

### Step 7: the end-to-end exemplar

The file is `apps/web-e2e/src/consume-transfer.spec.ts`. The test is **"a typed code makes one Consume row"**:

- Arrange: open the Consume and Transfer scan screen from the top bar.
- Act: type 5449000000996 in the typed code field.
- Assert: one Consume row shows, with the fork and knife icon and "Opens a new pack".

The test checks only the screen. The proof and the review are the same as for the library exemplar.

### Step 8: the check of the documents against the exemplars

ADR 0015 and the other documents of the step that corrects the documents describe the setup before any code uses it. The four exemplars are the first code that uses it.

1. After the maintainer approves the four exemplars, I compare ADR 0015, `AGENTS.md`, `docs/development.md`, and `tools/mocks/README.md` with the exemplars.
2. If a document differs from an exemplar, I tell the maintainer. The maintainer decides if the document or the exemplar changes.
3. I correct the documents before an agent starts, because the agents get their rules from this plan and from ADR 0015.

### Step 9: the agents

After the maintainer approves the four exemplars, agents write the other tests. Each agent works on one area, in its own git worktree, on its own branch. Each agent gets the rules of this plan, the four exemplars, and its area. An agent does not change production code. If a path needs a change, the agent stops and reports it. If the agent finds a bug, it obeys the section "The tests for a bug".

### Step 10: the mutation testing

Mutation testing makes small changes to the production code, one at a time. Each changed copy is a "mutant". The tests then run against each mutant. If no test fails, the mutant "survives", and the tests do not cover that behaviour. This replaces the manual check where a person breaks the code by hand.

1. The packages: `@stryker-mutator/core` and `@stryker-mutator/vitest-runner`, each at its latest stable version that the release age rule of the repo allows. StrykerJS is the mutation testing tool for JavaScript and TypeScript.
2. StrykerJS runs on every library. It runs on the API app and the web app if the run time is acceptable. I report the run time to the maintainer.
3. StrykerJS runs on demand, not on every CI run, because it is slow.

### Step 11: the review

A separate review agent reads each area. It checks every test against the rules of this plan. It asks: "Will a technical lead approve this test, or ask for a change?" The reviewer also runs StrykerJS on the area and reads each mutant that survives. A test that fails the review goes back to its author.

### Step 12: the coverage

1. I run the branch coverage report and the StrykerJS report for each project.
2. For each branch that no test reaches, and for each mutant that survives, I find the reason.
3. If the branch is dead code, I report it, and the maintainer decides if it goes.
4. If the mutant does not change a behaviour that a caller can see, I report it. One example is a change to a log message.
5. If only a real browser or a real device reaches the branch, I check that an end-to-end test or a QA case covers it.
6. Otherwise an agent adds a test through the public interface.
7. CI enforces a minimum branch coverage for each project at the measured value. The minimum can go up and never goes down.

### Step 13: the merge

I merge the branches of the agents into the working branch, one at a time. The lint, the type check, knip, and all tests must pass after each merge. A test with `test.fails` passes while its bug exists. Then the maintainer reviews the result.

### Step 14: the old spec files

`code-forms.spec.ts`, `lookup-options.spec.ts`, and `purchase-unit-proposal.spec.ts` test internal modules directly. The maintainer approved `code-forms.spec.ts` and `purchase-unit-proposal.spec.ts` as exceptions for a pure rule function. The two files stay. `lookup-options.spec.ts` reads configuration, so it is no exception. It goes when the integration tests cover its paths.

## What this plan does not do

- It does not change the behaviour of the app.
- It does not refactor production code. A change that a test needs goes to the maintainer first.
