#!/usr/bin/env python3
"""
Traffic Count — recorded-video counting reference pipeline.

This is the "test bench": it takes a traffic video, runs a real YOLO vehicle
detector + ByteTrack tracker, and counts each tracked vehicle exactly once when
its center crosses a virtual tripwire. It writes:

  * <stem>_annotated.mp4  — video with boxes, IDs and the counting line
  * <stem>_events.csv     — one row per counted vehicle (app-compatible fields)
  * <stem>_summary.json   — session totals in the shape the app already stores

The same model + counting rules are what we will later run on the phone.

Example:
  python count_video.py --source samples/traffic.mp4 --line-y 0.55
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
from ultralytics import YOLO

PROJECT_ROOT = Path(__file__).resolve().parent

# Only these COCO classes are vehicles we count.
VEHICLE_NAMES = ("car", "motorcycle", "bus", "truck")

SUMMARY_KEYS = {
    "car": "cars",
    "motorcycle": "motorcycles",
    "bus": "buses",
    "truck": "trucks",
}

# BGR colours (OpenCV order).
CLASS_COLORS = {
    "car": (118, 153, 16),
    "motorcycle": (11, 119, 217),
    "bus": (238, 62, 124),
    "truck": (38, 38, 220),
}
WHITE = (255, 255, 255)
BLACK = (28, 28, 28)
GREEN = (129, 185, 16)
CYAN = (220, 200, 2)


@dataclass
class TrackState:
    category: str
    first_seen_s: float
    hits: int = 0
    prev_y: float | None = None
    last_x: float = 0.0
    counted: bool = False
    counted_direction: str | None = None


class CountingEngine:
    """Tripwire counter with per-track count-once and duplicate guard."""

    def __init__(
        self,
        line_y: float,
        direction: str,
        count_conf: float,
        min_hits: int,
        dedupe_seconds: float,
        dedupe_x: float,
    ) -> None:
        self.line_y = line_y
        self.direction = direction
        self.count_conf = count_conf
        self.min_hits = min_hits
        self.dedupe_seconds = max(0.0, dedupe_seconds)
        self.dedupe_x = max(0.0, dedupe_x)

        self.tracks: dict[int, TrackState] = {}
        self.events: list[dict] = []
        # (video_seconds, center_x, category, direction)
        self.recent: deque[tuple[float, float, str, str]] = deque(maxlen=500)
        self.suppressed = 0

    def update(
        self,
        track_id: int,
        category: str,
        confidence: float,
        center_x: float,
        center_y: float,
        video_seconds: float,
    ) -> dict | None:
        state = self.tracks.get(track_id)
        if state is None:
            state = TrackState(category=category, first_seen_s=video_seconds)
            self.tracks[track_id] = state

        state.hits += 1
        previous_y = state.prev_y
        state.prev_y = center_y
        state.last_x = center_x

        if state.counted or previous_y is None:
            return None
        if state.hits < self.min_hits or confidence < self.count_conf:
            return None

        crossed_inbound = previous_y < self.line_y <= center_y
        crossed_outbound = previous_y > self.line_y >= center_y
        if not crossed_inbound and not crossed_outbound:
            return None

        direction = "inbound" if crossed_inbound else "outbound"
        if self.direction != "bidirectional" and direction != self.direction:
            return None

        # A tracker ID switch can double-count the same physical vehicle right
        # after an occlusion. If another crossing of the same class happened
        # very recently at almost the same x position, treat it as a duplicate.
        if self.dedupe_seconds > 0:
            while (
                self.recent
                and video_seconds - self.recent[0][0] > self.dedupe_seconds
            ):
                self.recent.popleft()

            for _, prev_x, prev_category, prev_direction in reversed(self.recent):
                if (
                    prev_category == category
                    and prev_direction == direction
                    and abs(prev_x - center_x) <= self.dedupe_x
                ):
                    state.counted = True
                    state.counted_direction = direction
                    self.suppressed += 1
                    return None

        state.counted = True
        state.counted_direction = direction
        self.recent.append((video_seconds, center_x, category, direction))

        event = {
            "event_id": f"evt-{len(self.events) + 1:06d}",
            "tracking_id": track_id,
            "video_seconds": round(video_seconds, 3),
            "vehicle_category": category,
            "confidence": round(confidence, 1),
            "direction": direction,
            "center_x_norm": round(center_x, 4),
            "center_y_norm": round(center_y, 4),
            "track_first_seen_s": round(state.first_seen_s, 3),
            "track_hits": state.hits,
        }
        self.events.append(event)
        return event

    def counts(self) -> dict[str, int]:
        result = {name: 0 for name in VEHICLE_NAMES}
        for event in self.events:
            result[event["vehicle_category"]] += 1
        return result

    def direction_counts(self) -> tuple[int, int]:
        inbound = sum(1 for e in self.events if e["direction"] == "inbound")
        outbound = sum(1 for e in self.events if e["direction"] == "outbound")
        return inbound, outbound


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Count vehicles in a recorded traffic video using YOLO + ByteTrack."
    )
    parser.add_argument("--source", required=True, help="Path to the input video.")
    parser.add_argument("--model", default="yolo11n.pt", help="YOLO weights path/name.")
    parser.add_argument(
        "--tracker",
        default=str(PROJECT_ROOT / "bytetrack_traffic.yaml"),
        help="Tracker YAML config.",
    )
    parser.add_argument(
        "--line-y",
        type=float,
        default=0.55,
        help="Tripwire position as a fraction of frame height (0=top, 1=bottom).",
    )
    parser.add_argument(
        "--direction",
        default="bidirectional",
        choices=("inbound", "outbound", "bidirectional"),
        help="Which crossing direction(s) to count.",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.20,
        help="Detector confidence for keeping a detection.",
    )
    parser.add_argument(
        "--count-conf",
        type=float,
        default=0.30,
        help="Minimum confidence required to actually count a crossing.",
    )
    parser.add_argument(
        "--min-hits",
        type=int,
        default=3,
        help="Frames a track must be seen before it is allowed to count.",
    )
    parser.add_argument(
        "--dedupe-seconds",
        type=float,
        default=1.5,
        help="Duplicate-guard window after a crossing (0 disables).",
    )
    parser.add_argument(
        "--dedupe-x",
        type=float,
        default=0.05,
        help="Normalized horizontal distance for the duplicate guard.",
    )
    parser.add_argument("--imgsz", type=int, default=640, help="Inference size.")
    parser.add_argument("--device", default="cpu", help="'cpu' or a GPU index.")
    parser.add_argument(
        "--max-frames",
        type=int,
        default=0,
        help="Stop after N frames (0 = full video, useful for quick tests).",
    )
    parser.add_argument(
        "--out-dir",
        default=None,
        help="Output directory (default: ai/output/<video name>).",
    )
    parser.add_argument(
        "--no-annotate",
        action="store_true",
        help="Skip writing the annotated video.",
    )
    parser.add_argument(
        "--start-time",
        default=None,
        help="Optional ISO-8601 start time for the session (default: now - duration).",
    )
    return parser.parse_args()


def draw_hud(
    frame,
    engine: CountingEngine,
    video_seconds: float,
    line_y_px: int,
    args: argparse.Namespace,
) -> None:
    height, width = frame.shape[:2]

    # Tripwire
    cv2.line(frame, (0, line_y_px), (width, line_y_px), CYAN, 2)
    cv2.putText(
        frame,
        f"COUNT LINE  {args.direction.upper()}",
        (14, max(24, line_y_px - 10)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.65,
        CYAN,
        2,
        cv2.LINE_AA,
    )

    counts = engine.counts()
    total = sum(counts.values())

    lines = [
        f"TOTAL {total}",
        f"cars {counts['car']}   moto {counts['motorcycle']}",
        f"bus {counts['bus']}   truck {counts['truck']}",
        f"t={video_seconds:7.1f}s   dup-gap {engine.suppressed}",
    ]

    box_w, box_h = 330, 26 + 24 * len(lines)
    overlay = frame.copy()
    cv2.rectangle(overlay, (10, 10), (10 + box_w, 10 + box_h), BLACK, -1)
    cv2.addWeighted(overlay, 0.62, frame, 0.38, 0, frame)

    for index, text in enumerate(lines):
        cv2.putText(
            frame,
            text,
            (22, 38 + index * 24),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.62 if index == 0 else 0.54,
            WHITE if index else GREEN,
            2 if index == 0 else 1,
            cv2.LINE_AA,
        )


def main() -> int:
    args = parse_args()

    source = Path(args.source)
    if not source.exists():
        print(f"error: video not found: {source}", file=sys.stderr)
        return 1

    if not 0.0 < args.line_y < 1.0:
        print("error: --line-y must be between 0 and 1", file=sys.stderr)
        return 1

    stem = source.stem
    out_dir = Path(args.out_dir) if args.out_dir else PROJECT_ROOT / "output" / stem
    out_dir.mkdir(parents=True, exist_ok=True)

    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        print(f"error: could not open video: {source}", file=sys.stderr)
        return 1

    fps = capture.get(cv2.CAP_PROP_FPS)
    if not fps or fps <= 0 or fps > 240:
        fps = 30.0
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if width <= 0 or height <= 0:
        print("error: could not read frame size", file=sys.stderr)
        return 1

    duration_seconds = total_frames / fps if total_frames > 0 else 0.0
    if args.start_time:
        start_time = datetime.fromisoformat(args.start_time.replace("Z", "+00:00"))
        if start_time.tzinfo is None:
            start_time = start_time.replace(tzinfo=timezone.utc)
    else:
        start_time = datetime.now(timezone.utc) - timedelta(seconds=duration_seconds)

    print(f"video    : {source}")
    print(f"size/fps : {width}x{height} @ {fps:.2f} fps, {total_frames} frames")
    print(f"tripwire : y={args.line_y:.2f} ({int(args.line_y * height)} px), {args.direction}")
    print("loading detector...")

    model = YOLO(args.model)
    class_ids = [
        class_id
        for class_id, name in model.names.items()
        if name in VEHICLE_NAMES
    ]
    if not class_ids:
        print("error: model does not expose car/motorcycle/bus/truck classes", file=sys.stderr)
        return 1

    engine = CountingEngine(
        line_y=args.line_y,
        direction=args.direction,
        count_conf=args.count_conf,
        min_hits=args.min_hits,
        dedupe_seconds=args.dedupe_seconds,
        dedupe_x=args.dedupe_x,
    )

    annotated_path = out_dir / f"{stem}_annotated.mp4"
    writer = None
    if not args.no_annotate:
        writer = cv2.VideoWriter(
            str(annotated_path),
            cv2.VideoWriter_fourcc(*"mp4v"),
            fps,
            (width, height),
        )
        if not writer.isOpened():
            print("warning: could not open annotated video writer; continuing without video")
            writer = None

    line_y_px = int(args.line_y * height)
    frame_index = 0
    processed = 0

    while True:
        ok, frame = capture.read()
        if not ok:
            break
        if args.max_frames and processed >= args.max_frames:
            break

        result = model.track(
            frame,
            persist=True,
            classes=class_ids,
            conf=args.conf,
            imgsz=args.imgsz,
            device=args.device,
            tracker=args.tracker,
            verbose=False,
        )[0]

        boxes = result.boxes
        if boxes is not None and len(boxes) > 0 and boxes.id is not None:
            xyxy = boxes.xyxy.cpu().numpy()
            confidences = boxes.conf.cpu().numpy()
            classes = boxes.cls.cpu().numpy().astype(int)
            track_ids = boxes.id.cpu().numpy().astype(int)

            video_seconds = frame_index / fps

            for i in range(len(xyxy)):
                category = model.names.get(classes[i], "vehicle")
                if category not in VEHICLE_NAMES:
                    continue
                x1, y1, x2, y2 = xyxy[i]
                center_x = ((x1 + x2) / 2.0) / width
                center_y = ((y1 + y2) / 2.0) / height
                track_id = int(track_ids[i])
                confidence = float(confidences[i])

                engine.update(
                    track_id=track_id,
                    category=category,
                    confidence=confidence,
                    center_x=center_x,
                    center_y=center_y,
                    video_seconds=video_seconds,
                )

                state = engine.tracks.get(track_id)
                counted = bool(state and state.counted)
                color = GREEN if counted else CLASS_COLORS.get(category, WHITE)
                cv2.rectangle(
                    frame,
                    (int(x1), int(y1)),
                    (int(x2), int(y2)),
                    color,
                    2,
                )
                label = f"{category} #{track_id} {confidence:.0%}"
                cv2.putText(
                    frame,
                    label,
                    (int(x1) + 2, max(14, int(y1) - 7)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.48,
                    color,
                    1,
                    cv2.LINE_AA,
                )

        video_seconds = frame_index / fps
        draw_hud(frame, engine, video_seconds, line_y_px, args)
        if writer is not None:
            writer.write(frame)

        frame_index += 1
        processed += 1
        if processed % 200 == 0:
            print(f"  processed {processed} frames, {len(engine.events)} counted...")

    capture.release()
    if writer is not None:
        writer.release()

    counts = engine.counts()
    total = sum(counts.values())
    inbound, outbound = engine.direction_counts()
    processed_seconds = processed / fps if fps > 0 else 0.0

    average_confidence = (
        sum(e["confidence"] for e in engine.events) / len(engine.events)
        if engine.events
        else 0.0
    )
    end_time = start_time + timedelta(seconds=processed_seconds)

    session_id = f"session-video-{stem}-{datetime.now(timezone.utc):%Y%m%d%H%M%S}"

    events_path = out_dir / f"{stem}_events.csv"
    event_fieldnames = [
        "event_id",
        "session_id",
        "timestamp_utc",
        "video_seconds",
        "tracking_id",
        "vehicle_category",
        "confidence",
        "direction",
        "center_x_norm",
        "center_y_norm",
        "track_first_seen_s",
        "track_hits",
    ]
    with events_path.open("w", newline="", encoding="utf-8") as handle:
        writer_csv = csv.DictWriter(handle, fieldnames=event_fieldnames)
        writer_csv.writeheader()
        for event in engine.events:
            timestamp = start_time + timedelta(seconds=event["video_seconds"])
            writer_csv.writerow(
                {
                    "event_id": event["event_id"],
                    "session_id": session_id,
                    "timestamp_utc": timestamp.isoformat().replace("+00:00", "Z"),
                    "video_seconds": event["video_seconds"],
                    "tracking_id": event["tracking_id"],
                    "vehicle_category": event["vehicle_category"],
                    "confidence": event["confidence"],
                    "direction": event["direction"],
                    "center_x_norm": event["center_x_norm"],
                    "center_y_norm": event["center_y_norm"],
                    "track_first_seen_s": event["track_first_seen_s"],
                    "track_hits": event["track_hits"],
                }
            )

    summary = {
        "id": session_id,
        "stationId": "ST-402",
        "locationName": f"Video: {source.name}",
        "corridor": "Recorded Video (AI prototype)",
        "startTime": start_time.isoformat().replace("+00:00", "Z"),
        "endTime": end_time.isoformat().replace("+00:00", "Z"),
        "durationMinutes": round(max(processed_seconds, 0) / 60.0, 2),
        "source": "video_import",
        "status": "completed",
        "direction": args.direction,
        "totalVehicles": total,
        "cars": counts["car"],
        "motorcycles": counts["motorcycle"],
        "buses": counts["bus"],
        "trucks": counts["truck"],
        "inbound": inbound,
        "outbound": outbound,
        "confidenceAvg": round(average_confidence, 1),
        "duplicatesSuppressed": engine.suppressed,
        "syncStatus": "local",
        "notes": "AI prototype (YOLO + ByteTrack). Validate before treating as official data.",
        "createdAt": start_time.isoformat().replace("+00:00", "Z"),
        "updatedAt": end_time.isoformat().replace("+00:00", "Z"),
        "pipeline": {
            "detector": str(args.model),
            "tracker": Path(args.tracker).name,
            "lineY": args.line_y,
            "minHits": args.min_hits,
            "countConf": args.count_conf,
            "dedupeSeconds": args.dedupe_seconds,
            "dedupeX": args.dedupe_x,
            "imgsz": args.imgsz,
            "fps": fps,
            "framesProcessed": processed,
            "videoSeconds": round(processed_seconds, 2),
            "uniqueTracks": len(engine.tracks),
        },
    }

    summary_path = out_dir / f"{stem}_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print()
    print("=" * 58)
    print(f"COUNTED {total} vehicles")
    print(
        f"  cars {counts['car']} | motorcycles {counts['motorcycle']} | "
        f"buses {counts['bus']} | trucks {counts['truck']}"
    )
    print(f"  inbound {inbound} | outbound {outbound}")
    print(f"  duplicate crossings suppressed: {engine.suppressed}")
    print(f"  unique tracks: {len(engine.tracks)}")
    print("=" * 58)
    print(f"events  : {events_path}")
    print(f"summary : {summary_path}")
    if writer is not None:
        print(f"video   : {annotated_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
