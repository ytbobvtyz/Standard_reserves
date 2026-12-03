"""Client groups for joint normative planning.

Revision ID: 0037_client_groups
Revises: 0036_user_logged_in
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0037_client_groups"
down_revision: str | Sequence[str] | None = "0036_user_logged_in"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "clients",
        sa.Column(
            "is_group",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "clients",
        sa.Column("group_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index("idx_clients_group_id", "clients", ["group_id"])
    op.create_foreign_key(
        "fk_clients_group_id",
        "clients",
        "clients",
        ["group_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_clients_not_group_and_member",
        "clients",
        "NOT (is_group AND group_id IS NOT NULL)",
    )
    op.execute(
        """
        UPDATE clients
        SET is_group = true
        WHERE deleted_at IS NULL
          AND is_system = false
          AND inn = client_code::text
        """
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_clients_not_group_and_member", "clients", type_="check"
    )
    op.drop_constraint("fk_clients_group_id", "clients", type_="foreignkey")
    op.drop_index("idx_clients_group_id", table_name="clients")
    op.drop_column("clients", "group_id")
    op.drop_column("clients", "is_group")
