# shared-grocy-api

The TypeScript types of the Grocy API. The target `generate-types` writes
`src/grocy-api.ts` from the completed Grocy OpenAPI document that
`tools/mocks/src/complete-grocy-spec.mjs` builds. Git tracks the generated
file, as it tracks the Next API types of the web app. Never edit the
generated file by hand.

The Grocy OpenAPI document differs from what Grocy sends. For example, it
makes every field of a product optional, and it does not permit a `null`
description. The script corrects the answer schemas that the products
library reads, from the Grocy source at the tag `v4.7.1`. A corrected schema
has every field that Grocy sends as a required field, so a fake row in a
test is a full row. To correct one more answer, change
`tools/mocks/src/correct-grocy-answers.mjs` and run the target again:

```sh
pnpm exec nx run shared-grocy-api:generate-types
```

The products library, the review queue library, and the API app fake Grocy in
their tests. Each one imports the types from this library with `import type`,
as a dev dependency. The type check then finds a fake Grocy answer that
differs from the Grocy API.

The library reads no environment variable.
