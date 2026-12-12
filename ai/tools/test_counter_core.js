/**
 * Node test for counter-core.js (no browser needed).
 * Run from the repo root:
 *   node ai\tools\test_counter_core.js
 */
'use strict';

const core = require('./counter-core.js');

let failures = 0;

function check(name, condition) {
  if (condition) {
    console.log('PASS ' + name);
  } else {
    failures += 1;
    console.log('FAIL ' + name);
  }
}

// Empty counter
let state = core.createCounter();
check('starts at zero', core.total(state) === 0);
check('classes are the expected four', core.CLASSES.join(',') === 'car,motorcycle,bus,truck');

// Add counts
core.addCount(state, 'car');
core.addCount(state, 'car');
core.addCount(state, 'truck');
check('car count', state.car === 2);
check('truck count', state.truck === 1);
check('total', core.total(state) === 3);
check('history length', state.history.length === 3);

// Undo
const undone = core.undo(state);
check('undo returns last class', undone === 'truck');
check('undo decrements', state.truck === 0);
check('total after undo', core.total(state) === 2);

// Undo everything, then undo again is safe
core.undo(state);
core.undo(state);
check('undo past zero returns null', core.undo(state) === null);
check('total stays zero', core.total(state) === 0);

// Reset
core.addCount(state, 'bus');
core.addCount(state, 'motorcycle');
core.reset(state);
check('reset clears counts', core.total(state) === 0);
check('reset clears history', state.history.length === 0);

// CSV row
state = core.createCounter();
core.addCount(state, 'car');
core.addCount(state, 'motorcycle');
core.addCount(state, 'bus');
core.addCount(state, 'truck');
const row = core.toCsvRow('samples/highway.mp4', state);
check(
  'csv row matches benchmark format',
  row === 'samples/highway.mp4,4,1,1,1,1'
);

// Path normalisation
check(
  'backslashes become slashes',
  core.normalizeClip('samples\\highway.mp4') === 'samples/highway.mp4'
);
check(
  'leading ./ removed',
  core.normalizeClip('./samples/a.mp4') === 'samples/a.mp4'
);

// Validation
let threwEmpty = false;
try {
  core.toCsvRow('   ', state);
} catch (error) {
  threwEmpty = true;
}
check('empty clip path rejected', threwEmpty);

let threwComma = false;
try {
  core.toCsvRow('a,b.mp4', state);
} catch (error) {
  threwComma = true;
}
check('comma in clip path rejected', threwComma);

let threwClass = false;
try {
  core.addCount(state, 'plane');
} catch (error) {
  threwClass = true;
}
check('unknown class rejected', threwClass);

// Header matches benchmark.py's expected manifest columns
check(
  'csv header matches benchmark.py',
  core.csvHeader() ===
    'clip,expected_total,expected_cars,expected_motorcycles,expected_buses,expected_trucks'
);

console.log('');
if (failures === 0) {
  console.log('ALL CHECKS PASSED');
  process.exit(0);
} else {
  console.log(failures + ' CHECK(S) FAILED');
  process.exit(1);
}
