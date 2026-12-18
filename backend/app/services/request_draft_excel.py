from dataclasses import dataclass
from decimal import Decimal
from io import BytesIO
from typing import Any, Literal

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import APIError
from app.models.object import Object
from app.models.product import Product
from app.models.user import User
from app.schemas.request import (
    DraftItemExportRow,
    DraftItemImportRow,
    DraftItemRowMessage,
    DraftItemsExportBody,
    DraftItemsImportResult,
)
from app.services.coefficients import (
    CoefficientSet,
    calculate_requirement,
    round_requirement,
)
from app.services.pallet import (
    QUANTITY_QUANT_PCS,
    QUANTITY_QUANT_TONS,
    ceil_to_pallet,
)
from app.services.params import is_pallet_multiple_enabled, load_coefficient_set
from app.services.requests import can_create_request

SHEET_ITEMS = "Позиции"
SHEET_WAREHOUSES = "Склады"
HEADER_PRODUCT = "Артикул"
HEADER_PRODUCT_NAME = "Название"
HEADER_WAREHOUSE = "Склад"
HEADER_QUANTITY = "Количество"
HEADER_UNIT = "Единица"
HEADER_CATEGORY = "Категория"
HEADER_DISTANCE = "Удалённость"
HEADER_REQUIREMENT = "Потребность"
EDITABLE_HEADERS = (
    HEADER_PRODUCT,
    HEADER_WAREHOUSE,
    HEADER_QUANTITY,
    HEADER_UNIT,
)
NORMATIVE_HEADERS = (HEADER_CATEGORY, HEADER_DISTANCE, HEADER_REQUIREMENT)
REQUIRED_COLUMNS_MESSAGE = (
    "В файле нет обязательных колонок: Артикул, Склад, Количество, Единица"
)
TEMPLATE_ROWS = 200
MAX_QUANTITY = Decimal("1000000")
YELLOW = "FFF2CC"
YELLOW_HEADER = "FFC000"
GREY = "F2F2F2"
GREY_HEADER = "D9D9D9"
UNITS = ("шт", "т")

RequestType = Literal["normative", "one_time"]


@dataclass
class _ParsedRow:
    row: int
    product_code: int
    warehouse_code: int
    quantity: Decimal
    unit: str


@dataclass
class _RowError:
    row: int
    message: str


def warehouse_label(warehouse: Object) -> str:
    return f"{warehouse.name} ({warehouse.city})"


def headers_for(request_type: str) -> list[str]:
    headers = [
        HEADER_PRODUCT,
        HEADER_PRODUCT_NAME,
        HEADER_WAREHOUSE,
        HEADER_QUANTITY,
        HEADER_UNIT,
    ]
    if request_type == "normative":
        headers.extend(NORMATIVE_HEADERS)
    return headers


def _ensure_can_edit(user: User, request_type: str) -> None:
    if not can_create_request(user, request_type):
        raise APIError(403, "FORBIDDEN", "Недостаточно прав")


def _is_blank(value: Any) -> bool:
    if value is None:
        return True
    return isinstance(value, str) and not value.strip()


def _format_factor(value: Decimal) -> str:
    return format(value.quantize(Decimal("0.1")), "f").replace(".", ",")


