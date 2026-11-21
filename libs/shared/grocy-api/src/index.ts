// The TypeScript types of the Grocy API. The target `generate-types` writes
// `grocy-api.ts` from the completed Grocy OpenAPI document. A fake Grocy
// answer in a test gets its type from here, so the type check finds a fake
// answer that differs from the Grocy API.
export type * from './grocy-api.ts';
