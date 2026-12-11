"""Resume a rejected normative request once per approval stage.

Revision ID: 0042_request_resume
Revises: 0041_collection_lead_time
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0042_request_resume"
down_revision: str | Sequence[str] | None = "0041_collection_lead_time"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

EVENT_TYPES = (
    "'request_created', 'request_submitted', 'request_approved', "
    "'request_rejected', 'request_deleted', 'request_expiry_changed', "
    "'request_resumed', "
    "'normative_active', 'normative_expired', 'deficit_detected', "
    "'deficit_resolved', 'normative_replaced_by_name', "
    "'user_logged_in', 'user_registered', 'user_updated', 'user_deleted', "
    "'password_changed', "
    "'product_created', 'product_updated', 'product_deleted', "
    "'client_created', 'client_updated', 'client_deleted', "
    "'object_created', 'object_updated', 'object_deleted', "
    "'balances_uploaded', 'actual_shipments_uploaded', "
    "'production_request_uploaded', 'export_generated'"
)

EVENT_TYPES_OLD = (
    "'request_created', 'request_submitted', 'request_approved', "
    "'request_rejected', 'request_deleted', 'request_expiry_changed', "
    "'normative_active', 'normative_expired', 'deficit_detected', "
    "'deficit_resolved', 'normative_replaced_by_name', "
    "'user_logged_in', 'user_registered', 'user_updated', 'user_deleted', "
    "'password_changed', "
    "'product_created', 'product_updated', 'product_deleted', "
    "'client_created', 'client_updated', 'client_deleted', "
    "'object_created', 'object_updated', 'object_deleted', "
    "'balances_uploaded', 'actual_shipments_uploaded', "
    "'production_request_uploaded', 'export_generated'"
)


def _set_event_types(types_sql: str) -> None:
    op.execute("""
        DO $$
        DECLARE
            constraint_name text;
        BEGIN
            FOR constraint_name IN
                SELECT con.conname
                FROM pg_constraint con
                JOIN pg_class rel ON rel.oid = con.conrelid
                WHERE rel.relname = 'events'
                  AND con.contype = 'c'
                  AND pg_get_constraintdef(con.oid) ILIKE '%event_type%'
            LOOP
                EXECUTE format(
                    'ALTER TABLE events DROP CONSTRAINT %I',
                    constraint_name
                );
            END LOOP;
        END $$;
        """)
    op.execute(
        "ALTER TABLE events ADD CONSTRAINT ck_events_event_type "
        f"CHECK (event_type IN ({types_sql}))"
    )


def upgrade() -> None:
    op.add_column(
        "requests",
        sa.Column(
            "pp_resume_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "requests",
        sa.Column(
            "economy_resume_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "request_items",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "request_items",
        sa.Column(
            "pp_rejected",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.execute(
        "ALTER TABLE request_item_history "
        "DROP CONSTRAINT IF EXISTS ck_request_item_history_field_name"
    )
    op.execute(
        "ALTER TABLE request_item_history "
        "DROP CONSTRAINT IF EXISTS request_item_history_field_name_check"
    )
    op.create_check_constraint(
        "ck_request_item_history_field_name",
        "request_item_history",
        "field_name IN ("
        "'quantity_requested', 'quantity_approved', 'rejected', 'withdrawn')",
    )
    op.create_table(
        "request_decisions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "request_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("requests.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("stage", sa.String(length=20), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            nullable=False,
        ),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "stage IN ('pp', 'economy')",
            name="ck_request_decisions_stage",
        ),
        sa.CheckConstraint(
            "action IN ('approve', 'reject', 'edit', 'resume')",
            name="ck_request_decisions_action",
        ),
    )
    op.create_index(
        "idx_request_decisions_request_id",
        "request_decisions",
        ["request_id"],
    )
    op.execute("""
        INSERT INTO request_decisions (
            request_id, stage, action, user_id, comment, created_at
        )
        SELECT id, 'pp', pp_action, pp_approved_by, comment_pp, pp_approved_at
        FROM requests
        WHERE pp_approved_at IS NOT NULL
          AND pp_approved_by IS NOT NULL
          AND pp_action IN ('approve', 'reject', 'edit')
        """)
    op.execute("""
        INSERT INTO request_decisions (
            request_id, stage, action, user_id, comment, created_at
        )
        SELECT
            id, 'economy', economy_action, economy_approved_by,
            comment_economy, economy_approved_at
        FROM requests
        WHERE economy_approved_at IS NOT NULL
          AND economy_approved_by IS NOT NULL
          AND economy_action IN ('approve', 'reject', 'edit')
        """)
    _set_event_types(EVENT_TYPES)


def downgrade() -> None:
    op.execute("DELETE FROM events WHERE event_type = 'request_resumed'")
    _set_event_types(EVENT_TYPES_OLD)
    op.drop_index("idx_request_decisions_request_id", table_name="request_decisions")
    op.drop_table("request_decisions")
    op.execute(
        "ALTER TABLE request_item_history "
        "DROP CONSTRAINT IF EXISTS ck_request_item_history_field_name"
    )
    op.create_check_constraint(
        "ck_request_item_history_field_name",
        "request_item_history",
        "field_name IN ('quantity_requested', 'quantity_approved', 'rejected')",
    )
    op.drop_column("request_items", "pp_rejected")
    op.drop_column("request_items", "deleted_at")
    op.drop_column("requests", "economy_resume_count")
    op.drop_column("requests", "pp_resume_count")
