"""The last step of the editions workflow: did this run publish its edition?"""

from datetime import UTC, datetime, timedelta

import pytest

from common.edition_report import report, stats_since
from common.runs import pipeline_run


def test_a_published_edition_is_a_green_run():
    lines, code = report({"edition_id": 7, "published": True, "cards": 16, "raw": "not shown"})
    assert code == 0
    assert lines == ['::notice title=Edition::{"edition_id": 7, "published": true, "cards": 16}']


@pytest.mark.parametrize(
    ("stats", "reason"),
    [
        ({"edition_id": 7, "published": False}, "still running"),
        ({"edition_id": 7, "published": False, "empty": True}, "No card passed verification"),
        ({"edition_id": 7}, "stopped early"),  # it crashed or ran out of time
        (None, "stopped early"),  # it never got as far as recording a run
    ],
)
def test_an_edition_that_was_not_published_fails_the_run(stats, reason):
    lines, code = report(stats)
    assert code == 1
    assert lines[-1].startswith("::error title=Edition not published::")
    assert reason in lines[-1]


def test_an_earlier_run_does_not_count_as_this_one(db):
    now = datetime.now(UTC)
    with db.cursor() as cur:
        cur.execute(
            "insert into pipeline_runs (kind, started_at, stats) values ('edition', %s, %s)",
            (now - timedelta(hours=6), '{"published": true}'),
        )
    this_run = now - timedelta(minutes=10)
    assert stats_since(db, this_run) is None
    with pipeline_run(db, "edition") as stats:
        stats["published"] = False
    with pipeline_run(db, "recluster"):
        pass
    assert stats_since(db, this_run) == {"published": False}
