"""Production lead time by category and live movement lines.

Revision ID: 0038_production_lead_time
Revises: 0037_client_groups
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

revision: str = "0038_production_lead_time"
down_revision: str | Sequence[str] | None = "0037_client_groups"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "params",
        sa.Column(
            "production_days_a",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("10"),
        ),
    )
    op.add_column(
        "params",
        sa.Column(
            "production_days_b",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("20"),
        ),
    )
    op.add_column(
        "params",
        sa.Column(
            "production_days_c",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("60"),
        ),
    )
    op.create_check_constraint(
        "ck_params_production_days_a",
        "params",
        "production_days_a BETWEEN 1 AND 365",
    )
    op.create_check_constraint(
        "ck_params_production_days_b",
        "params",
        "production_days_b BETWEEN 1 AND 365",
    )
    op.create_check_constraint(
        "ck_params_production_days_c",
        "params",
        "production_days_c BETWEEN 1 AND 365",
    )
    op.create_table(
        "movement_lines",
        sa.Column(
            "id",
            PG_UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "warehouse_code",
            sa.Integer(),
            sa.ForeignKey("objects.code", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_code",
            sa.Integer(),
            sa.ForeignKey("products.code", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("stage", sa.String(length=20), nullable=False),
        sa.Column("trade_document", sa.String(length=40), nullable=True),
        sa.Column("line_no", sa.String(length=20), nullable=True),
        sa.Column("loading_point", sa.String(length=20), nullable=True),
        sa.Column("required_date", sa.Date(), nullable=True),
        sa.Column("quantity_kg", sa.Numeric(14, 2), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "stage IN ('no_ready', 'ready', 'collected')",
            name="ck_movement_lines_stage",
        ),
        sa.CheckConstraint(
            "quantity_kg > 0",
            name="ck_movement_lines_quantity",
        ),
    )
    op.create_index(
        "idx_movement_lines_warehouse_product",
        "movement_lines",
        ["warehouse_code", "product_code"],
    )
    op.create_index(
        "idx_movement_lines_stage",
        "movement_lines",
        ["stage"],
    )


def downgrade() -> None:
    op.drop_index("idx_movement_lines_stage", table_name="movement_lines")
    op.drop_index(
        "idx_movement_lines_warehouse_product",
        table_name="movement_lines",
    )
    op.drop_table("movement_lines")
    op.drop_constraint("ck_params_production_days_c", "params", type_="check")
    op.drop_constraint("ck_params_production_days_b", "params", type_="check")
    op.drop_constraint("ck_params_production_days_a", "params", type_="check")
    op.drop_column("params", "production_days_c")
    op.drop_column("params", "production_days_b")
    op.drop_column("params", "production_days_a")
