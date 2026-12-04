from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import DecimalNumber

AgingLevel = Literal["ok", "warning", "overdue", "unknown"]


class ProductionAgingItem(BaseModel):
    trade_document: str | None = None
    line_no: str | None = None
    loading_point: str | None = None
    warehouse_code: int
    warehouse_name: str
    product_code: int
    product_name: str
    category: str
    required_date: date | None = None
    age_days: int | None = None
    target_days: int
    level: AgingLevel
    quantity_kg: DecimalNumber


class ProductionAgingSummary(BaseModel):
    overdue_lines: int = 0
    overdue_tons: DecimalNumber = Decimal("0")
    warning_lines: int = 0
    warning_tons: DecimalNumber = Decimal("0")


class ProductionAgingData(BaseModel):
    summary: ProductionAgingSummary
    loading_points: list[str] = Field(default_factory=list)
    items: list[ProductionAgingItem] = Field(default_factory=list)
