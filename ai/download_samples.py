#!/usr/bin/env python3
"""
Traffic Count — download sample traffic clips.

Because public sample links change and some hosts rate-limit, you pass the
URL(s) yourself. Files are saved into ai/samples/ (git-ignored) using the URL's
file name.

Examples (Command Prompt):

  python download_samples.py https://example.com/highway.mp4
  python download_samples.py https://a.com/clip1.mp4 https://a.com/clip2.mov
  python download_samples.py https://example.com/clip.mp4 --name am_peak.mp4

Only the Python standard library is used, so this works before setup.bat.

Where to find free clips:
  * Pexels / Pixabay — search "traffic", download MP4 (free licence)
  * UA-DETRAC dataset — dedicated traffic surveillance benchmark
  * Your own phone footage — best for realistic testing
"""

from __future__ import annotations

import argparse
import sys
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
DEFAULT_DIR = PROJECT_ROOT / "samples"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0 Safari/537.36"
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download sample traffic clips.")
    parser.add_argument("urls", nargs="+", help="One or more direct video URLs.")
    parser.add_argument(
        "--out",
        default=str(DEFAULT_DIR),
        help="Output directory (default: ai/samples).",
    )
    parser.add_argument(
        "--name",
        default=None,
        help="Output file name. Only valid when a single URL is given.",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite an existing file with the same name.",
    )
    return parser.parse_args()


def download(url: str, target: Path, overwrite: bool) -> None:
    if target.exists() and not overwrite:
        print(f"skip  {target.name} (already exists)")
        return

    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".part")

    print(f"get   {url}")
    with urllib.request.urlopen(request, timeout=60) as response:
        total = int(response.headers.get("Content-Length") or 0)
        received = 0
        with temporary.open("wb") as handle:
            while True:
                chunk = response.read(1024 * 256)
                if not chunk:
                    break
                handle.write(chunk)
                received += len(chunk)
                if total:
                    percent = received / total * 100
                    print(
                        f"\r      {received / 1_048_576:7.1f} / "
                        f"{total / 1_048_576:7.1f} MB  ({percent:5.1f}%)",
                        end="",
                        flush=True,
                    )
                else:
                    print(
                        f"\r      {received / 1_048_576:7.1f} MB",
                        end="",
                        flush=True,
                    )
    print()
    temporary.replace(target)
    print(f"saved {target}")


def main() -> int:
    args = parse_args()
    if args.name and len(args.urls) != 1:
        print("error: --name can only be used with a single URL", file=sys.stderr)
        return 1

    out_dir = Path(args.out)
    failures = 0

    for index, url in enumerate(args.urls):
        name = args.name if args.name else Path(url.split("?")[0]).name
        if not name:
            name = f"clip-{index + 1}.mp4"
        target = out_dir / name
        try:
            download(url, target, args.overwrite)
        except Exception as error:  # noqa: BLE001 - report and continue
            failures += 1
            print(f"error {url}: {error}", file=sys.stderr)

    if failures:
        print(f"\n{failures} download(s) failed.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
