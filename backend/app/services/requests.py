from datetime import UTC, date, datetime
from decimal import Decimal
from io import BytesIO
from uuid import UUID

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy import inspect as sa_inspect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import APIError
from app.models.event import Event
from app.models.normative import Normative
from app.models.object import Object
from app.models.product import Product
from app.models.request import Request
from app.models.request_decision import RequestDecision
from app.models.request_item import RequestItem
from app.models.request_item_history import RequestItemHistory
from app.models.user import User
from app.schemas.request import (
    ALLOWED_DELETE_STATUSES,
    CANNOT_DELETE_APPROVED_CODE,
    CANNOT_DELETE_APPROVED_MESSAGE,
    ApprovalActor,
    HistoryChangedBy,
    ProductBrief,
    RequestApprovals,
    RequestCreate,
    RequestCreated,
    RequestDetail,
    RequestExpiryData,
    RequestHistoryEntry,
    RequestItemCreate,
    RequestItemCreated,
    RequestItemDetail,
    RequestItemHistoryEntry,
    RequestListItem,
    RequestUpdate,
    WarehouseBrief,
    validate_expiry_date_decrease,
    validate_expiry_date_limit,
)
from app.schemas.user import UserBrief
from app.services.activity import record_request_activity
from app.services.client_groups import normative_subject
from app.services.clients import require_client
from app.services.coefficients import CoefficientSet, item_coefficient_fields
from app.services.pallet import ceil_to_pallet
from app.services.params import is_pallet_multiple_enabled, load_coefficient_set
from app.services.request_expiry import expire_elapsed_requests
from app.services.request_resume import can_resume_request

VIEW_ALL_ROLES = {"pp", "economist", "logistics", "admin"}
EXPORT_ROLES = {"commercial", "logistics", "admin"}
REQUEST_EXPORT_HEADERS = [
    "ID запроса",
    "Статус",
    "Клиент",
    "Тип",
    "Дата создания",
    "Срок действия",
    "Артикул",
    "Название",
    "Склад",
    "Количество запрошено",
    "Количество утверждено",
    "Единица",
    "Комментарий",
]
REQUEST_STATUS_LABELS = {
    "draft": "Черновик",
    "pp_approved": "Ожидает ПП",
    "economy_check": "Ожидает экономиста",
    "active": "Активен",
    "approved": "Согласован",
    "rejected": "Отклонён",
    "expired": "Истёк",
    "executed": "Исполнен",
}
REQUEST_TYPE_LABELS = {
    "normative": "Норматив",
    "one_time": "Разовое",
}


def can_view_request(user: User, request: Request) -> bool:
    if user.role in VIEW_ALL_ROLES:
        return True
    return request.initiator_id == user.id


def can_create_request(user: User, request_type: str) -> bool:
    if user.role == "commercial":
        return True
    return user.role in {"logistics", "admin"} and request_type == "one_time"


def apply_own_requests_scope(user: User) -> UUID | None:
    if user.role in VIEW_ALL_ROLES:
        return None
    return user.id


