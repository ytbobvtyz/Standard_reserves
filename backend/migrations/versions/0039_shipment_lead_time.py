"""Shipment lead time for produced movements.

Revision ID: 0039_shipment_lead_time
Revises: 0038_production_lead_time
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0039_shipment_lead_time"
down_revision: str | Sequence[str] | None = "0038_production_lead_time"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "params",
        sa.Column(
            "shipment_ideal_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("3"),
        ),
    )
    op.add_column(
        "params",
        sa.Column(
            "shipment_normal_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("7"),
        ),
    )
    op.add_column(
        "params",
        sa.Column(
            "shipment_breach_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("14"),
        ),
    )
    op.create_check_constraint(
        "ck_params_shipment_ideal",
        "params",
        "shipment_ideal_days BETWEEN 1 AND 365",
    )
    op.create_check_constraint(
        "ck_params_shipment_normal",
        "params",
        "shipment_normal_days > shipment_ideal_days AND shipment_normal_days <= 365",
    )
    op.create_check_constraint(
        "ck_params_shipment_breach",
        "params",
        "shipment_breach_days > shipment_normal_days AND shipment_breach_days <= 365",
    )
    op.add_column(
        "movement_lines",
        sa.Column("production_date", sa.Date(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("movement_lines", "production_date")
    op.drop_constraint("ck_params_shipment_breach", "params", type_="check")
    op.drop_constraint("ck_params_shipment_normal", "params", type_="check")
    op.drop_constraint("ck_params_shipment_ideal", "params", type_="check")
    op.drop_column("params", "shipment_breach_days")
    op.drop_column("params", "shipment_normal_days")
    op.drop_column("params", "shipment_ideal_days")
