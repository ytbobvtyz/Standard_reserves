from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, require_roles
from app.core.exceptions import APIError
from app.core.pagination import paginate
from app.models.request import Request
from app.models.request_item import RequestItem
from app.models.user import User
from app.schemas.common import (
    MessageResponse,
    PaginatedResponse,
    PaginationMeta,
    SuccessResponse,
)
from app.schemas.optimal import OptimalCalculateData, OptimalCalculateRequest
from app.schemas.request import (
    DraftItemsExportBody,
    DraftItemsImportResult,
    OverlappingNormativesData,
    OverlappingNormativesQuery,
    OverlappingRequestRef,
    RequestCreate,
    RequestCreated,
    RequestDetail,
    RequestExpiryData,
    RequestExpiryUpdate,
    RequestExportBody,
    RequestItemHistoryEntry,
    RequestListItem,
    RequestResume,
    RequestStatusData,
    RequestSubmit,
    RequestUpdate,
)
from app.services.activity import commit_activity
from app.services.normative_dates import find_overlapping_requests
from app.services.optimal_stock import calculate_optimal
from app.services.params import load_coefficient_set
from app.services.request_draft_excel import (
    export_draft_items_xlsx,
    import_draft_items_xlsx,
)
from app.services.request_expiry import expire_elapsed_requests
from app.services.request_resume import resume_request
from app.services.requests import (
    LIST_OPTIONS,
    apply_own_requests_scope,
    create_request,
    ensure_draft_owner,
    export_requests_xlsx,
    get_request_item_history,
    get_visible_request,
    load_request,
    soft_delete_request,
    submit_draft,
    to_detail,
    to_expiry_data,
    to_list_item,
    update_active_expiry,
    update_draft,
)

EXPORT_REQUESTS = require_roles("commercial", "logistics", "admin")
MAX_UPLOAD_SIZE = 10 * 1024 * 1024

router = APIRouter(tags=["Запросы"])


