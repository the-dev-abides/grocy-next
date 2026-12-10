import type { UserEvent } from '@testing-library/user-event';

import { screen, waitFor, within } from '@testing-library/react';

// The body rows of the table, in the order on the screen. The first row of the
// table is the header row. The screen shows the table, because the jsdom
// window is 1024 px wide.
export async function tableRows(): Promise<HTMLElement[]> {
  const table = await screen.findByRole('table', { name: 'Pending scans' });
  return within(table).getAllByRole('row').slice(1);
}

// The one body row of the table that shows the text.
export async function tableRow(text: string): Promise<HTMLElement> {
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
