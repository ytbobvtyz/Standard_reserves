from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import DecimalNumber
from app.schemas.user import UserBrief

FilterMode = Literal["all", "with_normatives", "deficit_only"]
Unit = Literal["шт", "т"]


class GenerateOrdersRequest(BaseModel):
    product_codes: list[int] | None = None


class GenerateOrdersBulkRequest(BaseModel):
    warehouse_codes: list[int] = Field(default_factory=list)
    product_codes: list[int] | None = None


class MovementHint(BaseModel):
    stage: Literal["no_ready", "ready", "collected"]
    trade_document: str | None = None
    outbound_delivery: str | None = None
    line_no: str | None = None
    loading_point: str | None = None
    required_date: date | None = None
    quantity_kg: DecimalNumber
    age_days: int | None = None
    target_days: int | None = None
    level: Literal["ok", "warning", "overdue", "unknown"] | None = None
    shipment_band: Literal["ideal", "normal", "minor", "critical"] | None = None
    collection_band: Literal["ideal", "normal", "minor", "critical"] | None = None


class DeficitItem(BaseModel):
    product_code: int
    product_name: str
    category: str
    normative_quantity: DecimalNumber
    requirement: DecimalNumber
    available: DecimalNumber
    no_ready: DecimalNumber = Decimal("0")
    ready: DecimalNumber = Decimal("0")
    collected: DecimalNumber = Decimal("0")
    on_way: DecimalNumber = Decimal("0")
    plan: DecimalNumber
    unit: str
    deficit: DecimalNumber
    client_name: str
    expiry_date: date | None = None
    status: Literal["warning", "ok"]
    stock_unit: str = "ШТ"
    weight_kg: DecimalNumber = Decimal("0")
    is_active: bool = True
    parent_code: int | None = None
    children_code: int | None = None
    group_key: str = ""
    group_index: int = 0
    is_group_main: bool = True
    hide_group_metrics: bool = False
    default_plant_code: int | None = None
    default_plant_name: str | None = None
    movements: list[MovementHint] = Field(default_factory=list)
    production_level: Literal["ok", "warning", "overdue"] | None = None


class BalanceUploadError(BaseModel):
    row: int
    message: str
    file: Literal["available", "moving"] | None = None


class BalanceUploadResult(BaseModel):
    uploaded: int
    created: int
    updated: int
    errors: int
    warnings: int = 0
    message: str
    error_details: list[BalanceUploadError]
    warning_details: list[BalanceUploadError] = Field(default_factory=list)


class AvailablePreviewRow(BaseModel):
    row: int
    product_code: str | None = None
    plant: str | None = None
    warehouse: str | None = None
    full_stock: str | None = None
    available: str | None = None
    on_way: str | None = None


class MovingPreviewRow(BaseModel):
    row: int
    product_code: str | None = None
    warehouse: str | None = None
    status: str | None = None
    net_weight: str | None = None
    opened: str | None = None
    sales_unit: str | None = None
    transport_order: str | None = None


class BalancePreviewResult(BaseModel):
    available_preview: list[AvailablePreviewRow]
    moving_preview: list[MovingPreviewRow]
    available_rows: int
    moving_rows: int
    errors: int
    warnings: int = 0
    message: str
    can_upload: bool
    error_details: list[BalanceUploadError]
    warning_details: list[BalanceUploadError] = Field(default_factory=list)


class BalanceSyncUser(BaseModel):
    id: UUID
    username: str
    full_name: str
    role: str


class BalanceSyncInfo(BaseModel):
    last_balances_sync_at: datetime | None = None
    last_balances_sync_by: BalanceSyncUser | None = None


class WarehouseDeficit(BaseModel):
    warehouse_code: int
    warehouse_name: str
    long_distance: bool = False
    long_distance_message: str | None = None
    deficit_items: list[DeficitItem]
    total_deficit: DecimalNumber
    deficit_count: int


class DashboardSummary(BaseModel):
    total_deficit: DecimalNumber
    deficit_warehouses: int
    deficit_products: int


class DashboardResponse(BaseModel):
    status: str = Field(default="success")
    data: list[WarehouseDeficit]
    summary: DashboardSummary


class OrderItem(BaseModel):
    product_code: int
    product_name: str
    deficit: DecimalNumber
    unit: str
    weight_kg: DecimalNumber = Decimal("0")


class B2BRouteItem(BaseModel):
    product_code: int
    product_name: str = ""
    deficit: DecimalNumber
    unit: str


class B2BRoute(BaseModel):
    plant_code: int
    plant_name: str = ""
    warehouse_code: int
    warehouse_name: str = ""
    items: list[B2BRouteItem]


class B2BExportRequest(BaseModel):
    routes: list[B2BRoute]


class PlantOrder(BaseModel):
    plant_code: int
    plant_name: str
    warehouse_code: int
    warehouse_name: str
    items: list[OrderItem]
    estimated_delivery_days: int = 5


class GenerateOrdersData(BaseModel):
    orders: list[PlantOrder]
    total_orders: int
    total_products: int
    total_quantity: DecimalNumber


class ExecuteOneTimeRequest(BaseModel):
    order_number: str = Field(min_length=1, max_length=100)
    comment: str | None = None


class ExecuteOneTimeData(BaseModel):
    id: UUID
    status: str
    executed_at: datetime
    executed_by: UUID
    order_number: str
    executed_comment: str | None = None


class OneTimeItem(BaseModel):
    product_code: int
    product_name: str
    warehouse_code: int
    warehouse_name: str
    quantity: DecimalNumber
    unit: str


class OneTimeListItem(BaseModel):
    id: UUID
    client_name: str
    status: str
    initiator: UserBrief
    items: list[OneTimeItem]
    created_at: datetime
    order_number: str | None = None
    executed_at: datetime | None = None
    executed_comment: str | None = None


class OneTimeInitiator(BaseModel):
    id: UUID
    username: str
    full_name: str


class BalanceHistoryItem(BaseModel):
    id: UUID
    snapshot_date: date
    snapshot_at: datetime
    warehouse_code: int
    warehouse_name: str
    product_code: int
    product_name: str
    available: DecimalNumber
    plan: DecimalNumber
    full_stock: DecimalNumber
    unit: str
    source: str
    uploaded_by: UUID | None = None
    created_at: datetime
