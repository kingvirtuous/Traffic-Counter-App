/**
 * Traffic Count — Virtual Counting-Line (Tripwire) Crossing Detector
 * Evaluates tracked vehicles against a horizontal counting line,
 * applies confidence & direction filters, and prevents duplicate counts.
 *
 * Two layers protect against double counting:
 *   1. Per-track: a track may only be counted once (`crossed` flag).
 *   2. Cross-track: a new tracking ID that crosses shortly after another
 *      crossing of the same class / direction / horizontal position is treated
 *      as the same physical vehicle after an occlusion (tracker ID switch).
 */

import { VehicleTracker } from './tracker';
import type { CrossingEvent, TrackedVehicle, TripwireConfig } from './types';

/** App default: the live loop runs ~5–6 processed frames/s, so a track is
 *  forgotten after ~0.9 s (`maxMissedFrames = 5`). A 1 s window covers ID
 *  switches without swallowing normally spaced vehicles. */
const DEFAULT_DUPLICATE_WINDOW_SECONDS = 1.0;
const DEFAULT_DUPLICATE_MAX_X = 0.05;
const DEFAULT_MIN_HITS = 3;

interface RecentCrossing {
  atMs: number;
  centerX: number;
  category: TrackedVehicle['category'];
  direction: 'inbound' | 'outbound';
}

export class TripwireDetector {
  private lastCrossedMsByTrack: Map<number, number> = new Map();
  private recentCrossings: RecentCrossing[] = [];
  private suppressedCount = 0;

  public reset(): void {
    this.lastCrossedMsByTrack.clear();
    this.recentCrossings = [];
    this.suppressedCount = 0;
  }

  /** Number of crossings ignored by the cross-track duplicate guard. */
  public getSuppressedCount(): number {
    return this.suppressedCount;
  }

  /**
   * @param nowMs Clock used for debounce / duplicate timing. Defaults to
   *   `Date.now()`. For recorded video, pass the source video timestamp so the
   *   guards run on video time rather than wall-clock time.
   */
  public evaluate(
    tracks: TrackedVehicle[],
    tracker: VehicleTracker,
    config: TripwireConfig,
    nowMs: number = Date.now()
  ): CrossingEvent[] {
    const events: CrossingEvent[] = [];
    const debounceMs = Math.max(0, config.debounceSeconds) * 1000;
    const minHits = Math.max(1, Math.round(config.minHits ?? DEFAULT_MIN_HITS));
    const duplicateWindowMs =
      Math.max(
        0,
        config.duplicateWindowSeconds ?? DEFAULT_DUPLICATE_WINDOW_SECONDS
      ) * 1000;
    const duplicateMaxX = Math.max(
      0,
      config.duplicateMaxX ?? DEFAULT_DUPLICATE_MAX_X
    );

    this.pruneRecentCrossings(nowMs, duplicateWindowMs);

    for (const track of tracks) {
      if (track.crossed) continue;
      if (track.confidence < config.confidenceThreshold) continue;
      if (track.ageFrames < minHits) continue;

      const crossedInbound =
        track.prevCenterY < config.lineY && track.centerY >= config.lineY;
      const crossedOutbound =
        track.prevCenterY > config.lineY && track.centerY <= config.lineY;

      if (!crossedInbound && !crossedOutbound) continue;

      const direction: 'inbound' | 'outbound' = crossedInbound
        ? 'inbound'
        : 'outbound';

      if (
        config.directionMode !== 'bidirectional' &&
        config.directionMode !== direction
      ) {
        continue;
      }

      const lastMs = this.lastCrossedMsByTrack.get(track.trackingId);
      if (lastMs !== undefined && nowMs - lastMs < debounceMs) {
        continue;
      }

      // Duplicate guard: a tracker ID switch can double-count the same
      // physical vehicle right after an occlusion. Suppress the crossing but
      // still mark the track so it is not evaluated again.
      if (
        this.isDuplicateCrossing(track, direction, duplicateMaxX)
      ) {
        this.suppressedCount += 1;
        this.lastCrossedMsByTrack.set(track.trackingId, nowMs);
        tracker.markCrossed(track.trackingId, direction);
        continue;
      }

      this.lastCrossedMsByTrack.set(track.trackingId, nowMs);
      this.recentCrossings.push({
        atMs: nowMs,
        centerX: track.centerX,
        category: track.category,
        direction,
      });
      tracker.markCrossed(track.trackingId, direction);

      events.push({
        trackingId: track.trackingId,
        category: track.category,
        confidence: track.confidence,
        direction,
        timestamp: new Date(nowMs).toISOString(),
      });
    }

    return events;
  }

  private pruneRecentCrossings(nowMs: number, windowMs: number): void {
    if (windowMs <= 0) {
      this.recentCrossings = [];
      return;
    }

    const cutoff = nowMs - windowMs;
    let firstFresh = 0;
    while (
      firstFresh < this.recentCrossings.length &&
      this.recentCrossings[firstFresh].atMs < cutoff
    ) {
      firstFresh += 1;
    }
    if (firstFresh > 0) {
      this.recentCrossings.splice(0, firstFresh);
    }
  }

  private isDuplicateCrossing(
    track: TrackedVehicle,
    direction: 'inbound' | 'outbound',
    maxX: number
  ): boolean {
    for (let i = this.recentCrossings.length - 1; i >= 0; i -= 1) {
      const previous = this.recentCrossings[i];
      if (previous.category !== track.category) continue;
      if (previous.direction !== direction) continue;
      if (Math.abs(previous.centerX - track.centerX) <= maxX) {
        return true;
      }
    }
    return false;
  }
}
