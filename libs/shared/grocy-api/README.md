# shared-grocy-api

The TypeScript types of the Grocy API. The target `generate-types` writes
`src/grocy-api.ts` from the completed Grocy OpenAPI document that
`tools/mocks/src/complete-grocy-spec.mjs` builds. Git tracks the generated
file, as it tracks the Next API types of the web app.

The products library, the review queue library, and the API app fake Grocy in
their tests. Each one imports the types from this library with `import type`,
as a dev dependency. The type check then finds a fake Grocy answer that
differs from the Grocy API.

The library reads no environment variable.
