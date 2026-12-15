/**
 * Tripwire duplicate-count guard — dependency-free tests.
 *
 * Run with:
 *   scripts\test-engine.bat
 *
 * These tests exercise the pure counting rules: per-track count-once and the
 * cross-track duplicate guard that handles tracker ID switches.
 */

import { TripwireDetector } from '../tripwire';
import { VehicleTracker } from '../tracker';
import type {
  RawDetection,
  TrackedVehicle,
  TripwireConfig,
} from '../types';

let checks = 0;
let failures = 0;

function check(name: string, condition: boolean): void {
  checks += 1;
  if (condition) {
    console.log('PASS ' + name);
  } else {
    failures += 1;
    console.log('FAIL ' + name);
  }
}

/**
 * The tripwire only calls `tracker.markCrossed`; the tests drive the track
 * objects directly, so a no-op tracker keeps the test focused on the guard.
 */
const noopTracker = {
  markCrossed(): void {},
} as unknown as VehicleTracker;

interface TrackOptions {
  trackingId?: number;
  category?: TrackedVehicle['category'];
  centerX?: number;
  prevCenterY?: number;
  centerY?: number;
  confidence?: number;
  crossed?: boolean;
  ageFrames?: number;
}

function makeTrack(options: TrackOptions = {}): TrackedVehicle {
  const centerX = options.centerX ?? 0.45;
  return {
    trackingId: options.trackingId ?? 1,
    category: options.category ?? 'car',
    confidence: options.confidence ?? 90,
    box: {
      x: Math.max(0, centerX - 0.05),
      y: 0.4,
      width: 0.1,
      height: 0.1,
    },
    centerX,
    centerY: options.centerY ?? 0.55,
    prevCenterY: options.prevCenterY ?? 0.45,
    ageFrames: options.ageFrames ?? 10,
    missedFrames: 0,
    crossed: options.crossed ?? false,
  };
}

function makeConfig(overrides: Partial<TripwireConfig> = {}): TripwireConfig {
  return {
    lineY: 0.5,
    directionMode: 'bidirectional',
    confidenceThreshold: 50,
    debounceSeconds: 0,
    duplicateWindowSeconds: 1.0,
    duplicateMaxX: 0.05,
    ...overrides,
  };
}

// 1. A normal crossing is counted.
{
  const detector = new TripwireDetector();
  const events = detector.evaluate([makeTrack()], noopTracker, makeConfig(), 1000);
  check('counts a normal inbound crossing', events.length === 1);
  check('event carries the inbound direction', events[0]?.direction === 'inbound');
}

// 2. The same track is never counted twice.
{
  const detector = new TripwireDetector();
  const track = makeTrack();
  detector.evaluate([track], noopTracker, makeConfig(), 1000);
  track.crossed = true;
  const again = detector.evaluate([track], noopTracker, makeConfig(), 1100);
  check('same track is not counted twice', again.length === 0);
}

// 3. A tracker ID switch at the same position shortly after is suppressed.
{
  const detector = new TripwireDetector();
  detector.evaluate(
    [makeTrack({ trackingId: 1 })],
    noopTracker,
    makeConfig(),
    1000
  );
  const switched = detector.evaluate(
    [makeTrack({ trackingId: 2 })],
    noopTracker,
    makeConfig(),
    1600
  );
  check('ID switch at same x is suppressed', switched.length === 0);
  check('suppressed counter increments', detector.getSuppressedCount() === 1);
}

// 4. A crossing in another lane is not suppressed.
{
  const detector = new TripwireDetector();
  detector.evaluate(
    [makeTrack({ trackingId: 1, centerX: 0.45 })],
    noopTracker,
    makeConfig(),
    1000
  );
  const otherLane = detector.evaluate(
    [makeTrack({ trackingId: 2, centerX: 0.65 })],
    noopTracker,
    makeConfig(),
    1600
  );
  check('crossing in a different lane is counted', otherLane.length === 1);
  check(
    'no suppression for a different lane',
    detector.getSuppressedCount() === 0
  );
}

// 5. A crossing after the guard window is not suppressed.
{
  const detector = new TripwireDetector();
  detector.evaluate([makeTrack({ trackingId: 1 })], noopTracker, makeConfig(), 1000);
  const later = detector.evaluate(
    [makeTrack({ trackingId: 2 })],
    noopTracker,
    makeConfig(),
    2600
  );
  check('crossing outside the guard window is counted', later.length === 1);
  check(
    'no suppression outside the guard window',
    detector.getSuppressedCount() === 0
  );
}

// 6. A different vehicle class at the same position is not suppressed.
{
  const detector = new TripwireDetector();
  detector.evaluate([makeTrack({ trackingId: 1 })], noopTracker, makeConfig(), 1000);
  const motorcycle = detector.evaluate(
    [makeTrack({ trackingId: 2, category: 'motorcycle' })],
    noopTracker,
    makeConfig(),
    1600
  );
  check('different vehicle class is counted', motorcycle.length === 1);
  check(
    'no suppression for a different class',
    detector.getSuppressedCount() === 0
  );
}

