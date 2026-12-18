"""Index actual shipments by transport order number.

Revision ID: 0043_shipment_invoice_idx
Revises: 0042_request_resume
Create Date: 2026-12-18
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0043_shipment_invoice_idx"
down_revision: str | Sequence[str] | None = "0042_request_resume"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "idx_actual_shipments_invoice",
        "actual_shipments",
        ["invoice_number"],
    )


def downgrade() -> None:
    op.drop_index(
        "idx_actual_shipments_invoice",
        table_name="actual_shipments",
    )
