"""Send a rejected normative request back to the stage that rejected it."""

from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import APIError
from app.models.request import Request
from app.models.request_decision import RequestDecision
from app.models.request_item import RequestItem
from app.models.request_item_history import RequestItemHistory
from app.models.user import User
from app.schemas.request import RequestResume
from app.services.activity import record_request_activity
from app.services.pallet import is_exact_pallet_multiple
from app.services.params import is_pallet_multiple_enabled

RESUME_MONTHS = 1
RESUME_EXPIRED_MESSAGE = (
    "Возобновление недоступно: до конца срока действия осталось меньше месяца"
)
RESUME_STAGE_USED_MESSAGE = "Повторное возобновление этого этапа недоступно"
RESUME_KEEP_LINE_MESSAGE = "Должна остаться хотя бы одна позиция"
RESUME_PP_LINE_MESSAGE = (
    "Должна остаться хотя бы одна позиция, которую ПП не отклонило"
)


def rejecting_stage(request: Request) -> str | None:
    pp_rejected = request.pp_action == "reject" and request.pp_approved_at is not None
    economy_rejected = (
        request.economy_action == "reject" and request.economy_approved_at is not None
    )
    if pp_rejected and economy_rejected:
        assert request.economy_approved_at is not None
        assert request.pp_approved_at is not None
        if request.economy_approved_at >= request.pp_approved_at:
            return "economy"
        return "pp"
    if economy_rejected:
        return "economy"
    if pp_rejected:
        return "pp"
    return None


def resume_expiry_open(expiry_date: date | None, today: date | None = None) -> bool:
    if expiry_date is None:
        return False
    current = today or datetime.now(UTC).date()
    return expiry_date >= Request.add_months(current, RESUME_MONTHS)


def can_resume_request(request: Request, viewer: User | None) -> bool:
    if viewer is None or request.initiator_id != viewer.id:
        return False
    if request.deleted_at is not None:
        return False
    if request.request_type != "normative" or request.status != "rejected":
        return False
    stage = rejecting_stage(request)
    if stage is None:
        return False
    used = request.pp_resume_count if stage == "pp" else request.economy_resume_count
    if used > 0:
        return False
    return resume_expiry_open(request.expiry_date)


def latest_resume_comment(request: Request, stage: str) -> str | None:
    matches = [
        item
        for item in request.decisions
        if item.action == "resume" and item.stage == stage
    ]
    if not matches:
        return None
    matches.sort(key=lambda item: item.created_at)
    return matches[-1].comment


def add_decision(
    db: AsyncSession,
    request: Request,
    *,
    stage: str,
    action: str,
    user: User,
    comment: str | None,
    created_at: datetime,
) -> None:
    db.add(
        RequestDecision(
            request_id=request.id,
            stage=stage,
            action=action,
            user_id=user.id,
            comment=comment,
            created_at=created_at,
        )
    )


def _item_key(item: RequestItem) -> tuple[int, int]:
    return (item.product_code, item.warehouse_code)


def _ceiling(item: RequestItem) -> Decimal:
    if item.quantity_approved is not None:
        return Decimal(item.quantity_approved)
    return Decimal(item.quantity_requested)


def _record_change(
    db: AsyncSession,
    item: RequestItem,
    *,
    field_name: str,
    old_value: Decimal,
    new_value: Decimal,
    user: User,
    comment: str,
) -> None:
    if old_value == new_value:
        return
    db.add(
        RequestItemHistory(
            request_item_id=item.id,
            field_name=field_name,
            old_value=old_value,
            new_value=new_value,
            changed_by=user.id,
            comment=comment,
        )
    )


def _set_rejected(
    db: AsyncSession,
    item: RequestItem,
    rejected: bool,
    user: User,
    comment: str,
) -> None:
    if bool(item.rejected) == rejected:
        return
    _record_change(
        db,
        item,
        field_name="rejected",
        old_value=Decimal(1 if item.rejected else 0),
        new_value=Decimal(1 if rejected else 0),
        user=user,
        comment=comment,
    )
    item.rejected = rejected


