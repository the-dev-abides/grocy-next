import { screen } from '@testing-library/react';

// The screen has two fields with the label "Code": one for a phone and one
// from the `lg` width up. CSS hides one of them in a browser, but jsdom does
// not load the CSS. Both fields do the same work, so the tests use the first.
export function codeField(): HTMLElement {
  const [field] = screen.getAllByRole('textbox', { name: 'Code' });
  if (field === undefined) {
    throw new Error('The page has no field with the label "Code".');
  }
  return field;
}

// The list of the scans of this session.
export function scanSessionList(): HTMLElement {
  return screen.getByRole('list', { name: 'Scans of this session' });
}
