/**
 * Traffic Count — Multi-Object Centroid + IoU Tracker
 * Associates frame-to-frame vehicle detections with persistent tracking IDs
 * to prevent double-counting.
 */

import type { NormalizedBox, RawDetection, TrackedVehicle } from './types';

function computeIoU(a: NormalizedBox, b: NormalizedBox): number {
  const xA = Math.max(a.x, b.x);
  const yA = Math.max(a.y, b.y);
  const xB = Math.min(a.x + a.width, b.x + b.width);
  const yB = Math.min(a.y + a.height, b.y + b.height);

  const interArea = Math.max(0, xB - xA) * Math.max(0, yB - yA);
  if (interArea <= 0) return 0;

  const areaA = a.width * a.height;
  const areaB = b.width * b.height;
  const union = areaA + areaB - interArea;
  return union > 0 ? interArea / union : 0;
}

function centerOf(box: NormalizedBox): { cx: number; cy: number } {
  return {
    cx: box.x + box.width / 2,
    cy: box.y + box.height / 2,
  };
}

export class VehicleTracker {
  private nextId = 1;
  private tracks: Map<number, TrackedVehicle> = new Map();
  private readonly maxMissedFrames: number;
  private readonly maxCentroidDist: number;

  constructor(maxMissedFrames = 5, maxCentroidDist = 0.18) {
    this.maxMissedFrames = maxMissedFrames;
    this.maxCentroidDist = maxCentroidDist;
  }

  public reset(): void {
    this.nextId = 1;
    this.tracks.clear();
  }

  public update(detections: RawDetection[]): TrackedVehicle[] {
    const unmatchedDetections = new Set(detections.map((_, idx) => idx));
    const updatedTracks: Map<number, TrackedVehicle> = new Map();

    // Match existing tracks by IoU + centroid proximity
    for (const [id, track] of this.tracks.entries()) {
      let bestIdx = -1;
      let bestScore = 0;

      for (const idx of unmatchedDetections) {
        const det = detections[idx];
        const { cx, cy } = centerOf(det.box);
        const dist = Math.hypot(cx - track.centerX, cy - track.centerY);
        const iou = computeIoU(track.box, det.box);

        if (dist <= this.maxCentroidDist || iou > 0.15) {
          const score = iou * 2 + Math.max(0, 1 - dist / this.maxCentroidDist);
          if (score > bestScore) {
            bestScore = score;
            bestIdx = idx;
          }
        }
      }

      if (bestIdx !== -1) {
        unmatchedDetections.delete(bestIdx);
        const det = detections[bestIdx];
        const { cx, cy } = centerOf(det.box);
        updatedTracks.set(id, {
          ...track,
          category: det.category,
          confidence: det.confidence,
          box: det.box,
          prevCenterY: track.centerY,
          centerX: cx,
          centerY: cy,
          ageFrames: track.ageFrames + 1,
          missedFrames: 0,
        });
      } else if (track.missedFrames + 1 <= this.maxMissedFrames) {
        updatedTracks.set(id, {
          ...track,
          prevCenterY: track.centerY,
          missedFrames: track.missedFrames + 1,
        });
      }
    }

    // Create new tracks for unmatched detections
    for (const idx of unmatchedDetections) {
      const det = detections[idx];
      const { cx, cy } = centerOf(det.box);
      const id = this.nextId++;
      updatedTracks.set(id, {
        trackingId: id,
        category: det.category,
        confidence: det.confidence,
        box: det.box,
        centerX: cx,
        centerY: cy,
        prevCenterY: cy,
        ageFrames: 1,
        missedFrames: 0,
        crossed: false,
      });
    }

    this.tracks = updatedTracks;
    return Array.from(this.tracks.values()).filter((t) => t.missedFrames === 0);
  }

  public markCrossed(
    trackingId: number,
    direction: 'inbound' | 'outbound'
  ): void {
    const track = this.tracks.get(trackingId);
    if (track) {
      track.crossed = true;
      track.crossingDirection = direction;
    }
  }
}
