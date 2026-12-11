import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.request import Request
    from app.models.user import User


class RequestDecision(Base):
    """One approval, rejection, or resume. Later rounds do not erase earlier ones."""

    __tablename__ = "request_decisions"
    __table_args__ = (
        CheckConstraint(
            "stage IN ('pp', 'economy')",
            name="ck_request_decisions_stage",
        ),
        CheckConstraint(
            "action IN ('approve', 'reject', 'edit', 'resume')",
            name="ck_request_decisions_action",
        ),
        Index("idx_request_decisions_request_id", "request_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    stage: Mapped[str] = mapped_column(String(20), nullable=False)
    action: Mapped[str] = mapped_column(String(20), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
    )
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )

    request: Mapped["Request"] = relationship("Request", back_populates="decisions")
    user: Mapped["User"] = relationship("User")
