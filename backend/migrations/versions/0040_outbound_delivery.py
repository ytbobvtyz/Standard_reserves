"""Store the outgoing delivery number on a movement line.

Revision ID: 0040_outbound_delivery
Revises: 0039_shipment_lead_time
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0040_outbound_delivery"
down_revision: str | Sequence[str] | None = "0039_shipment_lead_time"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "movement_lines",
        sa.Column("outbound_delivery", sa.String(length=40), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("movement_lines", "outbound_delivery")
