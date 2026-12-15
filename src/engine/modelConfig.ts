import type { VehicleCategory } from '@/src/constants';

/**
 * On-device vehicle detector contract.
 *
 * The model is a COCO-trained YOLO detector exported for mobile inference.
 * Only the four road-vehicle classes below are counted; all others are ignored.
 *
 * TFLite is the target runtime for Android (react-native-fast-tflite).
 * TFLite export is not supported on Windows by the current Ultralytics
 * exporter; export on Linux/macOS/Colab:
 *
 *   python export_model.py --model yolo11n.pt --format tflite --imgsz 320 --out models
 *
 * Keep imgsz aligned with the exported model.
 */
export const DETECTOR_MODEL = {
  /** Recommended file name once exported/added to app assets. */
  fileName: 'yolo11n-320.tflite',
  inputSize: 320,
  /** Minimum confidence to keep a detection before tripwire/confidence rules. */
  minDetectionConfidence: 0.2,
} as const;

/** COCO class IDs for the vehicle categories this app counts. */
export const COCO_VEHICLE_CLASS_IDS = {
  2: 'car',
  3: 'motorcycle',
  5: 'bus',
  7: 'truck',
} as const satisfies Record<number, VehicleCategory>;

export type CocoVehicleClassId = keyof typeof COCO_VEHICLE_CLASS_IDS;

export function cocoClassToCategory(
  classId: number
): VehicleCategory | null {
  return (
    COCO_VEHICLE_CLASS_IDS[classId as CocoVehicleClassId] ?? null
  );
}
