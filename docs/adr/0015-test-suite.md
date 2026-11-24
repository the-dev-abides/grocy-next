---
status: accepted
---

# The test suite

Agents write most of the tests in this repo. The main failure of an agent is
a test that checks the implementation instead of the behaviour. Such a test
breaks when a developer rewrites the internals, and it can lock in a bug of
the current code. We decided that every test checks the correct behaviour
through a public interface, that every logic path has a test, and that the
review and the mutation testing find a test that checks the implementation.

The tests prove that Grocy Next behaves correctly. A developer can rewrite
the internals of a module, and the tests stay the same.

## The kinds of test

The names of the kinds of test are not the same across the industry. This
repo uses these names:

- **Integration test.** An integration test runs the real modules of one app
  or library together, in one process, and fakes only the external systems.
  Kent C. Dodds uses the name "integration test" for this kind of test.
  Martin Fowler calls it a "sociable unit test". Every test in a library, in
  the API app, and in the web app is an integration test. An integration
  test starts no other process, needs no installed tool, and opens no
  network port. The storage tests in CI are the one exception.
- **Storage test.** A storage test is an integration test where the database
  engine decides the result. Its file name ends in `.storage.spec.ts`. On a
  developer machine, it runs on SQLite in memory. In CI, a separate job runs
  it a second time on a real PostgreSQL.
- **End-to-end test.** An end-to-end test runs the real web app and the real
  Next API in a browser. The Playwright tests in `apps/web-e2e` are the
  end-to-end tests.

This repo has no tests that test one module alone. One exception applies, for
a pure rule function.

## The exception for a pure rule function

A pure function reads nothing and changes nothing outside its inputs. A
direct test of a pure rule function is permitted only when all these
conditions are true:

- The maintainer approves the exception, by file name. An agent can propose
  an exception. An agent cannot add one.
- The function is pure. Its test needs no fake.
- The function is a rule that the glossary or a spec names.
- The expected values come from a spec or from the Grocy source code, as a
  table of cases.
- A page test or a route test still covers one case or more of the rule
  through the public interface. This proves that the app uses the rule.
- The production code already exports the function for its own use.

An agent uses the easy option. Without these limits, an agent tests each
helper directly, and that is a test of the implementation. The trigger for a
proposal is a measured gap: the mutation testing report shows changes to a
rule module that no test finds, and the tests through the public interface
need many slow cases to find them. The test suite plan holds the list of the
approved files.

## The rules for every test

- A test calls only a public interface. A test of an internal helper, or a
  test of a function that production code exports only for the test, is
  wrong.
- A test checks only what the caller sees. For an HTTP route, that is the
  status and the body. For a page, that is the text and the controls on the
  screen. A test never reads the database, a private field, or internal
  state.
- A test fakes only an external system: Grocy, Open Food Facts, Mealie, the
  Next API for the web app, the database, time, randomness, and the browser
  APIs such as the camera. A test never fakes a module of the repo.
- A test declares every fake answer that it needs in its arrange section. No
  test depends on a hidden fixture file. A builder can make a full row from
  valid defaults. The test itself sets each value that it checks and each
  value that decides its result.
- Each fake answer in the arrange section serves a check in the assert
  section. If no check needs a fake answer, the test does not declare it.
- Each fake answer has the type of the API that it replaces. A fake Grocy
  answer has a type from the generated Grocy types. A fake Next API answer
  has a type from the generated Next API file.
- Each test is independent of every other test. Each test gets a new
  database, new fake answers, and a new store.
- A test checks the request that the code sent only for a command. A command
  is a request that changes data in an external system, for example a
  consume in Grocy. For a command, the test can check the method, the URL,
  and the body. For a request that only reads data, the test never checks
  the request. To prove what a read request sends, the handler answers as
  the external system does, for example only the active rows for the filter
  `query[]=active=1`.
- A test fails when the code makes a call to an external system that the
  test did not declare. MSW gives such a call a network error, and the code
  reads that error as "the system does not answer". Thus each spec file
  records these calls and fails the test after it ends.
- A test never checks a call count, a call order, a render count, or object
  identity.
- The comments `// Arrange`, `// Act`, and `// Assert` mark the three parts
  of a test, in this order.
- The test name says the behaviour in the words of the domain. The name
  never says how the code works.
- The expected value is a known literal, a value that the arrange section
  declares, or a worked example from a spec. A test never computes the
  expected value the way the code does.
- One spec file holds the tests of one behaviour or one feature, and its
  name says the behaviour. The file sits next to the code that owns the
  public interface. A file that is too long for the lint is split into two
  behaviours, never by size alone. The shared setup of the spec files of a
  library is in its `src/testing` folder: the mock server, the app start,
  and the builders. A module that a public interface reaches gets no spec
  file of its own. The end-to-end tests live in `apps/web-e2e`, because they
  test the whole app.
- If no test can reach a path through a public interface, the path is dead
  code, or the module needs its own public interface. The developer brings
  the path to the maintainer and does not add an export for a test.