def _format_qty(value: Decimal) -> str:
    text = format(value, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text.replace(".", ",")


def _category_label(category: str, coeffs: CoefficientSet) -> str:
    key = category.strip().upper()
    return f"{key} (×{_format_factor(coeffs.category_factor(key))})"


def _distance_label(long_distance: bool, coeffs: CoefficientSet) -> str:
    prefix = "Да" if long_distance else "Нет"
    factor = coeffs.distance_factor(long_distance)
    return f"{prefix} (×{_format_factor(factor)})"


def _header_map(row: tuple[Any, ...]) -> dict[str, int]:
    found: dict[str, int] = {}
    for index, cell in enumerate(row):
        if _is_blank(cell) or not isinstance(cell, str):
            continue
        name = cell.strip()
        if name and name not in found:
            found[name] = index
    return found


def _cell(row: tuple[Any, ...], headers: dict[str, int], name: str) -> Any:
    index = headers.get(name)
    if index is None or index >= len(row):
        return None
    return row[index]


def _parse_code(value: Any, title: str) -> int:
    if _is_blank(value) or isinstance(value, bool):
        raise ValueError(f"Укажите «{title}»")
    if isinstance(value, int):
        number = value
    elif isinstance(value, float):
        if not value.is_integer():
            raise ValueError(f"«{title}» должен быть целым числом")
        number = int(value)
    elif isinstance(value, Decimal):
        if value != value.to_integral_value():
            raise ValueError(f"«{title}» должен быть целым числом")
        number = int(value)
    else:
        text = str(value).strip().replace(" ", "").replace("\u00a0", "")
        if text.endswith(".0"):
            text = text[:-2]
        if not text.isdigit():
            raise ValueError(f"«{title}» должен быть целым числом")
        number = int(text)
    if number <= 0:
        raise ValueError(f"«{title}» должен быть целым числом")
    return number


def _parse_warehouse_name(value: Any) -> str:
    if _is_blank(value) or isinstance(value, bool):
        raise ValueError("Укажите склад")
    if isinstance(value, float) and value.is_integer():
        text = str(int(value))
    elif isinstance(value, int):
        text = str(value)
    else:
        text = str(value).strip()
    if not text:
        raise ValueError("Укажите склад")
    return text


def _matching_warehouses(text: str, warehouses: list[Object]) -> list[Object]:
    folded = text.casefold()
    by_label = [
        warehouse
        for warehouse in warehouses
        if warehouse_label(warehouse).casefold() == folded
    ]
    if by_label:
        return by_label
    return [
        warehouse
        for warehouse in warehouses
        if warehouse.name.strip().casefold() == folded
    ]


def _pick_warehouse(text: str, warehouses: list[Object]) -> Object:
    matches = _matching_warehouses(text, warehouses)
    if not matches:
        raise ValueError(f"Склад «{text}» не найден")
    active = [warehouse for warehouse in matches if warehouse.is_active]
    if len(active) == 1:
        return active[0]
    if len(active) > 1:
        raise ValueError(f"Несколько складов «{text}». Выберите вариант из списка")
    raise ValueError(f"Склад «{text}» неактивен")


def _parse_quantity(value: Any) -> Decimal:
    if _is_blank(value) or isinstance(value, bool):
        raise ValueError("Укажите количество")
    try:
        if isinstance(value, str):
            text = (
                value.strip().replace(" ", "").replace("\u00a0", "").replace(",", ".")
            )
            quantity = Decimal(text)
        elif isinstance(value, Decimal):
            quantity = value
        else:
            quantity = Decimal(str(value))
    except Exception as exc:
        raise ValueError("Количество должно быть числом") from exc
    if quantity <= 0:
        raise ValueError("Количество должно быть больше 0")
    if quantity >= MAX_QUANTITY:
        raise ValueError("Количество слишком большое")
    return quantity


def _parse_unit(value: Any) -> str:
    if _is_blank(value):
        raise ValueError("Укажите единицу")
    unit = str(value).strip()
    if unit not in UNITS:
        raise ValueError("Единица должна быть «шт» или «т»")
    return unit


def _quantize_quantity(value: Decimal, unit: str) -> Decimal:
    quant = QUANTITY_QUANT_PCS if unit == "шт" else QUANTITY_QUANT_TONS
    return value.quantize(quant)


def _load_workbook(content: bytes, filename: str):
    lowered = (filename or "").lower()
    if not lowered.endswith(".xlsx"):
        raise APIError(400, "INVALID_FILE", "Загрузите файл .xlsx")
    try:
        return load_workbook(BytesIO(content), data_only=False, read_only=True)
    except Exception as exc:
        raise APIError(
            400,
            "INVALID_FILE",
            "Не удалось прочитать Excel. Используйте формат .xlsx",
        ) from exc


def _raise_row_errors(errors: list[_RowError]) -> None:
    ordered = sorted(errors, key=lambda item: (item.row, item.message))
    raise APIError(
        400,
        "VALIDATION_ERROR",
        "Файл не загружен. Исправьте строки и загрузите снова.",
        details=[{"row": item.row, "message": item.message} for item in ordered],
    )


async def _products_by_code(db: AsyncSession, codes: set[int]) -> dict[int, Product]:
    if not codes:
        return {}
    rows = await db.scalars(
        select(Product).where(
            Product.code.in_(codes),
            Product.deleted_at.is_(None),
        )
    )
    return {row.code: row for row in rows.all()}


async def _objects_by_code(db: AsyncSession, codes: set[int]) -> dict[int, Object]:
    if not codes:
        return {}
    rows = await db.scalars(
        select(Object).where(
            Object.code.in_(codes),
            Object.deleted_at.is_(None),
        )
    )
    return {row.code: row for row in rows.all()}


async def _active_warehouses(db: AsyncSession) -> list[Object]:
    rows = await db.scalars(
        select(Object)
        .where(
            Object.deleted_at.is_(None),
            Object.type == "warehouse",
            Object.is_active.is_(True),
        )
        .order_by(Object.name, Object.city, Object.code)
    )
    return list(rows.all())


def _style_sheet(sheet, headers: list[str], filled_rows: int) -> None:
    header_font = Font(bold=True, color="000000")
    header_alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    thin = Border(
        left=Side(style="thin", color="D9D9D9"),
        right=Side(style="thin", color="D9D9D9"),
        top=Side(style="thin", color="D9D9D9"),
        bottom=Side(style="thin", color="D9D9D9"),
    )
    yellow_header = PatternFill("solid", fgColor=YELLOW_HEADER)
    grey_header = PatternFill("solid", fgColor=GREY_HEADER)
    yellow = PatternFill("solid", fgColor=YELLOW)
    grey = PatternFill("solid", fgColor=GREY)
    editable = set(EDITABLE_HEADERS)
    widths = {
        HEADER_PRODUCT: 14,
        HEADER_PRODUCT_NAME: 36,
        HEADER_WAREHOUSE: 36,
        HEADER_QUANTITY: 16,
        HEADER_UNIT: 12,
        HEADER_CATEGORY: 16,
        HEADER_DISTANCE: 16,
        HEADER_REQUIREMENT: 16,
    }
    for index, name in enumerate(headers, start=1):
        cell = sheet.cell(row=1, column=index)
        cell.font = header_font
        cell.fill = yellow_header if name in editable else grey_header
        cell.alignment = header_alignment
        cell.border = thin
        sheet.column_dimensions[get_column_letter(index)].width = widths.get(name, 16)
    sheet.row_dimensions[1].height = 22
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(headers))}1"
    last_row = max(TEMPLATE_ROWS + 1, filled_rows)
    for row_index in range(2, last_row + 1):
        for column, name in enumerate(headers, start=1):
            cell = sheet.cell(row=row_index, column=column)
            cell.fill = yellow if name in editable else grey
            cell.border = thin
            cell.alignment = Alignment(vertical="center")
            if name == HEADER_PRODUCT:
                cell.number_format = "0"
            elif name in {HEADER_QUANTITY, HEADER_REQUIREMENT}:
                cell.number_format = "#,##0.######"


