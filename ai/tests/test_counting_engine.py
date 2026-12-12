"""Dependency-free test of the count_video CountingEngine logic.

Stubs cv2 + ultralytics so we can import the module on a machine without the
AI stack installed, then exercises the counting rules directly.
"""

import sys
import types
from pathlib import Path

# --- stub heavy imports ------------------------------------------------
sys.modules.setdefault("cv2", types.ModuleType("cv2"))
ultralytics = types.ModuleType("ultralytics")
ultralytics.YOLO = object
sys.modules.setdefault("ultralytics", ultralytics)

AI_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_DIR))

import count_video as cv  # noqa: E402


def make_engine(**overrides):
    options = dict(
        line_y=0.5,
        direction="bidirectional",
        count_conf=0.3,
        min_hits=3,
        dedupe_seconds=1.5,
        dedupe_x=0.05,
    )
    options.update(overrides)
    return cv.CountingEngine(**options)


def feed(engine, track_id, xs, ys, start=0.0, step=0.1, category="car", conf=0.9):
    events = []
    for index, (x, y) in enumerate(zip(xs, ys)):
        event = engine.update(
            track_id=track_id,
            category=category,
            confidence=conf,
            center_x=x,
            center_y=y,
            video_seconds=start + index * step,
        )
        if event:
            events.append(event)
    return events


def check(name, condition):
    print(("PASS " if condition else "FAIL ") + name)
    return condition


results = []

# 1. A normal inbound crossing counts exactly once.
engine = make_engine()
ys = [0.40, 0.44, 0.47, 0.52, 0.60, 0.70]
xs = [0.5] * len(ys)
events = feed(engine, 1, xs, ys)
results.append(check("inbound crossing counts once", len(events) == 1))
results.append(check("inbound direction correct", events and events[0]["direction"] == "inbound"))
results.append(check("totals correct", engine.counts()["car"] == 1))

# 2. Track seen fewer than min_hits times is not counted.
engine = make_engine()
events = feed(engine, 2, [0.5, 0.5], [0.48, 0.52])
results.append(check("min-hits blocks short track", len(events) == 0))

# 3. Low confidence is not counted.
engine = make_engine()
events = feed(engine, 3, [0.5] * 4, [0.40, 0.44, 0.47, 0.52], conf=0.1)
results.append(check("low confidence blocked", len(events) == 0))

# 4. Outbound crossing is detected.
engine = make_engine()
events = feed(engine, 4, [0.5] * 4, [0.60, 0.55, 0.48, 0.40])
results.append(check("outbound detected", events and events[0]["direction"] == "outbound"))

# 5. Direction filter ignores the wrong direction.
engine = make_engine(direction="outbound")
events = feed(engine, 5, [0.5] * 4, [0.40, 0.44, 0.47, 0.52])
results.append(check("direction filter ignores inbound", len(events) == 0))

# 6. Duplicate guard suppresses a second track crossing nearby, soon after.
engine = make_engine()
feed(engine, 6, [0.5] * 4, [0.40, 0.44, 0.47, 0.52], start=0.0)
feed(engine, 7, [0.5] * 4, [0.40, 0.44, 0.47, 0.52], start=0.5)
results.append(check("duplicate guard suppresses ID switch", engine.counts()["car"] == 1))
results.append(check("suppressed counter increments", engine.suppressed == 1))

# 7. A far-away vehicle in a different lane is NOT suppressed.
engine = make_engine()
feed(engine, 8, [0.20] * 4, [0.40, 0.44, 0.47, 0.52], start=0.0)
feed(engine, 9, [0.70] * 4, [0.40, 0.44, 0.47, 0.52], start=0.5)
results.append(check("different lane not suppressed", engine.counts()["car"] == 2))

# 8. Same track cannot count twice.
engine = make_engine()
feed(engine, 10, [0.5] * 4, [0.40, 0.44, 0.47, 0.52], start=0.0)
feed(engine, 10, [0.5] * 4, [0.52, 0.47, 0.44, 0.40], start=0.5)
results.append(check("same track counts once", engine.counts()["car"] == 1))

# 9. Category totals are separated.
engine = make_engine()
feed(engine, 11, [0.2] * 4, [0.40, 0.44, 0.47, 0.52], category="truck")
feed(engine, 12, [0.8] * 4, [0.40, 0.44, 0.47, 0.52], start=5.0, category="bus")
counts = engine.counts()
results.append(check("category totals split", counts["truck"] == 1 and counts["bus"] == 1))

print()
if all(results):
    print(f"ALL {len(results)} CHECKS PASSED")
    raise SystemExit(0)
print(f"{results.count(False)} CHECK(S) FAILED")
raise SystemExit(1)
