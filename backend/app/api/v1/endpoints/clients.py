from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, require_roles
from app.core.exceptions import APIError
from app.models.user import User
from app.schemas.client import (
    ClientCreate,
    ClientListItem,
    ClientMembersUpdate,
    ClientUpdate,
    ClientUploadPreview,
    ClientUploadResult,
)
from app.schemas.common import MessageResponse, PaginatedResponse, SuccessResponse
from app.services import clients as service
from app.services.activity import commit_activity

router = APIRouter(prefix="/references/clients", tags=["Справочники"])
CLIENT_EDITORS = require_roles("commercial", "logistics", "pp", "economist", "admin")
LOGISTICS = require_roles("logistics", "admin")
CLIENT_EXCEL = require_roles("logistics", "economist")
CLIENT_EXPORT = require_roles("logistics", "economist", "admin")
MAX_UPLOAD_SIZE = 10 * 1024 * 1024


@router.get("", response_model=PaginatedResponse[list[ClientListItem]])
async def list_clients(
    q: str | None = Query(default=None),
    department_id: list[UUID] | None = Query(default=None),
    no_department: bool = Query(default=False),
    is_active: bool | None = Query(default=True),
    include_inactive: bool = Query(default=False),
    include_deleted: bool = Query(default=False),
    is_group: bool | None = Query(default=None),
    group_id: list[UUID] | None = Query(default=None),
    sort: Literal["group", "-group", "department", "-department"] | None = Query(
        default=None
    ),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    _user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[list[ClientListItem]]:
    items, meta = await service.list_clients(
        db,
        q=q,
        department_ids=department_id,
        no_department=no_department,
        is_active=is_active,
        include_inactive=include_inactive,
        include_deleted=include_deleted,
        is_group=is_group,
        group_ids=group_id,
        sort=sort,
        page=page,
        limit=limit,
    )
    return PaginatedResponse(data=items, meta=meta)


@router.get("/template")
async def download_template(
    _user: User = Depends(CLIENT_EXCEL),
) -> Response:
    content = service.build_template_xlsx()
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="clients-template.xlsx"'},
    )


@router.get("/export")
async def export_clients(
    user: User = Depends(CLIENT_EXPORT),
    db: AsyncSession = Depends(get_db),
) -> Response:
    content = await service.export_clients_xlsx(db)
    await commit_activity(
        db,
        event_type="export_generated",
        user=user,
        entity_type="client",
        label="Экспорт клиентов",
        details={"kind": "clients"},
    )
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="clients.xlsx"'},
    )


@router.post(
    "/preview",
    response_model=SuccessResponse[ClientUploadPreview],
)
async def preview_clients(
    file: UploadFile = File(...),
    _user: User = Depends(CLIENT_EXCEL),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[ClientUploadPreview]:
    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE:
        raise APIError(400, "INVALID_FILE", "Размер файла не должен превышать 10 МБ")
    data = await service.preview_clients_xlsx(
        db, content, file.filename or "clients.xlsx"
    )
    return SuccessResponse(data=data)


@router.post(
    "/upload",
    response_model=SuccessResponse[ClientUploadResult],
)
async def upload_clients(
    file: UploadFile = File(...),
    user: User = Depends(CLIENT_EXCEL),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[ClientUploadResult]:
    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE:
        raise APIError(400, "INVALID_FILE", "Размер файла не должен превышать 10 МБ")
    data = await service.upload_clients_xlsx(
        db, content, file.filename or "clients.xlsx", user
    )
    return SuccessResponse(data=data)


@router.get("/{client_id}", response_model=SuccessResponse[ClientListItem])
async def get_client(
    client_id: UUID,
    _user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[ClientListItem]:
    client = await service.get_client(db, client_id)
    return SuccessResponse(data=service.to_list_item(client, with_members=True))


@router.post(
    "",
    status_code=201,
    response_model=SuccessResponse[ClientListItem],
)
async def create_client(
    body: ClientCreate,
    user: User = Depends(CLIENT_EDITORS),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[ClientListItem]:
    return SuccessResponse(data=await service.create_client(db, user, body))


@router.put(
    "/{client_id}/members",
    response_model=SuccessResponse[ClientListItem],
)
async def set_client_members(
    client_id: UUID,
    body: ClientMembersUpdate,
    user: User = Depends(CLIENT_EDITORS),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[ClientListItem]:
    return SuccessResponse(data=await service.set_members(db, client_id, body, user))


@router.put("/{client_id}", response_model=SuccessResponse[ClientListItem])
async def update_client(
    client_id: UUID,
    body: ClientUpdate,
    user: User = Depends(CLIENT_EDITORS),
    db: AsyncSession = Depends(get_db),
) -> SuccessResponse[ClientListItem]:
    return SuccessResponse(data=await service.update_client(db, client_id, body, user))


@router.delete("/{client_id}", response_model=MessageResponse)
async def delete_client(
    client_id: UUID,
    user: User = Depends(LOGISTICS),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    await service.delete_client(db, client_id, user)
    return MessageResponse(message="Клиент удалён")
