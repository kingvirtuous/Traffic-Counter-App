#!/usr/bin/env python3
"""
Traffic Count — accuracy benchmark.

Compares pipeline output (ai/output/<clip>/<clip>_summary.json) with manual
ground truth from a manifest, so we can prove (or disprove) counting accuracy.

Manifest format (CSV, header required):

  clip,expected_total,expected_cars,expected_motorcycles,expected_buses,expected_trucks
  samples/highway_am.mp4,120,72,20,6,22
  samples/highway_pm.mp4,95,60,15,5,15

Leave any expected value blank to skip that metric.

Usage:
  python benchmark.py --manifest benchmarks/clips.csv
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent

METRICS = (
    ("total", "expected_total", "totalVehicles"),
    ("cars", "expected_cars", "cars"),
    ("motorcycles", "expected_motorcycles", "motorcycles"),
    ("buses", "expected_buses", "buses"),
    ("trucks", "expected_trucks", "trucks"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Benchmark recorded-video counts vs ground truth.")
    parser.add_argument("--manifest", required=True, help="CSV with manual expected counts.")
    parser.add_argument(
        "--output-dir",
        default=str(PROJECT_ROOT / "output"),
        help="Directory containing per-clip output folders.",
    )
    parser.add_argument(
        "--report",
        default=None,
        help="Where to write the CSV report (default: <output-dir>/benchmark_report.csv).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    manifest_path = Path(args.manifest)
    if not manifest_path.exists():
        raise SystemExit(f"error: manifest not found: {manifest_path}")

    output_dir = Path(args.output_dir)
    report_path = Path(args.report) if args.report else output_dir / "benchmark_report.csv"

    rows: list[dict] = []
    with manifest_path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise SystemExit("error: empty manifest")
        for entry in reader:
            clip = (entry.get("clip") or "").strip()
            if not clip:
                continue
            stem = Path(clip).stem
            summary_path = output_dir / stem / f"{stem}_summary.json"

            row = {"clip": clip, "status": "missing" if not summary_path.exists() else "ok"}
            summary_exists = summary_path.exists()
            summary = (
                json.loads(summary_path.read_text(encoding="utf-8"))
                if summary_exists
                else {}
            )

            for name, expected_key, actual_key in METRICS:
                raw_expected = (entry.get(expected_key) or "").strip()
                if not summary_exists:
                    # No pipeline output for this clip: report the expected value
                    # but leave actual/error blank so it cannot skew the MAE.
                    row[f"{name}_expected"] = (
                        float(raw_expected) if raw_expected else ""
                    )
                    row[f"{name}_actual"] = ""
                    row[f"{name}_error"] = ""
                    row[f"{name}_abs_error"] = ""
                    continue
                if not raw_expected:
                    row[f"{name}_expected"] = ""
                    row[f"{name}_actual"] = summary.get(actual_key, "")
                    row[f"{name}_error"] = ""
                    row[f"{name}_abs_error"] = ""
                    continue
                expected = float(raw_expected)
                actual = float(summary.get(actual_key, 0) or 0)
                error = actual - expected
                row[f"{name}_expected"] = expected
                row[f"{name}_actual"] = actual
                row[f"{name}_error"] = error
                row[f"{name}_abs_error"] = abs(error)
            rows.append(row)

    if not rows:
        raise SystemExit("error: no clips in manifest")

    fieldnames = ["clip", "status"]
    for name, _, _ in METRICS:
        fieldnames += [
            f"{name}_expected",
            f"{name}_actual",
            f"{name}_error",
            f"{name}_abs_error",
        ]

    report_path.parent.mkdir(parents=True, exist_ok=True)
    with report_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    # Console summary
    print(f"{'clip':<32} {'expected':>8} {'actual':>7} {'error':>7} {'err%':>7}")
    print("-" * 68)
    per_metric_abs: dict[str, list[float]] = {name: [] for name, _, _ in METRICS}

    for row in rows:
        expected = row["total_expected"]
        actual = row["total_actual"]
        error = row["total_error"]
        if actual in ("", None):
            print(f"{row['clip'][:32]:<32} {str(expected):>8} {'--':>7} {'--':>7} {'--':>7}")
        elif expected not in ("", None) and expected:
            percent = float(error) / float(expected) * 100.0
            print(
                f"{row['clip'][:32]:<32} {float(expected):>8.0f} "
                f"{float(actual):>7.0f} {float(error):>+7.0f} {percent:>+6.1f}%"
            )
        else:
            print(f"{row['clip'][:32]:<32} {'--':>8} {str(actual):>7}")

        for name, _, _ in METRICS:
            value = row[f"{name}_abs_error"]
            if value not in ("", None):
                per_metric_abs[name].append(float(value))

    print("-" * 68)
    for name, values in per_metric_abs.items():
        if values:
            mae = sum(values) / len(values)
            print(f"MAE {name:<12}: {mae:.2f} vehicles ({len(values)} clip(s))")

    print(f"\nreport: {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
