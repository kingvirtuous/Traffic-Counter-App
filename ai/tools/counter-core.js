/**
 * Traffic Count — ground-truth counter core.
 *
 * Pure, framework-free logic so it can be unit-tested with Node and reused by
 * the browser tool. No DOM access in this file.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CounterCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CLASSES = ['car', 'motorcycle', 'bus', 'truck'];

  var CLASS_LABELS = {
    car: 'Car',
    motorcycle: 'Motorcycle',
    bus: 'Bus',
    truck: 'Truck',
  };

  function createCounter() {
    var state = { car: 0, motorcycle: 0, bus: 0, truck: 0, history: [] };
    return state;
  }

  function assertClass(category) {
    if (CLASSES.indexOf(category) === -1) {
      throw new Error('Unknown vehicle class: ' + category);
    }
  }

  function addCount(state, category) {
    assertClass(category);
    state[category] += 1;
    state.history.push(category);
    return state;
  }

  function undo(state) {
    if (!state.history.length) return null;
    var last = state.history.pop();
    if (state[last] > 0) state[last] -= 1;
    return last;
  }

  function reset(state) {
    CLASSES.forEach(function (category) {
      state[category] = 0;
    });
    state.history.length = 0;
    return state;
  }

  function total(state) {
    return CLASSES.reduce(function (sum, category) {
      return sum + (state[category] || 0);
    }, 0);
  }

  function normalizeClip(clip) {
    return String(clip == null ? '' : clip)
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\.\//, '');
  }

  function csvHeader() {
    return [
      'clip',
      'expected_total',
      'expected_cars',
      'expected_motorcycles',
      'expected_buses',
      'expected_trucks',
    ].join(',');
  }

  function toCsvRow(clip, state) {
    var normalized = normalizeClip(clip);
    if (!normalized) {
      throw new Error('Clip path is required (for example samples/highway.mp4)');
    }
    if (normalized.indexOf(',') !== -1) {
      throw new Error('Clip path must not contain a comma');
    }
    return [
      normalized,
      total(state),
      state.car,
      state.motorcycle,
      state.bus,
      state.truck,
    ].join(',');
  }

  return {
    CLASSES: CLASSES,
    CLASS_LABELS: CLASS_LABELS,
    createCounter: createCounter,
    addCount: addCount,
    undo: undo,
    reset: reset,
    total: total,
    normalizeClip: normalizeClip,
    csvHeader: csvHeader,
    toCsvRow: toCsvRow,
  };
});
