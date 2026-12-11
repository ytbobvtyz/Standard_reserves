"""Move elapsed normative requests from active to expired."""

from datetime import UTC, date, datetime

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.request import Request
from app.services.activity import record_activity


async def expire_elapsed_requests(
    db: AsyncSession, *, today: date | None = None
) -> int:
    """Persist expiry for normative requests whose last valid day is over.

    The calendar day of ``expiry_date`` stays active, the same rule as
    normative reads (``expiry_date >= today``). Normative rows are left in
    place. A second call does not write another ``normative_expired`` event.

    Call this before loading the requests that will be shown. The update does
    not refresh objects already present in the session.
    """
    current = today or date.today()
    now = datetime.now(UTC)
    result = await db.execute(
        update(Request)
        .where(
            Request.deleted_at.is_(None),
            Request.status == "active",
            Request.request_type == "normative",
            Request.expiry_date < current,
        )
        .values(status="expired", updated_at=now)
        .returning(
            Request.id,
            Request.client_name,
            Request.request_type,
            Request.expiry_date,
        ),
        execution_options={"synchronize_session": False},
    )
    rows = result.all()
    if not rows:
        return 0
    for row in rows:
        record_activity(
            db,
            event_type="normative_expired",
            entity_type="request",
            entity_id=row.id,
            request_id=row.id,
            label=f"Запрос ({row.client_name})",
            details={
                "request_type": row.request_type,
                "status": "expired",
                "expiry_date": (
                    row.expiry_date.isoformat() if row.expiry_date else None
                ),
            },
        )
    await db.commit()
    return len(rows)
