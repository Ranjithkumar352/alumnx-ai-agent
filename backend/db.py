"""Database connection."""
import psycopg
from psycopg.rows import dict_row

from . import config


def connect() -> psycopg.Connection:
    """Use as `with connect() as db:`. Commits at the end, rolls back on error."""
    # Supabase's transaction pooler does not support prepared statements.
    return psycopg.connect(
        config.DATABASE_URL, row_factory=dict_row, prepare_threshold=None, connect_timeout=15
    )
