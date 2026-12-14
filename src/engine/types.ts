/**
 * Traffic Count — AI Detection & Tracking Engine Types
 * Normalized coordinates [0..1] relative to frame width/height.
 */

import type { VehicleCategory } from '@/src/constants';
import type { CountingDirection } from '@/src/types';

export interface NormalizedBox {
  x: number; // left [0..1]
  y: number; // top [0..1]
  width: number; // [0..1]
  height: number; // [0..1]
}

export interface RawDetection {
  category: VehicleCategory;
  confidence: number; // 0..100
  box: NormalizedBox;
}

export interface TrackedVehicle {
  trackingId: number;
  category: VehicleCategory;
  confidence: number;
  box: NormalizedBox;
  centerX: number;
  centerY: number;
  prevCenterY: number;
  ageFrames: number;
  missedFrames: number;
  crossed: boolean;
  crossingDirection?: 'inbound' | 'outbound';
}

export interface TripwireConfig {
  lineY: number; // normalized [0..1], e.g. 0.52
  directionMode: CountingDirection;
  confidenceThreshold: number; // 0..100
  debounceSeconds: number;
  /**
   * Minimum number of frames a track must be observed before it is allowed to
   * count. Filters one-frame detector ghosts and unstable newborn tracks.
   * Defaults to 3 when omitted (matches the PC reference pipeline). Set to 1
   * to count on the first observation.
   */
  minHits?: number;
  /**
   * Cross-track duplicate guard window in seconds. When a *new* tracking ID
   * crosses the line shortly after another crossing of the same class at a
   * similar horizontal position, it is treated as the same vehicle after a
   * tracker ID switch and is not counted again. Set to 0 to disable.
   * Defaults to 1.0 s when omitted.
   */
  duplicateWindowSeconds?: number;
  /**
   * Maximum normalized horizontal distance (0..1) between two crossings for
   * the duplicate guard to consider them the same vehicle.
   * Defaults to 0.05 (5% of frame width) when omitted.
   */
  duplicateMaxX?: number;
}

export interface CrossingEvent {
  trackingId: number;
  category: VehicleCategory;
  confidence: number;
  direction: 'inbound' | 'outbound';
  timestamp: string;
}
