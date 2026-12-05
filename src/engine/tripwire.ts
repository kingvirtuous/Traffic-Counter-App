/**
 * Traffic Count — Virtual Counting-Line (Tripwire) Crossing Detector
 * Evaluates tracked vehicles against a horizontal counting line,
 * applies confidence & direction filters, and prevents duplicate counts.
 */

import { VehicleTracker } from './tracker';
import { CrossingEvent, TrackedVehicle, TripwireConfig } from './types';

export class TripwireDetector {
  private lastCrossedMsByTrack: Map<number, number> = new Map();

  public reset(): void {
    this.lastCrossedMsByTrack.clear();
  }

  public evaluate(
    tracks: TrackedVehicle[],
    tracker: VehicleTracker,
    config: TripwireConfig
  ): CrossingEvent[] {
    const events: CrossingEvent[] = [];
    const nowMs = Date.now();
    const debounceMs = Math.max(0, config.debounceSeconds) * 1000;

    for (const track of tracks) {
      if (track.crossed) continue;
      if (track.confidence < config.confidenceThreshold) continue;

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

      this.lastCrossedMsByTrack.set(track.trackingId, nowMs);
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
}
