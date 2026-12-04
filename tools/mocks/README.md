# The Imposter mocks

This folder holds the two Imposter mocks of ADR 0015: the Grocy mock and the
Open Food Facts mock. Imposter serves only the end-to-end tests. The
integration tests do not use Imposter. MSW answers their HTTP calls inside the
test process. No test needs a real Grocy and no test needs the network.

## The Imposter CLI

The Imposter CLI starts a mock. The file `imposter-project.yaml` in each mock
folder pins the engine version and the CLI version. The engine is the native
engine, one binary with no runtime. The CLI downloads the engine on the first
start into `~/.imposter`. The development documentation names how to install
the CLI. CI downloads the pinned CLI with `.github/actions/install-imposter`
and checks its checksum.

To start one mock by hand, run this command from the repo root:

```sh
node tools/mocks/src/complete-grocy-spec.mjs
imposter up tools/mocks/grocy --port 18080
```

Stop it with `Ctrl+C`. The Open Food Facts mock starts the same way from
`tools/mocks/open-food-facts` and needs no script.

## The Grocy mock

The specification is the Grocy OpenAPI file in `docs/reference`. Grocy writes
five entity enums and the server path into the file when it serves it. The
copy in the reference folder refers to the five enums but does not hold them,
so a validator cannot load the copy. The script
`src/complete-grocy-spec.mjs` writes the copy with the five enums and the
server path to `grocy/grocy-openapi.json`. Git ignores that file. The
Playwright configuration runs the script before the mock starts.

The script also corrects the answer schemas that the products library reads.
The reference document makes every field of an answer optional, gives some
fields a wrong type, and does not hold some answers. The Grocy types of the
integration tests in `libs/shared/grocy-api` come from the copy, so the copy
says what Grocy 4.7.1 sends. Each correction is in
`src/correct-grocy-answers.mjs` or in a field list next to it, with a
comment that names the Grocy source file that proves it. Never correct the
copy in `docs/reference`. The script does not change a request schema, so
the request validation of the mock stays the same.

Request validation is on for every request. A request that does not match
the specification gets status 400 with the validation errors in the body. The
comment at the top of `grocy/grocy-config.yaml` lists the four places where
the specification differs from the Grocy code, and why none of them fails the
validation. It also names the one place that fails the validation: the body
of the generic object create and the generic object update is a `oneOf` over
nine entity shapes with no required field, so the script changes it to an
`anyOf` in the copy.

Each Grocy call has one static response file under `grocy/responses`,
matched on the path and the query. The mock holds no state. The mock serves
only the Grocy calls that the end-to-end tests make now: the master data
lists and the product list that the review queue page and the product list
page read. An end-to-end test that needs another Grocy call adds the
response file and the resource. The section below tells how.

A request that no resource matches gets the example from the specification,
not an error. A response that shows Grocy demo data, such as the product
"Cookies", means that the resource is missing.

### The fixture household

| Entity         | Rows                                                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Locations      | 1 Fridge, 2 Pantry, 3 Freezer                                                                                                           |
| Store          | 1 Supermarket                                                                                                                           |
| Product groups | 1 Dairy, 2 Snacks                                                                                                                       |
| Quantity units | 1 Can, 2 Pack, 3 Box, 4 Gram, 5 Kilogram, 6 Ounce, 7 Bag                                                                                |
| Products       | 1 Coca-Cola Original 330 ml, 2 Philadelphia Original 150 g, 3 Nutella Biscuits 304 g, 5 Yoghurt, 6 Yoghurt Strawberry 150 g, 7 Rice jar |

The Next API reads each list with the filter `query[]=active=1`. The
locations file and the products file hold only the active rows.

The table of the conversions holds three household conversions with no
product: 1 Box = 24 Cans, 1 Kilogram = 1000 Gram, and 1 Ounce = 28.349523125
Gram. It also holds the conversion 1 Box = 6 Packs of product 3. The
household conversion list of the Next API leaves out the row of product 3.

### To add a Grocy call

1. Write the response file under `grocy/responses`. Copy the shape from a
   real Grocy 4.7.1 answer. Grocy returns numbers as JSON numbers.
2. Add one resource to `grocy/grocy-config.yaml` with the path, the method,
   and the query or the path parameter value that selects the file.
   When a later read must show a value of the request, add a `capture` block
   to the resource that stores the value, and read it in a template with
   `${stores.<store>.<key>}`.
3. Start the mock by hand and call the resource with `curl`. Send the header
   `GROCY-API-KEY` and, for a body, `Content-Type: application/json`.

## The Open Food Facts mock

No end-to-end test looks up a code now, so the mock has no resource. An
end-to-end test that needs a lookup stores the live v3 record of its code
under `open-food-facts/responses` and adds one resource that serves it. The
API sends `GET /api/v3/product/{code}`. Match the resource on the path only.

To store one record, run this command from the repo root and format the
file with `pnpm nx format:write`:

```sh
curl -sSfL -o tools/mocks/open-food-facts/responses/product-3017620422003.json \
  'https://world.openfoodfacts.org/api/v3/product/3017620422003?product_type=all&fields=code,product_name,brands,quantity,product_quantity,product_quantity_unit,image_front_url,image_front_small_url,packagings,nutriments,nutrition_data_per,serving_size,serving_quantity,serving_quantity_unit,nutriscore_grade,nova_group,ecoscore_grade,ecoscore_score,nutrient_levels,ingredients_text,allergens_tags,traces_tags,additives_tags,ingredients_analysis_tags'
```

## The ports

| Process              | Port  |
| -------------------- | ----- |
| Grocy mock           | 18080 |
| Open Food Facts mock | 18081 |
| API                  | 13000 |
| Web app              | 14200 |

No test port is a development port. The API listens on port 3000 and the web
dev server on port 4200 in development. A test never touches them.
