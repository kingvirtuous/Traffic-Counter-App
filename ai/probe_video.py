#!/usr/bin/env python3
"""Sample a traffic video and report where vehicles appear.

Runs YOLO detection (no tracking) on frames sampled every --every seconds and
prints normalized boxes, so we can choose a sensible tripwire line before a
full counting run.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
from ultralytics import YOLO

VEHICLES = ("car", "motorcycle", "bus", "truck")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True)
    parser.add_argument("--model", default="yolo11n.pt")
    parser.add_argument("--every", type=float, default=1.0)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--device", default="cpu")
    args = parser.parse_args()

    source = Path(args.source)
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        print(f"error: could not open {source}")
        return 1

    fps = capture.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration = total / fps if total else 0.0
    print(f"video: {width}x{height} @ {fps:.2f} fps, {total} frames, {duration:.2f}s")

    model = YOLO(args.model)
    class_ids = [i for i, name in model.names.items() if name in VEHICLES]

    centers_y: list[float] = []
    centers_x: list[float] = []
    seen = 0

    t = 0.0
    while t < max(duration, 0.1):
        capture.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
        ok, frame = capture.read()
        if not ok:
            break
        result = model.predict(
            frame,
            classes=class_ids,
            conf=args.conf,
            imgsz=args.imgsz,
            device=args.device,
            verbose=False,
        )[0]
        boxes = result.boxes
        found = []
        if boxes is not None and len(boxes) > 0:
            xyxy = boxes.xyxy.cpu().numpy()
            confs = boxes.conf.cpu().numpy()
            classes = boxes.cls.cpu().numpy().astype(int)
            for i in range(len(xyxy)):
                x1, y1, x2, y2 = xyxy[i]
                cx = ((x1 + x2) / 2.0) / width
                cy = ((y1 + y2) / 2.0) / height
                category = model.names.get(classes[i], "?")
                found.append((category, cx, cy, float(confs[i]), (x2 - x1) / width, (y2 - y1) / height))
                centers_y.append(cy)
                centers_x.append(cx)
        seen += len(found)
        if found:
            summary = "  ".join(
                f"{c}@({cx:.2f},{cy:.2f}) {conf:.0%} {w:.2f}x{h:.2f}"
                for c, cx, cy, conf, w, h in found
            )
        else:
            summary = "-"
        print(f"t={t:5.2f}s  {len(found):2d}  {summary}")
        t += args.every

    capture.release()

    print()
    if centers_y:
        ys = sorted(centers_y)
        xs = sorted(centers_x)
        print(f"detections: {seen} over sampled frames")
        print(
            "center y: min %.2f  p10 %.2f  p50 %.2f  p90 %.2f  max %.2f"
            % (ys[0], ys[len(ys) // 10], ys[len(ys) // 2], ys[(len(ys) * 9) // 10], ys[-1])
        )
        print(
            "center x: min %.2f  p10 %.2f  p50 %.2f  p90 %.2f  max %.2f"
            % (xs[0], xs[len(xs) // 10], xs[len(xs) // 2], xs[(len(xs) * 9) // 10], xs[-1])
        )
        buckets = [0] * 10
        for cy in centers_y:
            buckets[min(9, int(cy * 10))] += 1
        print("y histogram (0.0-0.1 ... 0.9-1.0):")
        for i, count in enumerate(buckets):
            bar = "#" * count
            print(f"  {i / 10:.1f}-{(i + 1) / 10:.1f}: {count:3d} {bar}")
    else:
        print("no vehicles detected in sampled frames")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
