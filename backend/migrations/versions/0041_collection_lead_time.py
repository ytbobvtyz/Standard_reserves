"""Lead time for movements already collected onto transport.

Revision ID: 0041_collection_lead_time
Revises: 0040_outbound_delivery
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0041_collection_lead_time"
down_revision: str | Sequence[str] | None = "0040_outbound_delivery"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "params",
        sa.Column(
            "collection_ideal_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
    )
    op.add_column(
        "params",
        sa.Column(
            "collection_normal_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("3"),
        ),
    )
    op.add_column(
        "params",
        sa.Column(
            "collection_breach_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("7"),
        ),
    )
    op.create_check_constraint(
        "ck_params_collection_ideal",
        "params",
        "collection_ideal_days BETWEEN 1 AND 365",
    )
    op.create_check_constraint(
        "ck_params_collection_normal",
        "params",
        "collection_normal_days > collection_ideal_days "
        "AND collection_normal_days <= 365",
    )
    op.create_check_constraint(
        "ck_params_collection_breach",
        "params",
        "collection_breach_days > collection_normal_days "
        "AND collection_breach_days <= 365",
    )
    op.add_column(
        "movement_lines",
        sa.Column("collection_date", sa.Date(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("movement_lines", "collection_date")
    op.drop_constraint("ck_params_collection_breach", "params", type_="check")
    op.drop_constraint("ck_params_collection_normal", "params", type_="check")
    op.drop_constraint("ck_params_collection_ideal", "params", type_="check")
    op.drop_column("params", "collection_breach_days")
    op.drop_column("params", "collection_normal_days")
    op.drop_column("params", "collection_ideal_days")
