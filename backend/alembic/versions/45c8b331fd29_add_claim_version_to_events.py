"""Add the claim version snapshot to claim events.

Revision ID: 45c8b331fd29
Revises: 127023f7f66a
Create Date: 2026-12-09
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "45c8b331fd29"
down_revision: Union[str, Sequence[str], None] = "127023f7f66a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "claim_events",
        sa.Column("claim_version", sa.Integer(), server_default=sa.text("1"), nullable=False),
    )


def downgrade() -> None:
    with op.batch_alter_table("claim_events") as batch_op:
        batch_op.drop_column("claim_version")
