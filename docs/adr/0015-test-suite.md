---
status: accepted
---

# The test suite

Agents write most of the tests in this repo. The main failure of an agent is
a test that checks the implementation instead of the behaviour. Such a test
breaks when a developer rewrites the internals, and it can lock in a bug of
the current code. We decided that every test checks the correct behaviour
through a public interface, that each behaviour that a requirement states has
a test, and that the review finds a test that checks the implementation.

The tests prove that Grocy Next behaves correctly. A developer can rewrite
the internals of a module, and the tests stay the same.

## 1. The style

- The tests are sociable unit tests.
- A sociable unit test tests one source file.
- The real code behind that file runs in the test.
- The test fakes only the external systems.
- These are examples for agents to follow.
- Thus no fault in a test is small because an agent also copies each fault.

## 2. The terms

- **Boundary:** a place where the outside starts our code.
- **Boundary file:** a source file at a boundary.
- **Internal file:** a source file that only our code calls.
- **External system:** a system that the app under test does not own.
- **Fake:** test code that answers in the place of an external system.
- **Pure function:** a function with no side effect. Its result depends only
  on its inputs.
- **Spec file:** a file that holds tests. Its name ends in `.spec.ts` or
  `.spec.tsx`.

## 3. The boundaries

- A controller is a boundary. An HTTP request starts it.
- A background worker is a boundary. The clock and the start of the app
  start it.
- A page of the web app is a boundary. The user starts it.
- A guard is a boundary. An HTTP request starts it.
- An MCP tool file is a boundary. An MCP request starts it.
- The problem filter is a boundary. Nest starts it when a request or a tool
  call throws an exception.
- The validation pipe is a boundary. Nest starts it for each parameter of a
  request.
- A NestJS module is not a boundary. It only connects code for dependency
  injection.
- A file of helper code is not a boundary. It is an internal file.
- To find the boundary, ask: "Where does the outside start this code?"

## 4. Which files get a spec file

- Each boundary file gets a spec file.
- An internal file gets no spec file.
- A decorator that we create can get a spec file.
- Test code gets no spec file. Do not test a fake, a builder, or a helper of
  a test.
- The tests of the boundary file test the internal files behind it.
- Example: `lookup/lookup-options.ts` is internal. It gets no spec file.

## 5. The exception: a direct test of a helper function

- A helper function can get a direct test when it meets two conditions.
- Condition 1: the function is pure.
- Condition 2: the function has complicated logic with many cases.
- A human approves each exception. An agent does not approve it.
- The list below names each approved file.
- A direct test of a file that is not in the list is a fault.
- The spec file of an approved file follows the rules of section 6.

The approved files:

- `apps/web/src/app/review-queue/stock-plan.ts`
- `apps/web/src/app/review-queue/product-proposal.ts`
- A human must approve all exceptions.

## 6. The name and the place of a spec file

- One spec file tests one source file. Always.
- The spec file has the name of that source file.
- The spec file is in the same directory as that source file.
- Example: `lookup-worker.spec.ts` is next to `lookup-worker.ts`.
- To name a spec file, ask: "What are we testing?" The answer is one file.
- Do not name a spec file after a behaviour or a feature.
- A reader must know the file under test from the name of the spec file.
- One source file can have many spec files.
- Split a spec file only when the lint reports that the file is too long.
- The lint sets the limit. This record sets no number.
- Each part of a split spec file tests the same one source file.
- The name of a part: `<source file>.<part>.spec.ts`.
  Example: `lookup-worker.rate-limit.spec.ts`.

## 7. How a test starts the code

- The test calls the public methods of the file under test.
- For a controller, the test calls the controller method directly.
- A controller test sends no HTTP request.
- A controller test checks the method body. It does not check boilerplate.
- Boilerplate is: the route address, the HTTP verb, a status code that the
  method body does not set, the validation by decorators, and the API key
  check.
- A status code or a header that the method body sets is behaviour. The test
  checks it.
- For a worker, the test supplies the item of work and calls the worker
  method directly. Section 13 gives the rules.
- For a page, the test does the actions of a user.
- For a guard, the test applies the guard to a small controller in the test.
  The test sends a request through Nest in memory, with no network.