def _add_validations(sheet, headers: list[str], warehouse_count: int) -> None:
    if warehouse_count > 0:
        warehouse_column = headers.index(HEADER_WAREHOUSE) + 1
        formula = f"'{SHEET_WAREHOUSES}'!$A$2:$A${warehouse_count + 1}"
        warehouse_validation = DataValidation(
            type="list",
            formula1=formula,
            allow_blank=True,
        )
        warehouse_letter = get_column_letter(warehouse_column)
        warehouse_validation.add(
            f"{warehouse_letter}2:{warehouse_letter}{TEMPLATE_ROWS + 1}"
        )
        sheet.add_data_validation(warehouse_validation)
    unit_column = headers.index(HEADER_UNIT) + 1
    unit_validation = DataValidation(type="list", formula1='"шт,т"', allow_blank=True)
    unit_letter = get_column_letter(unit_column)
    unit_validation.add(f"{unit_letter}2:{unit_letter}{TEMPLATE_ROWS + 1}")
    sheet.add_data_validation(unit_validation)


def build_draft_items_xlsx(
    request_type: str,
    items: list[DraftItemExportRow],
    products: dict[int, Product],
    warehouses: dict[int, Object],
    active_warehouses: list[Object],
    coeffs: CoefficientSet,
) -> bytes:
    headers = headers_for(request_type)
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = SHEET_ITEMS
    sheet.append(headers)
    for item in items:
        product = products.get(item.product_code)
        warehouse = (
            None if item.warehouse_code is None else warehouses.get(item.warehouse_code)
        )
        row: list[Any] = [
            item.product_code,
            product.name if product is not None else "",
            warehouse_label(warehouse) if warehouse is not None else None,
            None if item.quantity_requested is None else float(item.quantity_requested),
            item.unit or None,
        ]
        if request_type == "normative":
            category = ""
            distance = ""
            requirement = None
            if product is not None:
                category = _category_label(product.category, coeffs)
            if warehouse is not None:
                distance = _distance_label(bool(warehouse.long_distance), coeffs)
            if (
                product is not None
                and warehouse is not None
                and item.quantity_requested is not None
            ):
                requirement = float(
                    round_requirement(
                        calculate_requirement(
                            Decimal(item.quantity_requested),
                            product.category,
                            bool(warehouse.long_distance),
                            coeffs,
                        )
                    )
                )
            row.extend([category, distance, requirement])
        sheet.append(row)
    _style_sheet(sheet, headers, sheet.max_row)
    warehouses_sheet = workbook.create_sheet(SHEET_WAREHOUSES)
    warehouses_sheet.append(["Склад"])
    for warehouse in active_warehouses:
        warehouses_sheet.append([warehouse_label(warehouse)])
    for cell in warehouses_sheet[1]:
        cell.font = Font(bold=True)
    warehouses_sheet.column_dimensions["A"].width = 42
    warehouses_sheet.freeze_panes = "A2"
    _add_validations(sheet, headers, len(active_warehouses))
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


