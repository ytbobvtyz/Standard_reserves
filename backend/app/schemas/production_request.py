from datetime import date, datetime
from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, model_validator

from app.schemas.common import DecimalNumber
from app.schemas.user import UserBrief


class ProductionRequestItemData(BaseModel):
    id: UUID
    product_code: int
    warehouse_code: int
    quantity: DecimalNumber
    unit: str
    client_id: UUID
    client_name: str
    category: str


class ProductionRequestListItem(BaseModel):
    id: UUID
    batch_id: UUID
    source: str
    uploaded_by: UserBrief
    client_id: UUID
    client_code: int | None = None
    client_is_group: bool = False
    client_name: str | None = None
    client_directory_name: str | None = None
    valid_from: date
    valid_to: date
    status: str
    items_count: int
    created_at: datetime


class ProductionRequestDetail(ProductionRequestListItem):
    items: list[ProductionRequestItemData]


class ProductionRequestUploadError(BaseModel):
    row: int
    message: str


class ProductionRequestUploadResult(BaseModel):
    production_request: ProductionRequestDetail | None = None
    total_rows: int
    imported_count: int
    error_count: int
    message: str
    error_details: list[ProductionRequestUploadError]


class ProductionRequestDateRange(BaseModel):
    valid_from: date
    valid_to: date

    @model_validator(mode="after")
    def validate_range(self) -> Self:
        if self.valid_to < self.valid_from:
            raise ValueError("Дата окончания не может быть раньше даты начала")
        return self


class ProductionRequestDatesUpdate(ProductionRequestDateRange):
    pass


InactivePolicy = Literal["active_only", "include_inactive"]


class InactiveProductInfo(BaseModel):
    code: int
    name: str


class ProductionRequestPreview(BaseModel):
    total_rows: int
    parse_error_count: int
    inactive_products: list[InactiveProductInfo]
    message: str


class ProductionRequestUploadOptions(ProductionRequestDateRange):
    inactive_policy: InactivePolicy = "active_only"