async def validate_items(db: AsyncSession, items: list[RequestItemCreate]) -> None:
    pairs = [(item.product_code, item.warehouse_code) for item in items]
    if len(pairs) != len(set(pairs)):
        raise APIError(
            400,
            "DUPLICATE_ITEMS",
            "Позиции с одинаковым продуктом и складом недопустимы",
        )

    product_codes = {item.product_code for item in items}
    products = (
        (
            await db.execute(
                select(Product).where(
                    Product.code.in_(product_codes),
                    Product.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    products_by_code = {product.code: product for product in products}
    for code in product_codes:
        product = products_by_code.get(code)
        if product is None:
            raise APIError(400, "PRODUCT_NOT_FOUND", f"Продукт {code} не найден")
        if not product.is_active:
            raise APIError(400, "PRODUCT_INACTIVE", f"Продукт {code} неактивен")

    warehouse_codes = {item.warehouse_code for item in items}
    warehouses = (
        (
            await db.execute(
                select(Object).where(
                    Object.code.in_(warehouse_codes),
                    Object.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    warehouses_by_code = {warehouse.code: warehouse for warehouse in warehouses}
    for code in warehouse_codes:
        warehouse = warehouses_by_code.get(code)
        if warehouse is None:
            raise APIError(400, "OBJECT_NOT_FOUND", f"Объект {code} не найден")
        if warehouse.type != "warehouse":
            raise APIError(
                400,
                "INVALID_WAREHOUSE",
                f"Объект {code} не является складом",
            )
        if not warehouse.is_active:
            raise APIError(400, "OBJECT_INACTIVE", f"Объект {code} неактивен")


async def apply_pallet_rounding(
    db: AsyncSession, items: list[RequestItemCreate]
) -> list[RequestItemCreate]:
    if not await is_pallet_multiple_enabled(db):
        return items
    codes = {item.product_code for item in items}
    products = {
        product.code: product
        for product in (
            await db.scalars(
                select(Product).where(
                    Product.code.in_(codes),
                    Product.deleted_at.is_(None),
                )
            )
        ).all()
    }
    rounded: list[RequestItemCreate] = []
    for item in items:
        product = products.get(item.product_code)
        pallet_qty = None if product is None else product.pallet_qty
        weight_kg = None if product is None else product.weight_kg
        rounded.append(
            item.model_copy(
                update={
                    "quantity_requested": ceil_to_pallet(
                        Decimal(item.quantity_requested),
                        pallet_qty,
                        unit=item.unit,
                        weight_kg=weight_kg,
                    )
                }
            )
        )
    return rounded


def _build_items(items: list[RequestItemCreate]) -> list[RequestItem]:
    return [
        RequestItem(
            product_code=item.product_code,
            warehouse_code=item.warehouse_code,
            quantity_requested=item.quantity_requested,
            unit=item.unit,
            comment=item.comment,
        )
        for item in items
    ]


def _item_quantity(item: RequestItem) -> Decimal:
    if item.quantity_approved is not None:
        return item.quantity_approved
    return item.quantity_requested


def _item_created(
    item: RequestItem, coeffs: CoefficientSet | None = None
) -> RequestItemCreated:
    fields = item_coefficient_fields(
        item.product, item.warehouse, item.quantity_requested, coeffs
    )
    return RequestItemCreated(
        id=item.id,
        product_code=item.product_code,
        warehouse_code=item.warehouse_code,
        quantity_requested=item.quantity_requested,
        quantity_approved=item.quantity_approved,
        rejected=bool(item.rejected),
        unit=item.unit,
        comment=item.comment,
        category=fields["category"],
        category_factor=fields["category_factor"],
        long_distance=fields["long_distance"],
        distance_factor=fields["distance_factor"],
        requirement=fields["requirement"],
    )


def _client_label(request: Request) -> str:
    client = request.__dict__.get("client")
    if client is not None:
        return client.name
    return request.client_name


def _department_name(request: Request) -> str | None:
    if request.department is not None:
        return request.department.name
    if request.initiator is not None:
        return request.initiator.department
    return None


def _created_schema(
    request: Request, coeffs: CoefficientSet | None = None
) -> RequestCreated:
    return RequestCreated(
        id=request.id,
        request_type=request.request_type,
        status=request.status,
        client_id=request.client_id,
        client_name=_client_label(request),
        initiator_id=request.initiator_id,
        department_id=request.department_id,
        expiry_date=request.expiry_date,
        auto_complete_previous=request.auto_complete_previous,
        items=[_item_created(item, coeffs) for item in request.live_items()],
        created_at=request.created_at,
    )


def to_list_item(
    request: Request, viewer: User | None = None
) -> RequestListItem:
    lines = request.live_items()
    total = sum((item.quantity_requested for item in lines), Decimal("0"))
    return RequestListItem(
        id=request.id,
        request_type=request.request_type,
        status=request.status,
        client_id=request.client_id,
        client_name=_client_label(request),
        initiator=UserBrief.model_validate(request.initiator),
        department_id=request.department_id,
        department_name=_department_name(request),
        items_count=len(lines),
        total_quantity=total,
        expiry_date=request.expiry_date,
        can_resume=can_resume_request(request, viewer),
        created_at=request.created_at,
    )


def _execution_history_comment(request: Request) -> str | None:
    parts: list[str] = []
    if request.order_number:
        parts.append(f"Разнарядка: {request.order_number}")
    if request.executed_comment:
        parts.append(request.executed_comment)
    return ". ".join(parts) or None


def _loaded_decisions(request: Request) -> list[RequestDecision]:
    if "decisions" in sa_inspect(request).unloaded:
        return []
    return list(request.decisions)


def _loaded_events(request: Request) -> list[Event]:
    if "events" in sa_inspect(request).unloaded:
        return []
    return list(request.events)


def _history(request: Request) -> list[RequestHistoryEntry]:
    entries = [
        RequestHistoryEntry(
            timestamp=request.created_at,
            action="created",
            user_name=request.initiator.full_name if request.initiator else None,
            comment=request.initiator_comment,
        )
    ]
    decisions = _loaded_decisions(request)
    if decisions:
        if request.status != "draft":
            entries.append(
                RequestHistoryEntry(
                    timestamp=request.created_at,
                    action="submitted",
                    user_name=(
                        request.initiator.full_name if request.initiator else None
                    ),
                )
            )
        for decision in sorted(decisions, key=lambda item: item.created_at):
            actor = decision.user.full_name if decision.user is not None else None
            entries.append(
                RequestHistoryEntry(
                    timestamp=decision.created_at,
                    action=decision.action,
                    user_name=actor,
                    comment=decision.comment,
                )
            )
    elif request.status != "draft":
        entries.append(
            RequestHistoryEntry(
                timestamp=request.updated_at,
                action="submitted",
                user_name=request.initiator.full_name if request.initiator else None,
            )
        )
    if not decisions and request.pp_approved_at:
        entries.append(
            RequestHistoryEntry(
                timestamp=request.pp_approved_at,
                action=request.pp_action or "pp_reviewed",
                user_name=(
                    request.pp_approver.full_name if request.pp_approver else None
                ),
                comment=request.comment_pp,
            )
        )
    if not decisions and request.economy_approved_at:
        entries.append(
            RequestHistoryEntry(
                timestamp=request.economy_approved_at,
                action=request.economy_action or "economy_reviewed",
                user_name=(
                    request.economy_approver.full_name
                    if request.economy_approver
                    else None
                ),
                comment=request.comment_economy,
            )
        )
    expired_moments = [
        event.created_at
        for event in _loaded_events(request)
        if event.event_type == "normative_expired"
    ]
    if expired_moments:
        entries.append(
            RequestHistoryEntry(
                timestamp=min(expired_moments),
                action="expired",
            )
        )
    if request.executed_at:
        entries.append(
            RequestHistoryEntry(
                timestamp=request.executed_at,
                action="executed",
                user_name=request.executor.full_name if request.executor else None,
                comment=_execution_history_comment(request),
            )
        )
    return entries


def to_detail(
    request: Request,
    coeffs: CoefficientSet | None = None,
    viewer: User | None = None,
) -> RequestDetail:
    return RequestDetail(
        id=request.id,
        request_type=request.request_type,
        status=request.status,
        client_id=request.client_id,
        client_name=_client_label(request),
        initiator=UserBrief.model_validate(request.initiator),
        department_id=request.department_id,
        department_name=_department_name(request),
        initiator_comment=request.initiator_comment,
        comment_pp=request.comment_pp,
        comment_economy=request.comment_economy,
        expiry_date=request.expiry_date,
        auto_complete_previous=request.auto_complete_previous,
        order_number=request.order_number,
        executed_at=request.executed_at,
        executed_comment=request.executed_comment,
        executed_by=(
            UserBrief.model_validate(request.executor) if request.executor else None
        ),
        items=[
            RequestItemDetail(
                id=item.id,
                product=ProductBrief(
                    code=item.product.code,
                    name=item.product.name,
                    category=item.product.category.strip(),
                    weight_kg=item.product.weight_kg,
                    pallet_qty=item.product.pallet_qty,
                ),
                warehouse=WarehouseBrief(
                    code=item.warehouse.code,
                    name=item.warehouse.name,
                    long_distance=bool(item.warehouse.long_distance),
                ),
                quantity_requested=item.quantity_requested,
                quantity_approved=item.quantity_approved,
                rejected=bool(item.rejected),
                unit=item.unit,
                comment=item.comment,
                category_factor=fields["category_factor"],
                long_distance=fields["long_distance"],
                distance_factor=fields["distance_factor"],
                requirement=fields["requirement"],
            )
            for item in request.live_items()
            for fields in [
                item_coefficient_fields(
                    item.product, item.warehouse, _item_quantity(item), coeffs
                )
            ]
        ],
        approvals=RequestApprovals(
            pp=ApprovalActor(
                approved_at=request.pp_approved_at,
                approved_by=(
                    UserBrief.model_validate(request.pp_approver)
                    if request.pp_approver
                    else None
                ),
                action=request.pp_action,
            ),
            economy=ApprovalActor(
                approved_at=request.economy_approved_at,
                approved_by=(
                    UserBrief.model_validate(request.economy_approver)
                    if request.economy_approver
                    else None
                ),
                action=request.economy_action,
            ),
        ),
        history=_history(request),
        can_resume=can_resume_request(request, viewer),
        created_at=request.created_at,
        updated_at=request.updated_at,
    )


DETAIL_OPTIONS = (
    selectinload(Request.items).selectinload(RequestItem.product),
    selectinload(Request.items).selectinload(RequestItem.warehouse),
    selectinload(Request.client),
    selectinload(Request.initiator),
    selectinload(Request.department),
    selectinload(Request.pp_approver),
    selectinload(Request.economy_approver),
    selectinload(Request.executor),
    selectinload(Request.decisions).selectinload(RequestDecision.user),
    selectinload(Request.events),
)

LIST_OPTIONS = (
    selectinload(Request.items),
    selectinload(Request.client),
    selectinload(Request.initiator),
    selectinload(Request.department),
)


async def load_request(
    db: AsyncSession,
    request_id: UUID,
    *,
    for_detail: bool = True,
) -> Request:
    options = DETAIL_OPTIONS if for_detail else LIST_OPTIONS
    result = await db.execute(
        select(Request)
        .options(*options)
        .where(Request.id == request_id, Request.deleted_at.is_(None))
    )
    request = result.scalar_one_or_none()
    if request is None:
        raise APIError(404, "NOT_FOUND", "Запрос не найден")
    return request


async def get_visible_request(
    db: AsyncSession, request_id: UUID, user: User
) -> Request:
    request = await load_request(db, request_id)
    if not can_view_request(user, request):
        raise APIError(403, "FORBIDDEN", "Недостаточно прав")
    return request


async def get_request_item_history(
    db: AsyncSession, request_id: UUID, user: User
) -> list[RequestItemHistoryEntry]:
    await get_visible_request(db, request_id, user)
    result = await db.execute(
        select(RequestItemHistory)
        .options(
            selectinload(RequestItemHistory.changed_by_user),
            selectinload(RequestItemHistory.request_item).selectinload(
                RequestItem.product
            ),
            selectinload(RequestItemHistory.request_item).selectinload(
                RequestItem.warehouse
            ),
        )
        .join(RequestItem, RequestItem.id == RequestItemHistory.request_item_id)
        .where(RequestItem.request_id == request_id)
        .order_by(RequestItemHistory.changed_at.asc())
    )
    entries: list[RequestItemHistoryEntry] = []
    for row in result.scalars().unique().all():
        changer = row.changed_by_user
        item = row.request_item
        entries.append(
            RequestItemHistoryEntry(
                item_id=row.request_item_id,
                product_code=item.product_code,
                product_name=item.product.name if item.product is not None else "",
                warehouse_code=item.warehouse_code,
                warehouse_name=(
                    item.warehouse.name if item.warehouse is not None else ""
                ),
                field_name=row.field_name,
                old_value=row.old_value,
                new_value=row.new_value,
                changed_by=HistoryChangedBy(
                    id=changer.id if changer else row.changed_by,
                    full_name=changer.full_name if changer else "",
                    role=changer.role if changer else "",
                ),
                changed_at=row.changed_at,
                comment=row.comment,
            )
        )
    return entries


def ensure_request_owner(request: Request, user: User) -> None:
    if request.initiator_id != user.id:
        raise APIError(403, "FORBIDDEN", "Только инициатор может удалить запрос")


def ensure_draft_owner(request: Request, user: User) -> None:
    if request.initiator_id != user.id:
        raise APIError(403, "FORBIDDEN", "Недостаточно прав")
    if request.status != "draft":
        raise APIError(
            400,
            "INVALID_STATUS",
            "Действие доступно только для черновика",
        )


async def create_request(
    db: AsyncSession, user: User, body: RequestCreate
) -> RequestCreated:
    if not can_create_request(user, body.request_type):
        raise APIError(403, "FORBIDDEN", "Недостаточно прав")
    if body.request_type == "normative" and body.expiry_date is None:
        raise APIError(
            400,
            "VALIDATION_ERROR",
            "Для нормативного запроса укажите срок действия",
        )
    validate_expiry_date_limit(body.expiry_date)
    await validate_items(db, body.items)
    items = await apply_pallet_rounding(db, body.items)

    client = await require_client(db, body.client_id)
    if body.request_type == "normative":
        client = await normative_subject(db, client)
    request = Request(
        request_type=body.request_type,
        status="draft",
        client_id=client.id,
        client_name=client.name,
        initiator_id=user.id,
        department_id=user.department_id,
        initiator_comment=body.comment,
        expiry_date=body.expiry_date,
        auto_complete_previous=False,
        items=_build_items(items),
    )
    db.add(request)
    record_request_activity(
        db,
        event_type="request_created",
        user=user,
        request=request,
    )
    await db.commit()
    request = await load_request(db, request.id)
    coeffs = await load_coefficient_set(db)
    return _created_schema(request, coeffs)


async def update_draft(
    db: AsyncSession, request: Request, body: RequestUpdate
) -> Request:
    if body.client_id is not None:
        client = await require_client(db, body.client_id)
        if request.request_type == "normative":
            client = await normative_subject(db, client)
        request.client_id = client.id
        request.client_name = client.name
    if body.comment is not None:
        request.initiator_comment = body.comment
    if body.expiry_date is not None:
        validate_expiry_date_limit(body.expiry_date, request.created_at)
        request.expiry_date = body.expiry_date
    if body.items is not None:
        await validate_items(db, body.items)
        items = await apply_pallet_rounding(db, body.items)
        request.items.clear()
        await db.flush()
        request.items.extend(_build_items(items))
    await db.commit()
    return await load_request(db, request.id, for_detail=False)


async def _soft_delete_related_normatives(
    db: AsyncSession, request: Request, deleted_at: datetime
) -> None:
    result = await db.execute(
        select(Normative).where(
            Normative.request_id == request.id,
            Normative.deleted_at.is_(None),
        )
    )
    for normative in result.scalars().all():
        normative.deleted_at = deleted_at


async def soft_delete_request(db: AsyncSession, request: Request, user: User) -> None:
    ensure_request_owner(request, user)
    if request.status not in ALLOWED_DELETE_STATUSES:
        raise APIError(
            400,
            CANNOT_DELETE_APPROVED_CODE,
            CANNOT_DELETE_APPROVED_MESSAGE,
        )

    now = datetime.now(UTC)
    request.deleted_at = now
    await _soft_delete_related_normatives(db, request, now)
    record_request_activity(
        db,
        event_type="request_deleted",
        user=user,
        request=request,
    )
    await db.commit()


async def update_active_expiry(
    db: AsyncSession, request: Request, user: User, expiry_date: date
) -> Request:
    if not can_view_request(user, request) or user.role == "guest":
        raise APIError(403, "FORBIDDEN", "Недостаточно прав")
    if request.status != "active" or request.request_type != "normative":
        raise APIError(
            400,
            "INVALID_STATUS",
            "Изменение даты доступно только для активного норматива",
        )
    previous = request.expiry_date
    validate_expiry_date_decrease(expiry_date, previous)
    request.expiry_date = expiry_date
    result = await db.execute(
        select(Normative).where(
            Normative.request_id == request.id,
            Normative.deleted_at.is_(None),
        )
    )
    for normative in result.scalars().all():
        normative.expiry_date = expiry_date
    if previous != expiry_date:
        record_request_activity(
            db,
            event_type="request_expiry_changed",
            user=user,
            request=request,
            details={
                "old_expiry_date": previous.isoformat() if previous else None,
                "expiry_date": expiry_date.isoformat(),
            },
        )
    await db.commit()
    return await load_request(db, request.id, for_detail=False)


def to_expiry_data(request: Request) -> RequestExpiryData:
    return RequestExpiryData(
        id=request.id,
        status=request.status,
        expiry_date=request.expiry_date,
        updated_at=request.updated_at,
    )


def _export_comment(request: Request, item: RequestItem | None) -> str:
    if item is not None and item.comment:
        return item.comment
    return request.initiator_comment or ""


def build_requests_export_xlsx(requests: list[Request]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Запросы"
    sheet.append(REQUEST_EXPORT_HEADERS)

    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill("solid", fgColor="305496")
    header_alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    thin = Border(
        left=Side(style="thin", color="D9D9D9"),
        right=Side(style="thin", color="D9D9D9"),
        top=Side(style="thin", color="D9D9D9"),
        bottom=Side(style="thin", color="D9D9D9"),
    )
    for cell in sheet[1]:
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = header_alignment
        cell.border = thin
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(REQUEST_EXPORT_HEADERS))}1"
    widths = [38, 22, 28, 14, 16, 16, 12, 32, 24, 22, 22, 12, 36]
    for index, width in enumerate(widths, start=1):
        sheet.column_dimensions[get_column_letter(index)].width = width
    sheet.row_dimensions[1].height = 22

    for request in requests:
        ordered_items = sorted(
            request.live_items(),
            key=lambda item: (item.product_code, item.warehouse_code),
        )
        item_rows: list[RequestItem | None] = ordered_items or [None]
        created = request.created_at.date() if request.created_at else None
        for item in item_rows:
            product = item.product if item is not None else None
            warehouse = item.warehouse if item is not None else None
            approved = None if item is None or item.rejected else item.quantity_approved
            sheet.append(
                [
                    str(request.id),
                    REQUEST_STATUS_LABELS.get(request.status, request.status),
                    request.client_name,
                    REQUEST_TYPE_LABELS.get(request.request_type, request.request_type),
                    created,
                    request.expiry_date,
                    product.code if product is not None else None,
                    product.name if product is not None else "",
                    warehouse.name if warehouse is not None else "",
                    float(item.quantity_requested) if item is not None else None,
                    float(approved) if approved is not None else None,
                    item.unit if item is not None else "",
                    _export_comment(request, item),
                ]
            )
            row_idx = sheet.max_row
            for col in range(1, len(REQUEST_EXPORT_HEADERS) + 1):
                cell = sheet.cell(row=row_idx, column=col)
                cell.border = thin
                cell.alignment = Alignment(
                    vertical="center",
                    wrap_text=col in {3, 8, 9, 13},
                )
            for col in (5, 6):
                sheet.cell(row=row_idx, column=col).number_format = "DD.MM.YYYY"
            for col in (10, 11):
                sheet.cell(row=row_idx, column=col).number_format = "#,##0.######"

    if sheet.max_row > 1:
        last_col = get_column_letter(len(REQUEST_EXPORT_HEADERS))
        sheet.auto_filter.ref = f"A1:{last_col}{sheet.max_row}"

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


async def export_requests_xlsx(
    db: AsyncSession,
    user: User,
    request_ids: list[UUID],
) -> bytes:
    await expire_elapsed_requests(db)
    if user.role not in EXPORT_ROLES:
        raise APIError(403, "FORBIDDEN", "Недостаточно прав")
    unique_ids = list(dict.fromkeys(request_ids))
    if not unique_ids:
        raise APIError(400, "BAD_REQUEST", "Не выбраны запросы")
    result = await db.execute(
        select(Request)
        .options(*DETAIL_OPTIONS)
        .where(Request.id.in_(unique_ids), Request.deleted_at.is_(None))
    )
    found = {item.id: item for item in result.scalars().unique().all()}
    if any(item_id not in found for item_id in unique_ids):
        raise APIError(404, "NOT_FOUND", "Запрос не найден")
    if user.role == "commercial" and any(
        found[item_id].initiator_id != user.id for item_id in unique_ids
    ):
        raise APIError(403, "FORBIDDEN", "Можно выгружать только свои запросы")
    return build_requests_export_xlsx([found[item_id] for item_id in unique_ids])


async def submit_draft(
    db: AsyncSession,
    request: Request,
    user: User,
    *,
    auto_complete_previous: bool = False,
) -> Request:
    if request.request_type == "normative":
        request.auto_complete_previous = auto_complete_previous
    else:
        request.auto_complete_previous = False
    request.status = "pp_approved"
    record_request_activity(
        db,
        event_type="request_submitted",
        user=user,
        request=request,
    )
    await db.commit()
    return await load_request(db, request.id, for_detail=False)
