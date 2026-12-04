import { proposePurchaseUnit } from './purchase-unit-proposal';

// This file tests the purchase unit proposal directly, as the maintainer
// approved for a pure rule function. A direct test is correct here for two
// reasons. The function is pure: it reads nothing and changes nothing outside
// its inputs, so the test needs no fake. The rule has many cases, and a page
// test for each case is slow.

const CAN = { id: 301, name: 'Can' };
const PACK = { id: 302, name: 'Pack' };
const GRAM = { id: 304, name: 'Gram' };
const BOTTLE = { id: 307, name: 'Bottle' };
const BAG = { id: 309, name: 'Bag' };

describe('the purchase unit proposal of the short product form', () => {
  // Arrange
  // Each line is one label quantity text, the package shapes of Open Food
  // Facts, the quantity units of the household, and the unit that the rule
  // proposes. The lookup of UPC 196633911698 gives the label 4.45kg and the
  // package shape en:bag.
  it.each([
    {
      label: '750 ml bottle',
      proposal: BOTTLE.id,
      rule: 'the household unit of the package word on the label',
      shapes: [],
      units: [PACK, BOTTLE],
    },
    {
      label: '6 x 330 ml cans',
      proposal: CAN.id,
      rule: 'the household unit of a package word in the plural',
      shapes: [],
      units: [PACK, CAN],
    },
    {
      label: '4.45kg',
      proposal: BAG.id,
      rule: 'the household unit of the package shape when the label names no package',
      shapes: ['en:bag'],
      units: [PACK, BAG],
    },
    {
      label: '750 ml bottle',
      proposal: BOTTLE.id,
      rule: 'the package word on the label before the package shape',
      shapes: ['en:box'],
      units: [BOTTLE, BAG, PACK],
    },
    {
      label: '4.45kg',
      proposal: PACK.id,
      rule: 'the pack when the household has no unit of the package shape',
      shapes: ['en:bag'],
      units: [CAN, PACK],
    },
    {
      label: '4.45kg',
      proposal: PACK.id,
      rule: 'the pack when the package shape names no package of the list',
      shapes: ['en:film'],
      units: [BAG, PACK],
    },
    {
      label: '415g',
      proposal: PACK.id,
      rule: 'the pack when the label names no package',
      shapes: [],
      units: [CAN, PACK],
    },
    {
      label: null,
      proposal: PACK.id,
      rule: 'the pack when the product has no label',
      shapes: [],
      units: [CAN, PACK],
    },
    {
      label: '415g',
      proposal: null,
      rule: 'nothing when the household has no unit of the package list',
      shapes: [],
      units: [CAN, GRAM],
    },
    {
      label: '415g',
      proposal: null,
      rule: 'nothing when the quantity units are not loaded',
      shapes: [],
      units: undefined,
    },
  ])('proposes $rule', ({ label, proposal, shapes, units }) => {
    // Act
    const result = proposePurchaseUnit(label, shapes, units);

    // Assert
    expect(result).toBe(proposal);
  });
});
