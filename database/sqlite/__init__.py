"""Connection and ordered, transactional migrations for the local training store."""
from contextlib import contextmanager
from pathlib import Path
import sqlite3

SQL_DIR = Path(__file__).resolve().parent
LATEST_VERSION = 6

# Trigger and table names are part of the historical SQLite schema. The old
# invoice triggers follow the v5 tables when migration 006 renames them.
_IMMUTABLE = {
    1: ("orders", "event", "allocation", "journal", "activity", "history"),
    2: ("supplier", "purchase", "delivery_note", "invoice", "application",
        "movement", "settlement", "followup", "period_close", "price_preview"),
    6: ("invoice", "application", "correction", "credit_receipt"),
}


class Conflict(Exception):
    pass


def connect(path):
    db = sqlite3.connect(path, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


@contextmanager
def transaction(db):
    db.execute("BEGIN IMMEDIATE")
    with db:
        yield


def _version(db):
    return db.execute("PRAGMA user_version").fetchone()[0]


def _apply(db, version):
    filename = "schema.sql" if version == 1 else f"migration_{version:03}.sql"
    begin = "BEGIN;" if version == 1 else "BEGIN IMMEDIATE;"
    prefix = "protect6" if version == 6 else "protect"
    # executescript commits a pending transaction. Start this one in the script
    # so the SQL and Python-installed triggers roll back together on failure.
    with db:
        db.executescript(begin + (SQL_DIR / filename).read_text(encoding="utf-8"))
        for table in _IMMUTABLE.get(version, ()):
            for operation in ("UPDATE", "DELETE"):
                db.execute(f"""CREATE TRIGGER {prefix}_{table}_{operation} BEFORE {operation} ON {table}
                    BEGIN SELECT RAISE(ABORT,'immutable'); END""")
        if _version(db) != version:
            raise Conflict(f"Unexpected schema version after {filename}.")


def initialize(db):
    if _version(db):
        raise Conflict("Expected a new test database.")
    _apply(db, 1)
    migrate(db)


def migrate(db):
    current = _version(db)
    if not 1 <= current <= LATEST_VERSION:
        raise Conflict("Expected a version 1 fixture.")
    for version in range(current + 1, LATEST_VERSION + 1):
        _apply(db, version)
