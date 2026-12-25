/**
 * What is typed in the calculator goes with it into its own window.
 *
 *   npx tsx tools/calculator-kept-test.ts
 */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { calculatorQuery, forgetKept, isKept, packKept, unpackKept, useKept } from '../src/renderer/src/calculators/kept.js';

const read = (name: string, initial: unknown): unknown => {
  let value: unknown;
  const Probe = () => {
    [value] = useKept(name, initial);
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return value;
};

read('mode', 'lens');
read('expression', "60 × 40′ + 5%");
read('history', [{ expression: '6*7', result: 42 }]);
const query = calculatorQuery('imperial', 7200, 4800, 'dark', { roomCeiling: 2160, canPlace: true, withTyped: true });

// The main process keeps only these characters, up to 8000 of them.
assert.equal(query.replace(/[^\w=&.%-]/g, '').slice(0, 8000), query, 'the address survives the main process unchanged');
const params = new URLSearchParams(query);
assert.equal(params.get('c'), '2160', 'the ceiling goes along');
assert.equal(params.get('place'), '1');

forgetKept('mode', 'expression', 'history');
assert.equal(isKept('mode'), false);
unpackKept(params.get('kept')!);
assert.equal(read('mode', 'quick'), 'lens');
assert.equal(read('expression', ''), "60 × 40′ + 5%");
assert.deepEqual(read('history', []), [{ expression: '6*7', result: 42 }]);

unpackKept('not base64 !!');
assert.equal(read('mode', 'quick'), 'lens', 'unreadable text changes nothing');
assert.ok(packKept().match(/^[\w-]+$/));
assert.equal(new URLSearchParams(calculatorQuery('metric', undefined, undefined, 'light')).get('kept'), null);
console.log('calculator: typed values survive the move to its own window');
