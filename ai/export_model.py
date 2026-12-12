#!/usr/bin/env python3
"""
Traffic Count — export the detector for on-device use.

Run this AFTER setup.bat has installed the AI dependencies. It converts the
YOLO11 vehicle detector into formats a phone can run:

  * TFLite  — for react-native-fast-tflite on Android (recommended)
  * ONNX    — for onnxruntime-react-native, or for inspection

Nothing here downloads packages itself; Ultralytics may download the model
weights (a few MB) the first time.

Examples (Command Prompt, from the ai folder):

  .venv\\Scripts\\python export_model.py --format tflite --imgsz 320 --half
  .venv\\Scripts\\python export_model.py --format onnx --imgsz 320
  .venv\\Scripts\\python export_model.py --format both --imgsz 416

For an int8 (smallest) model you must provide a calibration dataset YAML:

  .venv\\Scripts\\python export_model.py --format tflite --int8 --data coco8.yaml
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
MODELS_DIR = PROJECT_ROOT / "models"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export YOLO to TFLite/ONNX.")
    parser.add_argument(
        "--model",
        default="yolo11n.pt",
        help="Source weights (default: yolo11n.pt).",
    )
    parser.add_argument(
        "--format",
        choices=("tflite", "onnx", "both"),
        default="tflite",
        help="Target format (default: tflite).",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=320,
        help="Inference size in pixels (default: 320; 416 for distant vehicles).",
    )
    parser.add_argument(
        "--half",
        action="store_true",
        help="Export half precision where supported (smaller, slightly faster).",
    )
    parser.add_argument(
        "--int8",
        action="store_true",
        help="Export int8-quantized TFLite (smallest; requires --data).",
    )
    parser.add_argument(
        "--data",
        default=None,
        help="Dataset YAML used to calibrate int8 export (e.g. coco8.yaml).",
    )
    parser.add_argument(
        "--nms",
        action="store_true",
        help="Try to embed NMS in the TFLite export (fewer app-side steps).",
    )
    parser.add_argument(
        "--opset",
        type=int,
        default=12,
        help="ONNX opset version (default: 12).",
    )
    parser.add_argument(
        "--out",
        default=str(MODELS_DIR),
        help="Output directory (default: ai/models, git-ignored).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    if args.int8 and args.format in ("tflite", "both") and not args.data:
        print(
            "error: --int8 needs --data <dataset.yaml> for calibration.\n"
            "       A small COCO subset works, e.g. --data coco8.yaml",
            file=sys.stderr,
        )
        return 1

    try:
        from ultralytics import YOLO
    except Exception as error:  # noqa: BLE001
        print("Ultralytics is not installed yet.", file=sys.stderr)
        print("Run setup.bat first, then try again.", file=sys.stderr)
        print(f"Details: {error}", file=sys.stderr)
        return 1

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"loading weights: {args.model}")
    model = YOLO(args.model)
    stem = Path(args.model).stem

    formats = ["tflite", "onnx"] if args.format == "both" else [args.format]
    exported: list[Path] = []

    for export_format in formats:
        print()
        print(f"=== exporting {export_format} (imgsz={args.imgsz}) ===")
        kwargs: dict = {
            "format": export_format,
            "imgsz": args.imgsz,
            "project": str(out_dir),
            "name": f"{stem}-{export_format}",
            "exist_ok": True,
        }

        if export_format == "tflite":
            kwargs["int8"] = bool(args.int8)
            if args.int8:
                kwargs["data"] = args.data
            if args.nms:
                kwargs["nms"] = True
            if args.half and not args.int8:
                kwargs["half"] = True
        else:  # onnx
            kwargs["opset"] = args.opset
            kwargs["simplify"] = True

        try:
            result = model.export(**kwargs)
        except Exception as error:  # noqa: BLE001
            print(f"export failed for {export_format}: {error}", file=sys.stderr)
            return 1

        path = Path(str(result))
        exported.append(path)
        size_mb = path.stat().st_size / 1_048_576 if path.exists() else 0
        print(f"saved: {path} ({size_mb:.2f} MB)")

    print()
    print("=" * 60)
    print("EXPORT COMPLETE")
    for path in exported:
        print(f"  {path}")
    print()
    print("Vehicle class IDs in the COCO model:")
    print("  car = 2, motorcycle = 3, bus = 5, truck = 7")
    print()
    print("Copy the TFLite file into the app's assets, then follow")
    print("ai/ON_DEVICE.md to wire camera frames -> model -> tracker -> tripwire.")
    print("=" * 60)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
