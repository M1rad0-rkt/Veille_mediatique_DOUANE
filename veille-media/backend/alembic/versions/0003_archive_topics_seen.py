"""Archivage, sujets (regroupement) et mémoire des articles supprimés

Revision ID: 0003
Revises: 0002
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

TZ = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "topics",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("title", sa.Text, nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("summary", sa.Text),
        sa.Column("key_points", pg.JSONB),
        sa.Column("differences", sa.Text),
        sa.Column("provider", sa.String(30)),
        sa.Column("model", sa.String(80)),
        sa.Column("prompt_version", sa.String(20)),
        sa.Column("error", sa.Text),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column("created_at", TZ, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", TZ, nullable=False, server_default=sa.func.now()),
    )
    op.add_column("news", sa.Column("archived_at", TZ))
    op.add_column("news", sa.Column("topic_id", sa.Integer, sa.ForeignKey("topics.id", ondelete="SET NULL")))
    op.add_column("news", sa.Column("no_group", sa.Boolean, nullable=False, server_default="false"))
    op.create_index("ix_news_topic_id", "news", ["topic_id"])
    op.create_index("ix_news_archived_at", "news", ["archived_at"])
    op.create_table(
        "seen_urls",
        sa.Column("url_hash", sa.String(64), primary_key=True),
        sa.Column("source_id", sa.Integer, sa.ForeignKey("sources.id", ondelete="SET NULL")),
        sa.Column("deleted_at", TZ, nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("seen_urls")
    op.drop_index("ix_news_archived_at", "news")
    op.drop_index("ix_news_topic_id", "news")
    op.drop_column("news", "no_group")
    op.drop_column("news", "topic_id")
    op.drop_column("news", "archived_at")
    op.drop_table("topics")
