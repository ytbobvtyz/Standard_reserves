import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class MovementLine(Base):
    """One live movement row from the latest ERP upload.

    Closed rows (status C) are not stored. Replaced in full on each upload.
    """

    __tablename__ = "movement_lines"
    __table_args__ = (
        CheckConstraint(
            "stage IN ('no_ready', 'ready', 'collected')",
            name="ck_movement_lines_stage",
        ),
        CheckConstraint(
            "quantity_kg > 0",
            name="ck_movement_lines_quantity",
        ),
        Index(
            "idx_movement_lines_warehouse_product",
            "warehouse_code",
            "product_code",
        ),
        Index("idx_movement_lines_stage", "stage"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    warehouse_code: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("objects.code", ondelete="CASCADE"),
        nullable=False,
    )
    product_code: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("products.code", ondelete="CASCADE"),
        nullable=False,
    )
    stage: Mapped[str] = mapped_column(String(20), nullable=False)
    trade_document: Mapped[str | None] = mapped_column(String(40))
    outbound_delivery: Mapped[str | None] = mapped_column(String(40))
    line_no: Mapped[str | None] = mapped_column(String(20))
    loading_point: Mapped[str | None] = mapped_column(String(20))
    required_date: Mapped[date | None] = mapped_column(Date)
    production_date: Mapped[date | None] = mapped_column(Date)
    collection_date: Mapped[date | None] = mapped_column(Date)
    quantity_kg: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )
