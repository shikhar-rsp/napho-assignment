"""Add claim currency and explicit amount snapshots to claim events.

Revision ID: 8b61ac47da20
Revises: 45c8b331fd29
Create Date: 2026-12-09
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "8b61ac47da20"
down_revision: Union[str, Sequence[str], None] = "45c8b331fd29"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "claims",
        sa.Column("currency", sa.String(length=3), server_default=sa.text("'INR'"), nullable=False),
    )
    op.add_column("claim_events", sa.Column("amount_paise", sa.Integer(), nullable=True))
    op.add_column("claim_events", sa.Column("approved_amount_paise", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("claim_events") as batch_op:
        batch_op.drop_column("approved_amount_paise")
        batch_op.drop_column("amount_paise")
    with op.batch_alter_table("claims") as batch_op:
        batch_op.drop_column("currency")
