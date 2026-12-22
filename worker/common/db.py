"""Postgres connection helper. The worker connects with the service-role
DATABASE_URL, which bypasses row-level security."""

from __future__ import annotations

import os

import psycopg
from dotenv import load_dotenv


def connect(url: str | None = None) -> psycopg.Connection:
    load_dotenv()
    url = url or os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set (see .env.example)")
    # The connection that holds the build lock is silent while a batch runs, and cloud
    # networks drop silent connections after minutes. Linux on its own would send the
    # first keepalive after 2 hours. What this does not cover: DESIGN.md, last section.
    return psycopg.connect(
        url, keepalives=1, keepalives_idle=60, keepalives_interval=15, keepalives_count=8
    )
