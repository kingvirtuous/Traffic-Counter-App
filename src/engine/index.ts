/**
 * Traffic Count — Detection & Tracking Engine Barrel Export
 */

export * from './types';
export { VehicleTracker } from './tracker';
export { TripwireDetector } from './tripwire';
export { SimulatedDetectorStream } from './detector';
export type { DetectionSource } from './detector';
export {
  COCO_VEHICLE_CLASS_IDS,
  DETECTOR_MODEL,
  cocoClassToCategory,
} from './modelConfig';
