"""The Review Room (/umpire) shows recorded umpire runs; they must match what the CLI prints today."""

import json
import sys
from pathlib import Path

import pytest

TOOLS = Path(__file__).resolve().parents[1] / "tools"
sys.path.insert(0, str(TOOLS))

import review_room_runs  # noqa: E402

pytestmark = pytest.mark.skipif(not review_room_runs.OUT.exists(), reason="web app not present")


@pytest.mark.parametrize("fixture", sorted(review_room_runs.RUNS))
def test_recorded_run_matches_the_cli(fixture):
    recorded = json.loads((review_room_runs.OUT / review_room_runs.RUNS[fixture]).read_text(encoding="utf-8"))
    assert recorded == review_room_runs.record(fixture), "run `uv run python tools/review_room_runs.py`"


def test_recorded_runs_are_the_two_demo_verdicts():
    bad = json.loads((review_room_runs.OUT / "bad-peeking.json").read_text(encoding="utf-8"))
    healthy = json.loads((review_room_runs.OUT / "healthy.json").read_text(encoding="utf-8"))
    assert bad["verdict"] == "DON'T SHIP" and bad["approval"]["outcome"] == "refused" and len(bad["details"]) == 11
    assert healthy["verdict"] == "SHIP" and set(healthy["checks"].values()) == {"PASS"}
    assert healthy["approval"]["confirm_phrase"] == "ship near_miss to 100% in Production"