@router.post(
    "/requests",
    response_model=SuccessResponse[RequestCreated],
    status_code=201,
)
async def create_request_endpoint(
    body: RequestCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[RequestCreated]:
    data = await create_request(db, current_user, body)
    return SuccessResponse(data=data)


@router.post(
    "/requests/calculate-optimal",
    response_model=SuccessResponse[OptimalCalculateData],
)
async def calculate_optimal_endpoint(
    body: OptimalCalculateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[OptimalCalculateData]:
    data = await calculate_optimal(db, current_user, body)
    return SuccessResponse(data=data)


@router.post(
    "/requests/overlapping-normatives",
    response_model=SuccessResponse[OverlappingNormativesData],
)
async def overlapping_normatives(
    body: OverlappingNormativesQuery,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[OverlappingNormativesData]:
    found = await find_overlapping_requests(
        db,
        client_id=body.client_id,
        positions=[(item.product_code, item.warehouse_code) for item in body.items],
        exclude_request_id=body.exclude_request_id,
    )
    return SuccessResponse(
        data=OverlappingNormativesData(
            requests=[
                OverlappingRequestRef(
                    id=item.id,
                    created_at=item.created_at,
                    expiry_date=item.expiry_date,
                )
                for item in found
            ]
        )
    )


@router.post("/requests/export")
async def export_requests(
    body: RequestExportBody,
    current_user: User = Depends(EXPORT_REQUESTS),
    db: AsyncSession = Depends(get_db),
) -> Response:
    content = await export_requests_xlsx(db, current_user, body.request_ids)
    await commit_activity(
        db,
        event_type="export_generated",
        user=current_user,
        label="Экспорт запросов",
        details={"kind": "requests", "count": len(body.request_ids)},
    )
    filename = f"requests_export_{date.today().isoformat()}.xlsx"
    return Response(
        content=content,
        media_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/requests/draft-items/export")
async def export_draft_items(
    body: DraftItemsExportBody,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    content = await export_draft_items_xlsx(db, current_user, body)
    filename = f"request_items_{date.today().isoformat()}.xlsx"
    return Response(
        content=content,
        media_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/requests/draft-items/import",
    response_model=SuccessResponse[DraftItemsImportResult],
)
async def import_draft_items(
    request_type: Literal["normative", "one_time"] = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[DraftItemsImportResult]:
    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE:
        raise APIError(400, "INVALID_FILE", "Размер файла не должен превышать 10 МБ")
    data = await import_draft_items_xlsx(
        db,
        current_user,
        content,
        file.filename or "items.xlsx",
        request_type,
    )
    return SuccessResponse(data=data)


@router.get("/requests", response_model=PaginatedResponse[list[RequestListItem]])
async def list_requests(
    type: Literal["normative", "one_time"] | None = Query(default=None),
    status: str | None = Query(default=None),
    client_name: str | None = Query(default=None),
    initiator_id: UUID | None = Query(default=None),
    warehouse_code: int | None = Query(default=None),
    product_code: int | None = Query(default=None),
    department_id: UUID | None = Query(default=None),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[list[RequestListItem]]:
    await expire_elapsed_requests(db)
    conditions = [Request.deleted_at.is_(None)]
    scoped_initiator = apply_own_requests_scope(current_user)
    if scoped_initiator is not None:
        conditions.append(Request.initiator_id == scoped_initiator)
    elif initiator_id is not None:
        conditions.append(Request.initiator_id == initiator_id)
    if type:
        conditions.append(Request.request_type == type)
    if status:
        conditions.append(Request.status == status)
    if client_name:
        conditions.append(Request.client_name.ilike(f"%{client_name.strip()}%"))
    if department_id is not None:
        conditions.append(Request.department_id == department_id)
    if from_date:
        conditions.append(func.date(Request.created_at) >= from_date)
    if to_date:
        conditions.append(func.date(Request.created_at) <= to_date)
    if warehouse_code is not None:
        conditions.append(
            exists(
                select(RequestItem.id).where(
                    RequestItem.request_id == Request.id,
                    RequestItem.warehouse_code == warehouse_code,
                    RequestItem.deleted_at.is_(None),
                )
            )
        )
    if product_code is not None:
        conditions.append(
            exists(
                select(RequestItem.id).where(
                    RequestItem.request_id == Request.id,
                    RequestItem.product_code == product_code,
                    RequestItem.deleted_at.is_(None),
                )
            )
        )

    total = await db.scalar(
        select(func.count()).select_from(Request).where(*conditions)
    )
    result = await db.execute(
        paginate(
            select(Request)
            .options(*LIST_OPTIONS)
            .where(*conditions)
            .order_by(Request.created_at.desc()),
            page,
            limit,
        )
    )
    requests = result.scalars().unique().all()
    return PaginatedResponse(
        data=[to_list_item(item, current_user) for item in requests],
        meta=PaginationMeta(page=page, limit=limit, total=total or 0),
    )


@router.get("/requests/{request_id}", response_model=SuccessResponse[RequestDetail])
async def get_request(
    request_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[RequestDetail]:
    await expire_elapsed_requests(db)
    request = await get_visible_request(db, request_id, current_user)
    coeffs = await load_coefficient_set(db)
    return SuccessResponse(data=to_detail(request, coeffs, current_user))


@router.get(
    "/requests/{request_id}/history",
    response_model=SuccessResponse[list[RequestItemHistoryEntry]],
)
async def get_request_history(
    request_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[list[RequestItemHistoryEntry]]:
    data = await get_request_item_history(db, request_id, current_user)
    return SuccessResponse(data=data)


@router.put("/requests/{request_id}", response_model=SuccessResponse[RequestStatusData])
async def update_request(
    request_id: UUID,
    body: RequestUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[RequestStatusData]:
    request = await load_request(db, request_id)
    ensure_draft_owner(request, current_user)
    updated = await update_draft(db, request, body)
    return SuccessResponse(
        data=RequestStatusData(
            id=updated.id,
            status=updated.status,
            updated_at=updated.updated_at,
        )
    )


@router.delete("/requests/{request_id}", response_model=MessageResponse)
async def delete_request(
    request_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    request = await load_request(db, request_id)
    await soft_delete_request(db, request, current_user)
    return MessageResponse(message="Запрос удален")


@router.patch(
    "/requests/{request_id}/expiry-date",
    response_model=SuccessResponse[RequestExpiryData],
)
async def patch_request_expiry(
    request_id: UUID,
    body: RequestExpiryUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[RequestExpiryData]:
    request = await load_request(db, request_id)
    updated = await update_active_expiry(db, request, current_user, body.expiry_date)
    return SuccessResponse(data=to_expiry_data(updated))


@router.post(
    "/requests/{request_id}/resume",
    response_model=SuccessResponse[RequestStatusData],
)
async def resume_rejected_request(
    request_id: UUID,
    body: RequestResume,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[RequestStatusData]:
    request = await load_request(db, request_id)
    resumed = await resume_request(db, request, current_user, body)
    return SuccessResponse(
        data=RequestStatusData(
            id=resumed.id,
            status=resumed.status,
            updated_at=resumed.updated_at,
        )
    )


@router.post(
    "/requests/{request_id}/submit",
    response_model=SuccessResponse[RequestStatusData],
)
async def submit_request(
    request_id: UUID,
    body: RequestSubmit | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[RequestStatusData]:
    request = await load_request(db, request_id)
    ensure_draft_owner(request, current_user)
    flag = False if body is None else body.auto_complete_previous
    submitted = await submit_draft(
        db, request, current_user, auto_complete_previous=flag
    )
    return SuccessResponse(
        data=RequestStatusData(
            id=submitted.id,
            status=submitted.status,
            updated_at=submitted.updated_at,
        )
    )
