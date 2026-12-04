import { codeForms } from './code-forms.ts';

// This file tests the code forms rule directly, as the maintainer approved
// for a pure rule function. A direct test is correct here for two reasons.
// The function is pure: it reads nothing and changes nothing outside its
// input, so the test needs no fake. The rule has many cases, and a route test
// for each case is slow.

describe('the code forms rule', () => {
  // Arrange
  // Each line is one code and its forms, the code as scanned first. A 12-digit
  // code and its 13-digit form with a leading zero are the forms of each
  // other. Every other code has one form.
  it.each([
    {
      code: '0049000006346',
      forms: ['0049000006346', '049000006346'],
      kind: 'a 13-digit code with a leading zero',
    },
    {
      code: '049000006346',
      forms: ['049000006346', '0049000006346'],
      kind: 'a 12-digit code',
    },
    {
      code: '5449000000996',
      forms: ['5449000000996'],
      kind: 'a 13-digit code with no leading zero',
    },
    { code: '96385074', forms: ['96385074'], kind: 'an 8-digit code' },
    {
      code: '00049000006346',
      forms: ['00049000006346'],
      kind: 'a 14-digit code',
    },
    { code: '4011', forms: ['4011'], kind: 'a typed produce code' },
    { code: 'grcy:p:1', forms: ['grcy:p:1'], kind: 'a Grocycode' },
    {
      code: '04900000634A',
      forms: ['04900000634A'],
      kind: 'a code with a letter among twelve characters',
    },
  ])('gives $kind the forms $forms', ({ code, forms }) => {
    // Act
    const result = codeForms(code);

    // Assert
    expect(result).toStrictEqual(forms);
  });
});
