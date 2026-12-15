/**
 * Traffic Count — Detection Stream Simulator
 * Generates realistic multi-lane moving vehicle detections so the
 * Tracker + Tripwire pipeline can be tested end-to-end in Expo Go
 * before connecting a native TFLite/ONNX frame processor or remote AI API.
 */

import type { VehicleCategory } from '@/src/constants';
import type { NormalizedBox, RawDetection } from './types';

/**
 * A frame source that yields vehicle detections. The live screen consumes this
 * interface so the simulated source can be swapped for a real on-device model
 * (e.g. TFLite via VisionCamera frame processor) without changing counting/UI.
 */
export interface DetectionSource {
  nextFrame(): RawDetection[];
}

interface SimulatedLaneVehicle {
  x: number;
  y: number;
  width: number;
  height: number;
  vy: number; // positive = inbound (top->bottom), negative = outbound
  category: VehicleCategory;
  confidence: number;
}

const CATEGORY_SPECS: {
  category: VehicleCategory;
  weight: number;
  w: number;
  h: number;
}[] = [
  { category: 'car', weight: 62, w: 0.16, h: 0.12 },
  { category: 'motorcycle', weight: 22, w: 0.09, h: 0.09 },
  { category: 'truck', weight: 11, w: 0.21, h: 0.17 },
  { category: 'bus', weight: 5, w: 0.20, h: 0.18 },
];

function pickRandomCategory() {
  const roll = Math.random() * 100;
  let acc = 0;
  for (const spec of CATEGORY_SPECS) {
    acc += spec.weight;
    if (roll <= acc) return spec;
  }
  return CATEGORY_SPECS[0];
}

export class SimulatedDetectorStream implements DetectionSource {
  private activeVehicles: SimulatedLaneVehicle[] = [];
  private tickCount = 0;

  public reset(): void {
    this.activeVehicles = [];
    this.tickCount = 0;
  }

  public nextFrame(): RawDetection[] {
    this.tickCount += 1;

    // Spawn a new vehicle every ~3-5 ticks (up to 4 simultaneous)
    if (this.activeVehicles.length < 4 && (this.tickCount % 4 === 1 || Math.random() < 0.25)) {
      const spec = pickRandomCategory();
      const inbound = Math.random() < 0.6;
      const laneX = inbound
        ? 0.12 + Math.random() * 0.28
        : 0.54 + Math.random() * 0.26;
      const speed = 0.045 + Math.random() * 0.03;

      this.activeVehicles.push({
        x: laneX,
        y: inbound ? 0.05 : 0.85,
        width: spec.w,
        height: spec.h,
        vy: inbound ? speed : -speed,
        category: spec.category,
        confidence: Math.round(84 + Math.random() * 14),
      });
    }

    // Advance vehicles and remove those out of frame
    this.activeVehicles = this.activeVehicles
      .map((v) => ({
        ...v,
        y: v.y + v.vy,
      }))
      .filter((v) => v.y > -0.1 && v.y < 1.05);

    return this.activeVehicles.map((v) => ({
      category: v.category,
      confidence: v.confidence,
      box: {
        x: v.x,
        y: v.y,
        width: v.width,
        height: v.height,
      },
    }));
  }
}
