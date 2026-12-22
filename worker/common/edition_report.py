"""Tell GitHub Actions whether this run published its edition.

Usage, as the last step of .github/workflows/editions.yml:
  python -m common.edition_report --since 2026-12-22T22:31:05Z
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime

import psycopg

from common.db import connect

SHOWN = ("edition_id", "published", "empty", "cards", "full", "tail", "cost_usd",
         "new_cards", "new_verifications")  # fmt: skip


def stats_since(conn: psycopg.Connection, since: datetime) -> dict | None:
    """What the newest build recorded about itself. None if none started after `since`:
    an earlier run's edition says nothing about this one."""
    with conn.cursor() as cur:
        cur.execute(
            """select stats from pipeline_runs where kind = 'edition' and started_at >= %s
               order by id desc limit 1""",
            (since,),
        )
        row = cur.fetchone()
    return row[0] if row else None


def report(stats: dict | None) -> tuple[list[str], int]:
    """The lines to print and the exit code. An edition that was not published fails the
    run on purpose: GitHub sends an email about a failed run, but not about a warning."""
    stats = stats or {}
    shown = json.dumps({k: stats[k] for k in SHOWN if k in stats}, default=str)
    lines = [f"::notice title=Edition::{shown}"]
    if stats.get("published"):
        return lines, 0
    if stats.get("empty"):
        why = "No card passed verification, so there was nothing to publish."
    elif "published" in stats:
        why = (
            "A batch was still running when the wait was over. Nothing is lost: open this run "
            "again in an hour or so and choose 'Re-run failed jobs'. That collects the batch "
            "and keeps the slot and the date."
        )
    else:
        why = "The build stopped early. The log of the build step says why."
    return [*lines, f"::error title=Edition not published::{why}"], 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Report the edition this run built")
    ap.add_argument("--since", type=datetime.fromisoformat, required=True)
    args = ap.parse_args(argv)
    with connect() as conn:
        lines, code = report(stats_since(conn, args.since))
    print("\n".join(lines))
    return code


if __name__ == "__main__":
    sys.exit(main())