async def resume_request(
    db: AsyncSession,
    request: Request,
    user: User,
    body: RequestResume,
) -> Request:
    if request.initiator_id != user.id:
        raise APIError(403, "FORBIDDEN", "Только инициатор может возобновить запрос")
    if request.request_type != "normative":
        raise APIError(
            400,
            "INVALID_STATUS",
            "Возобновлять можно только нормативный запрос",
        )
    if request.status != "rejected":
        raise APIError(
            400,
            "INVALID_STATUS",
            "Возобновление недоступно для текущего статуса",
        )
    stage = rejecting_stage(request)
    if stage is None:
        raise APIError(
            400,
            "INVALID_STATUS",
            "Возобновление недоступно для текущего статуса",
        )
    used = request.pp_resume_count if stage == "pp" else request.economy_resume_count
    if used > 0:
        raise APIError(400, "INVALID_STATUS", RESUME_STAGE_USED_MESSAGE)
    if not resume_expiry_open(request.expiry_date):
        raise APIError(400, "INVALID_STATUS", RESUME_EXPIRED_MESSAGE)

    comment = body.comment.strip()
    if not comment:
        raise APIError(
            400,
            "VALIDATION_ERROR",
            "Комментарий обязателен при возобновлении",
        )
    if not body.items:
        raise APIError(400, "VALIDATION_ERROR", RESUME_KEEP_LINE_MESSAGE)

    seen: set[tuple[int, int]] = set()
    for change in body.items:
        key = (change.product_code, change.warehouse_code)
        if key in seen:
            raise APIError(400, "VALIDATION_ERROR", "Позиция указана дважды")
        seen.add(key)

    active = {_item_key(item): item for item in request.live_items()}
    kept: list[tuple[RequestItem, Decimal]] = []
    for change in body.items:
        item = active.get((change.product_code, change.warehouse_code))
        if item is None:
            raise APIError(
                400,
                "ITEM_NOT_FOUND",
                f"Позиция {change.product_code}/{change.warehouse_code} не найдена",
            )
        new_qty = Decimal(change.quantity)
        ceiling = _ceiling(item)
        if new_qty > ceiling:
            raise APIError(
                400,
                "VALIDATION_ERROR",
                f"Нельзя увеличить количество позиции {change.product_code}",
            )
        kept.append((item, new_qty))

    if stage == "economy" and all(item.pp_rejected for item, _qty in kept):
        raise APIError(400, "VALIDATION_ERROR", RESUME_PP_LINE_MESSAGE)

    pallet_on = await is_pallet_multiple_enabled(db)
    if pallet_on:
        for item, new_qty in kept:
            ceiling = _ceiling(item)
            if new_qty == ceiling:
                continue
            product = item.product
            pallet_qty = None if product is None else product.pallet_qty
            weight_kg = None if product is None else product.weight_kg
            if not is_exact_pallet_multiple(
                new_qty,
                pallet_qty,
                unit=item.unit,
                weight_kg=weight_kg,
            ):
                raise APIError(
                    400,
                    "VALIDATION_ERROR",
                    "Количество позиции "
                    f"{item.product_code} должно быть кратно поддону",
                )

    now = datetime.now(UTC)
    kept_ids = {item.id for item, _qty in kept}
    try:
        for item in request.live_items():
            if item.id in kept_ids:
                continue
            _record_change(
                db,
                item,
                field_name="withdrawn",
                old_value=Decimal(0),
                new_value=Decimal(1),
                user=user,
                comment=comment,
            )
            item.deleted_at = now

        for item, new_qty in kept:
            requested = Decimal(item.quantity_requested)
            _record_change(
                db,
                item,
                field_name="quantity_requested",
                old_value=requested,
                new_value=new_qty,
                user=user,
                comment=comment,
            )
            item.quantity_requested = new_qty
            if item.quantity_approved is not None:
                approved = Decimal(item.quantity_approved)
                _record_change(
                    db,
                    item,
                    field_name="quantity_approved",
                    old_value=approved,
                    new_value=new_qty,
                    user=user,
                    comment=comment,
                )
                item.quantity_approved = new_qty
            if stage == "pp":
                _set_rejected(db, item, False, user, comment)
                item.pp_rejected = False
            else:
                _set_rejected(db, item, bool(item.pp_rejected), user, comment)

        if stage == "pp":
            request.pp_resume_count += 1
            request.status = "pp_approved"
        else:
            request.economy_resume_count += 1
            request.status = "economy_check"
        add_decision(
            db,
            request,
            stage=stage,
            action="resume",
            user=user,
            comment=comment,
            created_at=now,
        )
        record_request_activity(
            db,
            event_type="request_resumed",
            user=user,
            request=request,
            details={"stage": stage},
        )
        await db.commit()
    except APIError:
        await db.rollback()
        raise
    except Exception:
        await db.rollback()
        raise

    from app.services.requests import load_request

    return await load_request(db, request.id)


def resumed_queue_fields(request: Request) -> tuple[bool, str | None, str | None]:
    if request.status == "pp_approved" and request.pp_resume_count > 0:
        return True, request.comment_pp, latest_resume_comment(request, "pp")
    if request.status == "economy_check" and request.economy_resume_count > 0:
        return (
            True,
            request.comment_economy,
            latest_resume_comment(request, "economy"),
        )
    return False, None, None
