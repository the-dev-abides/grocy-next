// The Grocy objects endpoint filters with `query[]=active=1`. This function
// gives the rows that a fake Grocy answers for the URL of the request.
export function activeRowsOf<Row extends { active: number }>(
  rows: readonly Row[],
  requestUrl: string,
): Row[] {
  const { searchParams } = new URL(requestUrl);
  const filters = searchParams.getAll('query[]');
  return filters.includes('active=1')
    ? rows.filter((row) => row.active === 1)
    : [...rows];
}