## The tests for a bug

- A test takes each expected behaviour from `docs/requirements` or from a
  spec on GitHub, never from the current code.
- If the source does not say what is correct, the agent stops and asks the
  maintainer.
- If the code does not do the correct behaviour, the test still checks the
  correct behaviour. A GitHub issue records the bug. The test has the Vitest
  marker `test.fails` and a comment above it with the issue link. CI then
  stays green while the bug exists.
- When a developer fixes the bug, the marked test fails. The developer then
  removes the marker and closes the issue.

## The seams

A seam is the public interface where a test watches the behaviour.

### The libraries

The public interface of a library is what its `src/index.ts` exports, and
the HTTP routes of the controllers that its Nest module registers. The tests
of a library start a Nest app with the library module, `NextApiModule`, and
TypeORM on SQLite in memory. `light-my-request` sends each request to the
Express handler of the app inside the process, with no port. MSW answers the
calls to Grocy and Open Food Facts inside the test process. MSW starts with
`onUnhandledFrame: 'error'`, so a call that no test declared gets a network
error and never reaches the real network. The setup records each such call
and fails the test after it ends.

A library with no Nest module, or an export with no route, gets tests that
use the export as a consumer does. For example, the tests of
`libs/shared/next-api` register a small controller in the spec file and call
it through HTTP.

### The API app

The API app composes the libraries. Its tests cover only its own logic: the
health routes, the MCP token check, the MCP on and off rule, the storage
options, and the start-up checks. The tests start the whole app, as a user
starts it. No test in the API app tests the behaviour of a library.

### The web app

The web app has no `index.ts`. Its public interface is each page. A page test
renders the page with a new store from the function `setupStore`, which the
app also calls at its start. A page that uses the router also gets the
real router. A page test starts no shell, because the page does not use it.
MSW answers the HTTP calls to the Next API inside the test process. The test
acts as a user does, with `@testing-library/user-event`, and checks the
screen.

The routes and the shell are a second public interface. One spec file renders
the whole app with the real router. It checks that each path opens its page,
and it checks the shell, for example the count of pending scans in the
sidebar.

The page tests reach the rule modules of the web app, for example the stock
plan, the row state, the queue filter, the bulk edit, the scan outcome, the
repeat rule, and the hardware scanner listener. A page test uses the Vitest
fake timers for a time rule, for example the 1 second repeat gap of ADR 0009
and the 1 second discard of the hardware scanner.

### The storage tests

A behaviour gets a storage test only if the database engine decides the
result: sort order and the place of NULL values, text match and case,
values that must come back unchanged, unique constraints and foreign keys,
transactions, and migrations on an empty database. The ORM hides the SQL
syntax of each engine, but not how each engine behaves. A developer who adds
a query that sorts, filters, or matches text adds a storage test for it.

### The end-to-end tests

The Playwright tests run the real web app and the real Next API against the
Imposter mocks. They cover the user journeys of each milestone. A test acts
on the screen and checks the screen.

## The checks of the tests

- Every Vitest project measures branch coverage. CI enforces a minimum for
  each project. The minimum can go up and never goes down.
- StrykerJS does mutation testing on demand. It makes small changes to the
  production code, one at a time, and runs the tests against each change. A
  change that no test finds shows a behaviour that no test checks.
- A review agent checks each new test against these rules, and reads each
  change that StrykerJS reports.

## The end-to-end environment

- The tests are automated only. No test waits on a person.
- Imposter serves only the end-to-end tests. It runs two mocks: Grocy and
  Open Food Facts. Imposter runs as the native engine, one Go binary,
  through the Imposter CLI. The CLI version and the engine version are
  pinned in the Imposter project configuration file. CI downloads the pinned
  CLI release and checks its checksum.
- The Grocy mock uses the Grocy OpenAPI file from the reference folder as its
  specification. Each Grocy call that the API makes has one static JSON
  response file, matched on path and query. A booking returns a fixed stock
  log row and changes nothing: the mock holds no state, because the tests
  check Grocy Next, not Grocy. Request validation against the OpenAPI schema
  is on. Where the OpenAPI file differs from the Grocy code, the build turns
  validation off for that one resource with a comment.
- The Open Food Facts mock has the v3 response for each unknown test code.
  The API reads the Open Facts base URL from an environment variable; see
  ADR 0011.
- The fixture is a small household: a few locations, one store, two product
  groups, a few products with real EAN-13 codes and the names as printed on
  the package, each with a product barcode, and unknown codes with an Open
  Food Facts record. No name in the fixture identifies a real household.
- In an end-to-end test, no route handler in the browser fakes the Next API,
  Grocy, or Open Food Facts. A test can hold a real Next API answer with a
  route handler and then send it on, unchanged. Thus the API still makes the
  answer, and the test can put a change of a row in the time while a poll is
  on the way.