// 7. An outbound crossing at the same position is not suppressed.
{
  const detector = new TripwireDetector();
  detector.evaluate([makeTrack({ trackingId: 1 })], noopTracker, makeConfig(), 1000);
  const outbound = detector.evaluate(
    [
      makeTrack({
        trackingId: 2,
        prevCenterY: 0.55,
        centerY: 0.45,
      }),
    ],
    noopTracker,
    makeConfig(),
    1600
  );
  check('different crossing direction is counted', outbound.length === 1);
  check(
    'no suppression for a different direction',
    detector.getSuppressedCount() === 0
  );
}

// 8. The duplicate guard can be disabled with a zero window.
{
  const detector = new TripwireDetector();
  const config = makeConfig({ duplicateWindowSeconds: 0 });
  detector.evaluate([makeTrack({ trackingId: 1 })], noopTracker, config, 1000);
  const second = detector.evaluate(
    [makeTrack({ trackingId: 2 })],
    noopTracker,
    config,
    1600
  );
  check('guard disabled allows the second crossing', second.length === 1);
  check(
    'guard disabled never suppresses',
    detector.getSuppressedCount() === 0
  );
}

// 9. reset() clears the duplicate memory and the counter.
{
  const detector = new TripwireDetector();
  detector.evaluate([makeTrack({ trackingId: 1 })], noopTracker, makeConfig(), 1000);
  detector.evaluate([makeTrack({ trackingId: 2 })], noopTracker, makeConfig(), 1600);
  detector.reset();
  const afterReset = detector.evaluate(
    [makeTrack({ trackingId: 3 })],
    noopTracker,
    makeConfig(),
    2000
  );
  check('reset clears duplicate memory', afterReset.length === 1);
  check('reset clears suppressed counter', detector.getSuppressedCount() === 0);
}

// 10. A track below minHits is not counted (ghost/unstable track guard).
{
  const detector = new TripwireDetector();
  const config = makeConfig({ minHits: 3 });
  const young = makeTrack({ trackingId: 1, ageFrames: 2 });
  const events = detector.evaluate([young], noopTracker, config, 1000);
  check('track below minHits is not counted', events.length === 0);
}

{
  const detector = new TripwireDetector();
  const config = makeConfig({ minHits: 3 });
  const mature = makeTrack({ trackingId: 1, ageFrames: 3 });
  const events = detector.evaluate([mature], noopTracker, config, 1000);
  check('track at minHits is counted', events.length === 1);
}

{
  const detector = new TripwireDetector();
  const config = makeConfig({ minHits: 1 });
  const newborn = makeTrack({ trackingId: 1, ageFrames: 1 });
  const events = detector.evaluate([newborn], noopTracker, config, 1000);
  check('minHits=1 restores first-observation counting', events.length === 1);
}

{
  const detector = new TripwireDetector();
  // Default minHits is 3.
  const newborn = makeTrack({ trackingId: 1, ageFrames: 1 });
  const events = detector.evaluate([newborn], noopTracker, makeConfig(), 1000);
  check('default minHits blocks a one-frame track', events.length === 0);
}

// 11. End-to-end with the real VehicleTracker: an ID switch after an occlusion
//     must not produce a second count.
{
  const tracker = new VehicleTracker();
  const detector = new TripwireDetector();
  const config = makeConfig({ debounceSeconds: 1.5 });

  const detection = (yTop: number): RawDetection => ({
    category: 'car',
    confidence: 90,
    box: { x: 0.4, y: yTop, width: 0.1, height: 0.1 },
  });

  let counted = 0;
  const step = (detections: RawDetection[], nowMs: number): void => {
    const tracks = tracker.update(detections);
    counted += detector.evaluate(tracks, tracker, config, nowMs).length;
  };

  step([detection(0.3)], 1000); // age 1, center y 0.35
  step([detection(0.4)], 1100); // age 2, center y 0.45
  step([detection(0.5)], 1200); // age 3, center y 0.55 crosses the 0.5 line
  check('real tracker: crossing is counted', counted === 1);

  for (let i = 0; i < 6; i += 1) {
    step([], 1300 + i * 100); // lose the track (maxMissedFrames = 5)
  }

  step([detection(0.3)], 1900); // reacquired as a new track ID, age 1
  step([detection(0.4)], 2000); // age 2
  step([detection(0.5)], 2100); // age 3, crosses 0.9 s after first count
  check('real tracker: ID switch is not counted twice', counted === 1);
  check(
    'real tracker: suppression is recorded',
    detector.getSuppressedCount() === 1
  );
}

console.log('');
if (failures === 0) {
  console.log(`ALL ${checks} CHECKS PASSED`);
} else {
  throw new Error(`${failures} of ${checks} CHECK(S) FAILED`);
}