async def export_draft_items_xlsx(
    db: AsyncSession,
    user: User,
    body: DraftItemsExportBody,
) -> bytes:
    _ensure_can_edit(user, body.request_type)
    product_codes = {item.product_code for item in body.items}
    warehouse_codes = {
        item.warehouse_code for item in body.items if item.warehouse_code is not None
    }
    products = await _products_by_code(db, product_codes)
    warehouses = await _objects_by_code(db, warehouse_codes)
    warehouses = {
        code: warehouse
        for code, warehouse in warehouses.items()
        if warehouse.type == "warehouse"
    }
    active_warehouses = await _active_warehouses(db)
    coeffs = await load_coefficient_set(db)
    return build_draft_items_xlsx(
        body.request_type,
        body.items,
        products,
        warehouses,
        active_warehouses,
        coeffs,
    )


def _read_item_rows(
    content: bytes, filename: str
) -> tuple[dict[str, int], list[tuple[int, tuple[Any, ...]]]]:
    workbook = _load_workbook(content, filename)
    try:
        if SHEET_ITEMS not in workbook.sheetnames:
            raise APIError(400, "INVALID_FILE", "В файле нет листа «Позиции»")
        sheet = workbook[SHEET_ITEMS]
        rows = [tuple(row) for row in sheet.iter_rows(values_only=True)]
    finally:
        workbook.close()
    header_map: dict[str, int] | None = None
    header_index = -1
    for index, row in enumerate(rows[:30]):
        mapping = _header_map(row)
        if all(name in mapping for name in EDITABLE_HEADERS):
            header_map = mapping
            header_index = index
            break
    if header_map is None:
        raise APIError(400, "INVALID_FILE", REQUIRED_COLUMNS_MESSAGE)
    data = [
        (index + 1, row)
        for index, row in enumerate(rows[header_index + 1 :], start=header_index + 1)
    ]
    return header_map, data


