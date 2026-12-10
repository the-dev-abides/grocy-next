import type { UserEvent } from '@testing-library/user-event';

import { screen, waitFor, within } from '@testing-library/react';

// The time limit for the first draw of the page. The tests use only the CPU.
// A CPU profile shows these values:
// - The first test of a spec file uses about 1.1 s of CPU. A later test uses
//   about 0.4 s. In the first test, the code is not compiled yet and the caches
//   of jsdom are empty.
// - Each fake answer comes in 30 ms or less. The CPU is idle for less than 5 %
//   of the test. Thus no call waits and no handler stops.
// A busy machine makes the first draw two or three times longer. The default
// limit of 1 s is then too short. The limit is less than the 5 s of a test, so
// a failure shows the page.
const FIRST_DRAW_MS = 4000;

// The body rows of the table, in the order on the screen. The first row of the
// table is the header row. The screen shows the table, because the jsdom
// window is 1024 px wide. A query by role calculates the role and the
// visibility of each element. In jsdom, this is slow. A wait runs its query
// again after each change of the page, so a query by role in a wait takes the
// CPU from the first draw. Thus the wait uses a fast query by label, and the
// query by role runs after it.
export async function tableRows(): Promise<HTMLElement[]> {
  await screen.findAllByLabelText(
    'Pending scans',
    {},
    { timeout: FIRST_DRAW_MS },
  );
  const table = screen.getByRole('table', { name: 'Pending scans' });
  return within(table).getAllByRole('row').slice(1);
}

// The one body row of the table that shows the text. As in `tableRows`, the
// wait for the first draw uses a fast query, here by text.
export async function tableRow(text: string): Promise<HTMLElement> {
  await screen.findAllByText(text, {}, { timeout: FIRST_DRAW_MS });
  return waitFor(async () => {
    const rows = await tableRows();
    const row = rows.find(
      (candidate) => within(candidate).queryByText(text) !== null,
    );
    if (row === undefined) {
      throw new Error(`No table row shows "${text}".`);
    }
    return row;
  });
}

// The names of the shown rows, in the order on the screen. The checkbox of
// each row has the label "Check" and the name of the row. The row of an empty
// queue has no checkbox and no name.
export async function shownNames(): Promise<string[]> {
  const rows = await tableRows();
  return rows
    .map((row) => within(row).queryByRole('checkbox'))
    .filter((checkbox) => checkbox !== null)
    .map((checkbox) => {
      return (checkbox.getAttribute('aria-label') ?? '').replace(
        /^Check /u,
        '',
      );
    });
}

// The user opens the select with the label and picks the choice.
export async function pickChoice(
  user: UserEvent,
  label: string,
  choice: string,
): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: choice }));
}
