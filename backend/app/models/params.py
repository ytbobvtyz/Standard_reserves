from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.user import User


class Params(Base):
    """Singleton row (id = 1) with global coefficient and request settings."""

    __tablename__ = "params"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_params_singleton"),
        CheckConstraint(
            "category_a >= 1 AND category_a <= 3",
            name="ck_params_category_a_range",
        ),
        CheckConstraint(
            "category_b >= 1 AND category_b <= 3",
            name="ck_params_category_b_range",
        ),
        CheckConstraint(
            "category_c >= 1 AND category_c <= 3",
            name="ck_params_category_c_range",
        ),
        CheckConstraint(
            "remote_warehouse >= 1 AND remote_warehouse <= 3",
            name="ck_params_remote_warehouse_range",
        ),
        CheckConstraint(
            "coverage_high_months > 0 AND coverage_high_months <= 36",
            name="ck_params_coverage_high",
        ),
        CheckConstraint(
            "coverage_low_months > coverage_high_months "
            "AND coverage_low_months <= 36",
            name="ck_params_coverage_low",
        ),
        CheckConstraint(
            "production_days_a BETWEEN 1 AND 365",
            name="ck_params_production_days_a",
        ),
        CheckConstraint(
            "production_days_b BETWEEN 1 AND 365",
            name="ck_params_production_days_b",
        ),
        CheckConstraint(
            "production_days_c BETWEEN 1 AND 365",
            name="ck_params_production_days_c",
        ),
        CheckConstraint(
            "shipment_ideal_days BETWEEN 1 AND 365",
            name="ck_params_shipment_ideal",
        ),
        CheckConstraint(
            "shipment_normal_days > shipment_ideal_days "
            "AND shipment_normal_days <= 365",
            name="ck_params_shipment_normal",
        ),
        CheckConstraint(
            "shipment_breach_days > shipment_normal_days "
            "AND shipment_breach_days <= 365",
            name="ck_params_shipment_breach",
        ),
        CheckConstraint(
            "collection_ideal_days BETWEEN 1 AND 365",
            name="ck_params_collection_ideal",
        ),
        CheckConstraint(
            "collection_normal_days > collection_ideal_days "
            "AND collection_normal_days <= 365",
            name="ck_params_collection_normal",
        ),
        CheckConstraint(
            "collection_breach_days > collection_normal_days "
            "AND collection_breach_days <= 365",
            name="ck_params_collection_breach",
        ),
        Index("idx_params_last_modified_by", "last_modified_by"),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        default=1,
        server_default=text("1"),
    )
    category_a: Mapped[Decimal] = mapped_column(
        Numeric(3, 1),
        nullable=False,
        server_default=text("1.0"),
    )
    category_b: Mapped[Decimal] = mapped_column(
        Numeric(3, 1),
        nullable=False,
        server_default=text("1.5"),
    )
    category_c: Mapped[Decimal] = mapped_column(
        Numeric(3, 1),
        nullable=False,
        server_default=text("2.0"),
    )
    remote_warehouse: Mapped[Decimal] = mapped_column(
        Numeric(3, 1),
        nullable=False,
        server_default=text("1.5"),
    )
    pallet_multiple: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("false"),
    )
    coverage_high_months: Mapped[Decimal] = mapped_column(
        Numeric(4, 1),
        nullable=False,
        server_default=text("2.0"),
    )
    coverage_low_months: Mapped[Decimal] = mapped_column(
        Numeric(4, 1),
        nullable=False,
        server_default=text("4.0"),
    )
    production_days_a: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("10"),
    )
    production_days_b: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("20"),
    )
    production_days_c: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("60"),
    )
    shipment_ideal_days: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("3"),
    )
    shipment_normal_days: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("7"),
    )
    shipment_breach_days: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("14"),
    )
    collection_ideal_days: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("1"),
    )
    collection_normal_days: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("3"),
    )
    collection_breach_days: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("7"),
    )
    last_modified_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    last_modified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )

    modified_by_user: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[last_modified_by],
    )