- The Playwright `webServer` list starts four processes: the two Imposter
  mocks, the API, and the web app. Each runs on a port of its own, not on
  3000 and not on 4200. The API uses a SQLite file in a temporary folder.
  Playwright never reuses a server that already runs, so a test never
  touches a dev server against a real Grocy.
- All browser projects use the one API and the one Grocy mock. One spec file
  never runs in two browsers at the same time, because two browsers that run
  one file remove, filter, or merge into the rows of the other. The file lock
  in `apps/web-e2e/src/fixtures.ts` makes a test wait while a test of the
  same file runs in another browser. Each spec file imports `test` and
  `expect` from that file.
- The camera path is tested on Chromium only, with the Chromium fake camera:
  the flags `--use-fake-ui-for-media-stream`,
  `--use-fake-device-for-media-stream`, and
  `--use-file-for-fake-video-capture`. The fake camera plays a checked-in
  file. Firefox has only a built-in test pattern, and WebKit has no fake
  camera. The camera tests skip on the other two Playwright projects.
- The camera file is one JPEG per test barcode, checked in under the
  end-to-end project. Chromium reads a single JPEG as a one-frame MJPEG file
  and loops it. A script next to the files writes them again with the ZXing
  writer.
- The native decoder has no fake path. Playwright Chromium on Linux has no
  native decoder, so the end-to-end test runs ZXing. The native path is a
  QA case on the test phone.
- One CI job, `e2e`, installs Chromium with its system packages and runs the
  Chromium project on every pull request. Firefox and WebKit stay out of CI.
- A QA regression test document at `docs/qa/regression-tests.md` holds the
  cases that no automated test reaches. Each case has an identifier, a title,
  the preconditions, numbered steps, one expected result per step, and the
  device or browser. The pull request that adds or changes a behaviour
  updates the cases in the same pull request. A test run is one GitHub issue
  from an issue template, with the build, the device, the tester, and pass
  or fail per case. The repo document holds no run history.

## Considered options

- A spec file for every module. Rejected: a test of an internal module
  breaks when the internals change and the behaviour does not.
- Tests that check the behaviour of the current code. Rejected: the tests
  come after the code, so such a test locks in each bug of the code.
- Imposter for the integration tests. Rejected: each test project then
  starts other processes, needs an installed tool, and opens network ports.
  The fixture files also hide the fake answers from the reader of a test.
- The library tests in the API app. Rejected: the tests then sit far from
  the code that they test, and the API app depends on every library for its
  tests.
- Unit tests of every pure rule module of the web app. Rejected: the rule
  modules are internals of the pages, and the page tests reach them. A
  direct test is permitted only by the exception for a pure rule function.
- The storage tests on SQLite only. Rejected: the app supports PostgreSQL in
  production, and the two engines behave differently, for example in the
  place of NULL values in a sort.
- A hand-made stub of `fetch` in the page tests. Rejected: it has no types,
  and each test builds its own fake.
- `fireEvent` in the page tests. Rejected: it sends one event, and a real
  user action sends many.
- No end-to-end test of the camera, with a manual check only. Rejected: a
  regression in the camera strip or the worker then reaches the phone first.
- A Y4M camera file built in the test with ffmpeg. Rejected: a one-frame JPEG
  does the same with no tool and a file a thousand times smaller.
- A stateful Grocy mock with scripts. Rejected: it tests the mock, not Grocy
  Next.
- The Imposter JVM engine or the Docker image. Rejected: both need a second
  runtime, and both start slower than the native binary.
- The online lookup off in the tests. Rejected: the "New product" path then
  has no test.
- The reuse of the dev server on port 4200 in Playwright. Rejected: a dev
  server against a real Grocy would take the test bookings.

## Consequences

- An end-to-end test that needs a new Grocy call adds one response file to
  the Imposter mock.
- The places where the Grocy OpenAPI file differs from the Grocy code become
  per-resource validation exceptions in the mock config.
- A new library, `libs/shared/grocy-api`, holds the Grocy types that the
  fake answers use. The script that completes the Grocy OpenAPI document
  also corrects it, so that the types match what Grocy sends. The source of
  each correction is the Grocy source code.
- Playwright Chromium on macOS may have the native decoder. The camera test
  checks the decode, not the decoder, so it passes on both.
- The Imposter CLI is a tool on a developer machine only for the end-to-end
  tests. The development documentation names it.
- MSW, `light-my-request`, Testing Library, and StrykerJS are dev
  dependencies.
- A test with `test.fails` is a known bug with an open issue.

## Sources

- Ticket [#83](https://github.com/the-dev-abides/grocy-next/issues/83).
- The test suite plan in `docs/plans/test-suite.md`.
- The `tdd` skill: tests at public seams, fakes only at system boundaries.
- The Testing Library documentation: MSW for the network, `user-event` for
  user actions.
- Kent C. Dodds, "Write tests. Not too many. Mostly integration.", and
  Martin Fowler, "Unit Test", for the names of the kinds of test.
