"""Lead time of movements that are not produced yet."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from io import BytesIO
from typing import Literal

from openpyxl import Workbook
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.movement_line import MovementLine
from app.models.object import Object
from app.models.params import Params
from app.models.product import Product
from app.schemas.dashboard import DashboardNorthStar
from app.schemas.logistics import DashboardResponse, DeficitItem, MovementHint
from app.schemas.production_aging import (
    ProductionAgingData,
    ProductionAgingItem,
    ProductionAgingSummary,
)

AgingLevel = Literal["ok", "warning", "overdue", "unknown"]
AgingFilter = Literal["all", "overdue", "warning", "attention"]
TON = Decimal("0.001")
_LEVEL_RANK = {"overdue": 0, "warning": 1, "ok": 2, "unknown": 3}


@dataclass(frozen=True)
class ProductionDays:
    category_a: int = 10
    category_b: int = 20
    category_c: int = 60

    def for_category(self, category: str) -> int:
        key = (category or "A").strip().upper()
        if key == "B":
            return self.category_b
        if key == "C":
            return self.category_c
        return self.category_a


@dataclass(frozen=True)
class ShipmentLimits:
    ideal: int = 3
    normal: int = 7
    breach: int = 14


ShipmentBand = Literal["ideal", "normal", "minor", "critical"]


def classify_age(age_days: int | None, target_days: int) -> AgingLevel:
    if age_days is None:
        return "unknown"
    if age_days < 0:
        return "ok"
    if age_days > target_days:
        return "overdue"
    if age_days * 10 >= target_days * 8:
        return "warning"
    return "ok"


def classify_shipment(
    age_days: int | None,
    limits: ShipmentLimits,
) -> ShipmentBand | None:
    if age_days is None or age_days < 0:
        return None
    if age_days <= limits.ideal:
        return "ideal"
    if age_days <= limits.normal:
        return "normal"
    if age_days <= limits.breach:
        return "minor"
    return "critical"


def age_on(required: date | None, today: date) -> int | None:
    if required is None:
        return None
    return (today - required).days


def _tons(kg: Decimal) -> Decimal:
    return (kg / Decimal("1000")).quantize(TON, rounding=ROUND_HALF_UP)


async def load_shipment_limits(db: AsyncSession) -> ShipmentLimits:
    row = await db.get(Params, 1)
    if row is None:
        return ShipmentLimits()
    return ShipmentLimits(
        ideal=int(row.shipment_ideal_days),
        normal=int(row.shipment_normal_days),
        breach=int(row.shipment_breach_days),
    )


async def load_collection_limits(db: AsyncSession) -> ShipmentLimits:
    row = await db.get(Params, 1)
    if row is None:
        return ShipmentLimits(ideal=1, normal=3, breach=7)
    return ShipmentLimits(
        ideal=int(row.collection_ideal_days),
        normal=int(row.collection_normal_days),
        breach=int(row.collection_breach_days),
    )


async def load_production_days(db: AsyncSession) -> ProductionDays:
    row = await db.get(Params, 1)
    if row is None:
        return ProductionDays()
    return ProductionDays(
        category_a=int(row.production_days_a),
        category_b=int(row.production_days_b),
        category_c=int(row.production_days_c),
    )


async def _open_rows(
    db: AsyncSession,
    *,
    warehouse_code: int | None = None,
) -> list[tuple[MovementLine, Product, Object]]:
    stmt = (
        select(MovementLine, Product, Object)
        .join(Product, Product.code == MovementLine.product_code)
        .join(Object, Object.code == MovementLine.warehouse_code)
        .where(MovementLine.stage == "no_ready")
    )
    if warehouse_code is not None:
        stmt = stmt.where(MovementLine.warehouse_code == warehouse_code)
    result = await db.execute(stmt)
    return list(result.all())


def _item(
    line: MovementLine,
    product: Product,
    warehouse: Object,
    days: ProductionDays,
    today: date,
) -> ProductionAgingItem:
    target = days.for_category(product.category)
    age = age_on(line.required_date, today)
    return ProductionAgingItem(
        trade_document=line.trade_document,
        line_no=line.line_no,
        loading_point=line.loading_point,
        warehouse_code=warehouse.code,
        warehouse_name=warehouse.name,
        product_code=product.code,
        product_name=product.name,
        category=product.category.strip(),
        required_date=line.required_date,
        age_days=age,
        target_days=target,
        level=classify_age(age, target),
        quantity_kg=line.quantity_kg,
    )


def _summary(items: list[ProductionAgingItem]) -> ProductionAgingSummary:
    overdue_kg = Decimal("0")
    warning_kg = Decimal("0")
    overdue_lines = 0
    warning_lines = 0
    for item in items:
        if item.level == "overdue":
            overdue_lines += 1
            overdue_kg += Decimal(item.quantity_kg)
        elif item.level == "warning":
            warning_lines += 1
            warning_kg += Decimal(item.quantity_kg)
    return ProductionAgingSummary(
        overdue_lines=overdue_lines,
        overdue_tons=_tons(overdue_kg),
        warning_lines=warning_lines,
        warning_tons=_tons(warning_kg),
    )


def _sort(items: list[ProductionAgingItem]) -> list[ProductionAgingItem]:
    return sorted(
        items,
        key=lambda item: (
            _LEVEL_RANK[item.level],
            -(item.age_days if item.age_days is not None else -10**9),
            item.warehouse_name,
            item.product_code,
            item.trade_document or "",
            item.line_no or "",
        ),
    )


async def list_production_aging(
    db: AsyncSession,
    *,
    warehouse_code: int | None = None,
    category: str | None = None,
    loading_point: str | None = None,
    level: AgingFilter = "all",
    today: date | None = None,
) -> ProductionAgingData:
    current = today or date.today()
    days = await load_production_days(db)
    rows = await _open_rows(db, warehouse_code=warehouse_code)
    points = sorted(
        {line.loading_point for line, _, _ in rows if line.loading_point}
    )
    items = [
        _item(line, product, warehouse, days, current)
        for line, product, warehouse in rows
    ]
    if category:
        wanted = category.strip().upper()
        items = [item for item in items if item.category == wanted]
    if loading_point:
        items = [item for item in items if item.loading_point == loading_point]
    summary = _summary(items)
    if level == "overdue":
        items = [item for item in items if item.level == "overdue"]
    elif level == "warning":
        items = [item for item in items if item.level == "warning"]
    elif level == "attention":
        items = [item for item in items if item.level in {"overdue", "warning"}]
    return ProductionAgingData(
        summary=summary,
        loading_points=points,
        items=_sort(items),
    )


def export_production_aging(data: ProductionAgingData) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Сроки производства"
    sheet.append(
        [
            "Пункт отгрузки",
            "Склад",
            "Артикул",
            "Название",
            "Категория",
            "Разнарядка",
            "Позиция",
            "Дата выдачи",
            "Дней в работе",
            "Норма, дн",
            "Статус",
            "Количество, кг",
        ]
    )
    labels = {
        "overdue": "дольше срока",
        "warning": "скоро срок",
        "ok": "в сроке",
        "unknown": "нет даты",
    }
    for item in data.items:
        sheet.append(
            [
                item.loading_point or "",
                item.warehouse_name,
                item.product_code,
                item.product_name,
                item.category,
                item.trade_document or "",
                item.line_no or "",
                item.required_date.strftime("%d.%m.%Y") if item.required_date else "",
                item.age_days if item.age_days is not None else "",
                item.target_days,
                labels[item.level],
                float(item.quantity_kg),
            ]
        )
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _hint(
    line: MovementLine,
    *,
    category: str,
    days: ProductionDays,
    shipment: ShipmentLimits,
    collection: ShipmentLimits,
    today: date,
) -> MovementHint:
    target = None
    age = None
    level = None
    band = None
    collected = None
    if line.stage == "no_ready":
        target = days.for_category(category)
        age = age_on(line.required_date, today)
        level = classify_age(age, target)
    elif line.stage == "ready":
        age = age_on(line.production_date, today)
        band = classify_shipment(age, shipment)
    elif line.stage == "collected":
        age = age_on(line.collection_date, today)
        collected = classify_shipment(age, collection)
    return MovementHint(
        stage=line.stage,  # type: ignore[arg-type]
        trade_document=line.trade_document,
        outbound_delivery=line.outbound_delivery,
        line_no=line.line_no,
        loading_point=line.loading_point,
        required_date=line.required_date,
        quantity_kg=line.quantity_kg,
        age_days=age,
        target_days=target,
        level=level,
        shipment_band=band,
        collection_band=collected,
    )


def _production_level(
    hints: list[MovementHint],
) -> Literal["ok", "warning", "overdue"] | None:
    levels = {hint.level for hint in hints if hint.stage == "no_ready"}
    if "overdue" in levels:
        return "overdue"
    if "warning" in levels:
        return "warning"
    return None


async def attach_movements(
    db: AsyncSession,
    response: DashboardResponse,
    *,
    today: date | None = None,
) -> None:
    current = today or date.today()
    days = await load_production_days(db)
    shipment = await load_shipment_limits(db)
    collection = await load_collection_limits(db)
    result = await db.execute(select(MovementLine))
    grouped: dict[tuple[int, int], list[MovementLine]] = defaultdict(list)
    for line in result.scalars().all():
        grouped[(line.warehouse_code, line.product_code)].append(line)
    for warehouse in response.data:
        for item in warehouse.deficit_items:
            _apply_item_movements(
                item,
                grouped.get((warehouse.warehouse_code, item.product_code), []),
                days=days,
                shipment=shipment,
                collection=collection,
                today=current,
            )


def _apply_item_movements(
    item: DeficitItem,
    lines: list[MovementLine],
    *,
    days: ProductionDays,
    shipment: ShipmentLimits,
    collection: ShipmentLimits,
    today: date,
) -> None:
    ordered = sorted(
        lines,
        key=lambda line: (
            line.required_date or date.max,
            line.trade_document or "",
            line.line_no or "",
        ),
    )
    hints = [
        _hint(
            line,
            category=item.category,
            days=days,
            shipment=shipment,
            collection=collection,
            today=today,
        )
        for line in ordered
    ]
    item.movements = hints
    item.production_level = _production_level(hints)


async def apply_summary(
    db: AsyncSession,
    summary: DashboardNorthStar,
    *,
    warehouse_code: int | None = None,
    today: date | None = None,
) -> DashboardNorthStar:
    data = await list_production_aging(
        db,
        warehouse_code=warehouse_code,
        level="all",
        today=today,
    )
    summary.production_overdue_lines = data.summary.overdue_lines
    summary.production_overdue_tons = data.summary.overdue_tons
    summary.production_warning_lines = data.summary.warning_lines
    summary.production_warning_tons = data.summary.warning_tons
    return summary
