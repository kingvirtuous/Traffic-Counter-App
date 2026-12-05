/**
 * Traffic Count — AI Detection & Tracking Engine Types
 * Normalized coordinates [0..1] relative to frame width/height.
 */

import { VehicleCategory } from '@/src/constants';
import { CountingDirection } from '@/src/types';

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
}

export interface CrossingEvent {
  trackingId: number;
  category: VehicleCategory;
  confidence: number;
  direction: 'inbound' | 'outbound';
  timestamp: string;
}