async def import_draft_items_xlsx(
    db: AsyncSession,
    user: User,
    content: bytes,
    filename: str,
    request_type: RequestType,
) -> DraftItemsImportResult:
    _ensure_can_edit(user, request_type)
    headers, data_rows = _read_item_rows(content, filename)
    catalog = await _active_warehouses(db)
    inactive = await db.scalars(
        select(Object).where(
            Object.deleted_at.is_(None),
            Object.type == "warehouse",
            Object.is_active.is_(False),
        )
    )
    known_warehouses = [*catalog, *inactive.all()]
    errors: list[_RowError] = []
    parsed: list[_ParsedRow] = []
    resolved: dict[int, Object] = {}
    seen: dict[tuple[int, int], int] = {}
    for row_number, row in data_rows:
        values = [_cell(row, headers, name) for name in EDITABLE_HEADERS]
        if all(_is_blank(value) for value in values):
            continue
        row_errors: list[_RowError] = []
        product_code: int | None = None
        warehouse_code: int | None = None
        quantity: Decimal | None = None
        unit: str | None = None
        try:
            product_code = _parse_code(_cell(row, headers, HEADER_PRODUCT), "Артикул")
        except ValueError as exc:
            row_errors.append(_RowError(row_number, str(exc)))
        try:
            warehouse_name = _parse_warehouse_name(
                _cell(row, headers, HEADER_WAREHOUSE)
            )
            warehouse = _pick_warehouse(warehouse_name, known_warehouses)
            warehouse_code = warehouse.code
            resolved[warehouse.code] = warehouse
        except ValueError as exc:
            row_errors.append(_RowError(row_number, str(exc)))
        try:
            quantity = _parse_quantity(_cell(row, headers, HEADER_QUANTITY))
        except ValueError as exc:
            row_errors.append(_RowError(row_number, str(exc)))
        try:
            unit = _parse_unit(_cell(row, headers, HEADER_UNIT))
        except ValueError as exc:
            row_errors.append(_RowError(row_number, str(exc)))
        if (
            product_code is None
            or warehouse_code is None
            or quantity is None
            or unit is None
        ):
            errors.extend(row_errors)
            continue
        key = (product_code, warehouse_code)
        if key in seen:
            errors.append(
                _RowError(
                    row_number,
                    "Позиция с этим артикулом и складом уже есть в файле",
                )
            )
            continue
        quantity = _quantize_quantity(quantity, unit)
        if quantity <= 0:
            errors.append(_RowError(row_number, "Количество должно быть больше 0"))
            continue
        seen[key] = row_number
        parsed.append(
            _ParsedRow(
                row=row_number,
                product_code=product_code,
                warehouse_code=warehouse_code,
                quantity=quantity,
                unit=unit,
            )
        )
    if not parsed and not errors:
        raise APIError(400, "VALIDATION_ERROR", "В файле нет позиций")

    products = await _products_by_code(db, {item.product_code for item in parsed})
    for item in parsed:
        product = products.get(item.product_code)
        if product is None:
            errors.append(_RowError(item.row, f"Продукт {item.product_code} не найден"))
        elif not product.is_active:
            errors.append(_RowError(item.row, f"Продукт {item.product_code} неактивен"))
    if errors:
        _raise_row_errors(errors)

    pallet_multiple = await is_pallet_multiple_enabled(db)
    warnings: list[DraftItemRowMessage] = []
    items: list[DraftItemImportRow] = []
    for item in parsed:
        product = products[item.product_code]
        warehouse = resolved[item.warehouse_code]
        quantity = item.quantity
        if pallet_multiple:
            rounded = ceil_to_pallet(
                quantity,
                product.pallet_qty,
                unit=item.unit,
                weight_kg=product.weight_kg,
            )
            if rounded != quantity:
                warnings.append(
                    DraftItemRowMessage(
                        row=item.row,
                        message=(
                            "Количество округлено до поддона: "
                            f"было {_format_qty(quantity)}, "
                            f"стало {_format_qty(rounded)}"
                        ),
                    )
                )
                quantity = rounded
        items.append(
            DraftItemImportRow(
                product_code=product.code,
                product_name=product.name,
                category=product.category,
                weight_kg=product.weight_kg,
                pallet_qty=product.pallet_qty,
                warehouse_code=warehouse.code,
                warehouse_name=warehouse.name,
                long_distance=bool(warehouse.long_distance),
                quantity_requested=quantity,
                unit="т" if item.unit == "т" else "шт",
            )
        )
    return DraftItemsImportResult(items=items, warnings=warnings)
