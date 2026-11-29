"""Records the Review Room's planted-bad and healthy runs (src/umpire/runs/) from the umpire itself.

Each file is exactly what `third-umpire review --fixture NAME --json -v` prints, judged against the repo's
HYPOTHESIS.md, so the web view can never disagree with the CLI. tests/test_review_room.py fails when they drift.

    uv run python tools/review_room_runs.py
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "src" / "umpire" / "runs"
RUNS = {"bad-peeking": "bad-peeking.json", "healthy": "healthy.json"}


def record(fixture: str) -> dict:
    sys.path.insert(0, str(REPO / "umpire"))
    from third_umpire import cli

    out = io.StringIO()
    cwd = Path.cwd()
    stdin = sys.stdin
    try:
        os.chdir(REPO)
        sys.stdin = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            cli.main(["review", "--fixture", fixture, "--hypothesis", "HYPOTHESIS.md", "--json", "-v",
                      "--no-report", "--explain", "template"])
    finally:
        os.chdir(cwd)
        sys.stdin = stdin
    return json.loads(out.getvalue())


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for fixture, name in RUNS.items():
        path = OUT / name
        path.write_text(json.dumps(record(fixture), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"wrote {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()
