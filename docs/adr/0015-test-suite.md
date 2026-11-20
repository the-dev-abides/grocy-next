---
status: accepted
---

# The test suite

The tests prove that Grocy Next behaves correctly. A developer can rewrite
the internals of a module, and the tests stay the same. We decided that every
test checks behaviour through a public interface, that every logic path has a
test, that each library tests itself, that the web app tests its pages as a
user uses them, and that Playwright tests the user journeys against the real
app.

## The rules for every test

- A test calls only a public interface. A test of an internal helper, or a
  test of a function that production code exports only for the test, is
  wrong.
- A test checks only what the caller sees. For an HTTP route, that is the
  status and the body. For a page, that is the text and the controls on the
  screen. A test never reads the database, a private field, internal state,
  or the request log of a mock.
- A test fakes only a system boundary: Grocy, Open Food Facts, Mealie, the
  Next API for the web app, time, randomness, and the browser APIs such as
  the camera. A test never fakes a module of the repo.
- A test never checks a call count, a call order, a render count, or object
  identity.
- A test has three parts in this order: arrange, act, assert. A blank line
  separates the parts.
- The test name says the behaviour in the words of the domain. The name
  never says how the code works.
- The expected value is a known literal or a worked example from a spec. A
  test never computes the expected value the way the code does.
- The spec file sits next to the module that owns the public interface. The
  end-to-end tests are the one exception. They live in `apps/web-e2e`,
  because they test the whole app.
- A module that a public interface reaches gets no spec file of its own. The
  test of the interface covers its paths.
- If no test can reach a path through a public interface, the path is dead
  code, or the module needs its own public interface. The developer brings
  the path to the maintainer and does not add an export for a test.
- Every Vitest project measures branch coverage. CI enforces a minimum for
  each project. The minimum can go up and never goes down.

## The seams

A seam is the public interface where a test watches the behaviour.

### The libraries

The public interface of a library is what its `src/index.ts` exports, and
the HTTP routes of the controllers that its Nest module registers. The tests
of a library start a Nest test app with the library module, `NextApiModule`,
and TypeORM on SQLite in memory. The tests send HTTP calls to the routes
with `fetch`, or they call the exported classes. The Imposter mocks fake
Grocy and Open Food Facts.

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

The web app has no `index.ts`. Its public interface is the pages that the
router opens. A page test renders the page with the real store and the real
router. Mock Service Worker (MSW) answers the HTTP calls to the Next API at
the `fetch` boundary. The MSW handlers use the types of the generated API
file, so the type check finds a fake answer that differs from the API. The
test acts as a user does, with `@testing-library/user-event`, and checks the
screen.

The page tests reach the rule modules of the web app, for example the stock
plan, the row state, the queue filter, the bulk edit, the scan outcome, the
repeat rule, and the hardware scanner listener. A page test uses a fake
clock for a time rule, for example the 1 second repeat gap of ADR 0009 and
the 1 second discard of the hardware scanner.

### The end-to-end tests

The Playwright tests run the real web app and the real Next API against the
Imposter mocks. They cover the user journeys of each milestone. A test acts
on the screen and checks the screen.

## The test environment

- The tests are automated only. No test waits on a person.
- Imposter is the one stand-in for every external service: Grocy and Open
  Food Facts now, Mealie later. The library tests, the API app tests, and the
  end-to-end tests all use the same two mocks and the same response files.
  One Vitest start file in `tools/mocks` starts the two mocks before a test
  project and stops them after it. Each project gets two ports of its own,
  so the projects can run at the same time.
- Imposter runs as the native engine, one Go binary, through the Imposter
  CLI. The CLI version and the engine version are pinned in the Imposter
  project configuration file. CI downloads the pinned CLI release and checks
  its checksum.
- The Grocy mock uses the Grocy OpenAPI file from the reference folder as its
  specification. Each Grocy call that the API makes has one static JSON
  response file, matched on path and query. A booking returns a fixed stock
  log row and changes nothing: the mock holds no state, because the tests
  check Grocy Next, not Grocy. Request validation against the OpenAPI schema
  is on. Where the OpenAPI file differs from the Grocy code, the build turns
  validation off for that one resource with a comment.
- The Open Food Facts mock is a second Imposter mock with the v3 response for
  each unknown test code. The API reads the Open Facts base URL from an
  environment variable; see ADR 0011.
- The fixture is a small household: a few locations, one store, two product
  groups, a few products with real EAN-13 codes and the names as printed on
  the package, each with a product barcode, and unknown codes with an Open
  Food Facts record. No name in the fixture identifies a real household. A
  test that needs a new Grocy answer adds one response file to the mock.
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
- The library tests in the API app. Rejected: the tests then sit far from
  the code that they test, and the API app depends on every library for its
  tests.
- Unit tests of the pure rule modules of the web app. Rejected: the rule
  modules are internals of the pages. The page tests reach every path of
  them.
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

- A test that needs a new Grocy call adds one response file to the mock.
- The places where the Grocy OpenAPI file differs from the Grocy code become
  per-resource validation exceptions in the mock config.
- Playwright Chromium on macOS may have the native decoder. The camera test
  checks the decode, not the decoder, so it passes on both.
- The Imposter CLI is one more tool on a developer machine. The development
  documentation names it.
- MSW and `@testing-library/user-event` are dev dependencies of the web app.

## Sources

- Ticket [#83](https://github.com/the-dev-abides/grocy-next/issues/83).
- The `tdd` skill: tests at public seams, mocks only at system boundaries.
- The Testing Library documentation: MSW for the network, `user-event` for
  user actions.