- For an MCP tool, the test calls the tool method directly.
- A tool test checks the exception that the method throws. It does not check
  the error body of the tool.
- A tool spec checks only the result of each tool and the rules of the tool
  itself. The controller spec holds the rules of the service.
- For the problem filter and the validation pipe, the test applies the unit
  to a small controller in the test, as a guard test does.
- The test does not call a private function.
- The NestJS test module builds the controller with the real
  services.
- The test does not call an internal file. Section 5 gives the one exception.

## 8. What is real and what is fake

- The code of the app under test is real.
- Each app fakes only the systems that it does not own.
- The API does not own Grocy. An API test fakes Grocy.
- The web app does not own the API. A web app test fakes the API.
- A browser device is an external system. A test fakes the browser API of
  that device. The devices are the camera, the sound, and the vibration.
- A hardware scanner sends key presses. A test sends key presses and fakes
  nothing.
- Do not fake code that the app under test owns.
- Shared configuration is permitted. Example: the API key of the test run.
- The database of the API is real in an API test. It runs in memory.
- Our client code for the external system is real. It makes its request as
  in production.
- The tool MSW takes the request before it goes to the network.
- MSW gives back the answer that the external system would give.
- A test never uses the network.
- A fake row uses the generated types of the external system.
- A call that the test did not declare makes the test fail.

## 9. The structure of a test

- Each test has three sections: Arrange, Act, Assert.
- A comment marks each section.
- The Act section is in the test. A helper does not hide it.
- One test proves one behaviour.
- A test does not depend on a different test.

## 10. The test data

- A test with about 5 fake rows or less declares them in its Arrange section.
- For more rows, a function makes the rows.
- A value that decides the result is in the test.
- A value that does not decide the result is a default of a builder.
- A builder is a function that makes one fake row with defaults.
- Each fake table has its own range of 100 ids. Example: 200 to 299.
- No two tables use the same range. Thus two ids never collide.
- A test does not declare a fake row that no check needs.
- Each builder has one copy.
- A builder for a fake row of Grocy goes in one shared library.
- A builder for a fake row of the Next API goes in `apps/web/src/testing/`,
  because that row uses the generated types of the web app.

## 11. The expected values

- Each check shows the source of its expected value.
- The source is a requirement, a spec, or an ADR.
- A value that only the current code gives is a fault.
- A comment above the check names the source. It starts with `Source:`.
- The expected value is a literal. The test does not calculate it.
- If no source gives the value, do not write the check. Ask the maintainer.

## 12. The name of a test

- The name of a test says only what its checks prove.
- The name says the condition and the result.
- The name does not say how the code does the work.

## 13. Background work and time

- Background work goes from a sender to a worker.
- The handoff is the point where the sender gives the work away.
- The behaviour of the sender ends at the handoff.
- A sender test checks the handoff. It checks nothing else about the work.
- If the handoff is a call inside the app, the sender test calls the public
  worker method after the handoff. The test checks only that the row changed.
- A worker test starts with the item of work in its Arrange section.
- A worker test calls the worker method that does the work, directly.
- A worker test has no sender and no request.
- A worker test checks that the worker did the work as the requirement says.
- The timer that starts the worker method is boilerplate. A test does not
  check it.
- The ADR of the feature says what the handoff is.
- If the handoff is a row in our database, the test uses the real database.
- If the handoff goes to a system that the app does not own, the test fakes
  that system.
- A test never crosses from one boundary into a different boundary. The one
  exception is the check of a handoff that is a call inside the app.
- A test never waits a fixed real time.
- A test never waits to prove that nothing occurs.

## 14. The failure paths

- Each behaviour that a requirement states has a test.
- Do not write a test for a branch that no requirement states. Ask the
  maintainer.
- Each controller method that calls Grocy has a test for a Grocy that
  answers 500.
- One test in the full suite covers a Grocy that does not answer. One is
  sufficient.
- Each other method that calls Grocy has only the test for the status 500.
- For an error, the test checks the exception that the method throws.
- The test does not check an HTTP status.
- A test of a known bug uses `test.fails` and a link to the bug issue.

## 15. How to run the tests

- Run the tests, the lint, and the type check through Nx.

## 16. Out of scope

- This record has no rules for the end-to-end tests.
