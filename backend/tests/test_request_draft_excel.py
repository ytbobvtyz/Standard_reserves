from decimal import Decimal
from io import BytesIO

from httpx import AsyncClient
from openpyxl import Workbook, load_workbook

from app.core.database import AsyncSessionLocal
from app.models.params import Params
from app.models.product import Product
from tests.conftest import AuthUser, auth_header, delete_request, login_token
from tests.test_requests import _create

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _sheet_headers(sheet) -> list[str]:
    return [cell.value for cell in next(sheet.iter_rows(min_row=1, max_row=1))]


async def _export(
    client: AsyncClient,
    token: str,
    *,
    request_type: str = "normative",
    items: list[dict] | None = None,
):
    return await client.post(
        "/api/v1/requests/draft-items/export",
        headers=auth_header(token),
        json={"request_type": request_type, "items": items or []},
    )


async def _import(
    client: AsyncClient,
    token: str,
    content: bytes,
    *,
    request_type: str = "normative",
    filename: str = "items.xlsx",
):
    return await client.post(
        "/api/v1/requests/draft-items/import",
        headers=auth_header(token),
        data={"request_type": request_type},
        files={"file": (filename, content, XLSX)},
    )


def _workbook(content: bytes):
    return load_workbook(BytesIO(content))


async def test_export_template_columns_and_empty_file(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    normative = await _export(client, token)
    assert normative.status_code == 200, normative.text
    assert normative.headers["content-type"].startswith(XLSX)
    book = _workbook(normative.content)
    assert book.sheetnames[:2] == ["Позиции", "Склады"]
    headers = _sheet_headers(book["Позиции"])
    assert headers[:5] == [
        "Артикул",
        "Название",
        "Склад",
        "Количество",
        "Единица",
    ]
    assert "Код склада" not in headers
    assert "Категория" in headers
    assert "Удалённость" in headers
    assert "Потребность" in headers
    warehouse_names = [
        row[0] for row in book["Склады"].iter_rows(min_row=2, values_only=True)
    ]
    assert "Склад Ростов (Ростов-на-Дону)" in warehouse_names
    assert "Склад Владивосток (Владивосток)" in warehouse_names

    one_time = await _export(client, token, request_type="one_time")
    assert one_time.status_code == 200, one_time.text
    one_time_headers = _sheet_headers(_workbook(one_time.content)["Позиции"])
    assert "Категория" not in one_time_headers
    assert "Потребность" not in one_time_headers


async def test_export_fills_reference_columns_and_roundtrip(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    exported = await _export(
        client,
        token,
        items=[
            {
                "product_code": catalog["product_code"],
                "warehouse_code": catalog["warehouse_code"],
                "quantity_requested": 12.5,
                "unit": "шт",
            },
            {
                "product_code": catalog["product_code_2"],
                "warehouse_code": None,
                "quantity_requested": None,
                "unit": None,
            },
        ],
    )
    assert exported.status_code == 200, exported.text
    book = _workbook(exported.content)
    sheet = book["Позиции"]
    first = [cell.value for cell in next(sheet.iter_rows(min_row=2, max_row=2))]
    assert first[0] == catalog["product_code"]
    assert first[1] == "Подшипник 6204ZZ"
    assert first[2] == "Склад Ростов (Ростов-на-Дону)"
    assert first[3] == 12.5
    assert first[4] == "шт"
    assert str(first[5]).startswith("A (")
    assert str(first[6]).startswith("Нет (") or str(first[6]).startswith("Да (")
    assert first[7] is not None
    second = [cell.value for cell in next(sheet.iter_rows(min_row=3, max_row=3))]
    assert second[0] == catalog["product_code_2"]
    assert second[2] is None
    assert second[3] is None
    assert second[7] is None

    sheet.delete_rows(3)
    complete = BytesIO()
    book.save(complete)
    imported = await _import(client, token, complete.getvalue())
    assert imported.status_code == 200, imported.text
    items = imported.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["product_code"] == catalog["product_code"]
    assert items[0]["product_name"] == "Подшипник 6204ZZ"
    assert items[0]["warehouse_code"] == catalog["warehouse_code"]
    assert items[0]["unit"] == "шт"
    assert Decimal(str(items[0]["quantity_requested"])) == Decimal("12.5")
    assert imported.json()["data"]["warnings"] == []


async def test_import_ignores_extra_columns_and_reference_edits(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    exported = await _export(
        client,
        token,
        items=[
            {
                "product_code": catalog["product_code"],
                "warehouse_code": catalog["warehouse_code"],
                "quantity_requested": 4,
                "unit": "т",
            }
        ],
    )
    book = _workbook(exported.content)
    sheet = book["Позиции"]
    note_column = sheet.max_column + 1
    sheet.cell(row=1, column=note_column, value="Заметка")
    sheet.cell(row=2, column=note_column, value="только для себя")
    sheet.cell(row=2, column=3, value="Склад Ростов")
    sheet.cell(row=2, column=6, value="C (×9,9)")
    buffer = BytesIO()
    book.save(buffer)

    imported = await _import(client, token, buffer.getvalue())
    assert imported.status_code == 200, imported.text
    item = imported.json()["data"]["items"][0]
    assert item["category"] == "A"
    assert item["warehouse_name"] == "Склад Ростов"
    assert item["unit"] == "т"
    assert Decimal(str(item["quantity_requested"])) == Decimal("4")


async def test_import_rejects_the_whole_file(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    book = Workbook()
    sheet = book.active
    sheet.title = "Позиции"
    sheet.append(["Артикул", "Название", "Склад", "Количество", "Единица"])
    sheet.append([catalog["product_code"], "", "Склад Ростов", 5, "шт"])
    sheet.append([99999, "", "Склад Ростов (Ростов-на-Дону)", 5, "шт"])
    sheet.append([catalog["product_code"], "", "Склад Ростов", 8, "шт"])
    sheet.append([catalog["product_code"], "", "Нет такого склада", 3, "шт"])
    buffer = BytesIO()
    book.save(buffer)

    imported = await _import(client, token, buffer.getvalue())
    assert imported.status_code == 400
    body = imported.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    messages = {item["message"] for item in body["error"]["details"]}
    assert "Продукт 99999 не найден" in messages
    assert "Позиция с этим артикулом и складом уже есть в файле" in messages
    assert "Склад «Нет такого склада» не найден" in messages
    assert "data" not in body


async def test_import_rejects_inactive_product(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    async with AsyncSessionLocal() as session:
        product = await session.get(Product, catalog["product_code"])
        assert product is not None
        product.is_active = False
        await session.commit()
    try:
        book = Workbook()
        sheet = book.active
        sheet.title = "Позиции"
        sheet.append(["Артикул", "Склад", "Количество", "Единица"])
        sheet.append([catalog["product_code"], "Склад Ростов", 1, "шт"])
        buffer = BytesIO()
        book.save(buffer)
        imported = await _import(client, token, buffer.getvalue())
    finally:
        async with AsyncSessionLocal() as session:
            product = await session.get(Product, catalog["product_code"])
            assert product is not None
            product.is_active = True
            await session.commit()
    assert imported.status_code == 400
    details = imported.json()["error"]["details"]
    assert details == [
        {"row": 2, "message": f"Продукт {catalog['product_code']} неактивен"}
    ]


async def test_import_rounds_to_pallet(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    async with AsyncSessionLocal() as session:
        params = await session.get(Params, 1)
        assert params is not None
        params.pallet_multiple = True
        product = await session.get(Product, catalog["product_code"])
        assert product is not None
        product.pallet_qty = 48
        await session.commit()
    try:
        token = await login_token(client, test_user)
        book = Workbook()
        sheet = book.active
        sheet.title = "Позиции"
        sheet.append(["Единица", "Количество", "Склад", "Артикул", "Заметка"])
        sheet.append(
            ["шт", 10, "Склад Ростов (Ростов-на-Дону)", catalog["product_code"], "x"]
        )
        buffer = BytesIO()
        book.save(buffer)
        imported = await _import(client, token, buffer.getvalue())
    finally:
        async with AsyncSessionLocal() as session:
            params = await session.get(Params, 1)
            assert params is not None
            params.pallet_multiple = False
            product = await session.get(Product, catalog["product_code"])
            assert product is not None
            product.pallet_qty = None
            await session.commit()
    assert imported.status_code == 200, imported.text
    data = imported.json()["data"]
    assert Decimal(str(data["items"][0]["quantity_requested"])) == Decimal("48")
    assert "было 10, стало 48" in data["warnings"][0]["message"]


async def test_import_rejects_empty_and_foreign_sheet(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    empty = Workbook()
    empty.active.title = "Позиции"
    empty.active.append(["Артикул", "Склад", "Количество", "Единица"])
    buffer = BytesIO()
    empty.save(buffer)
    response = await _import(client, token, buffer.getvalue())
    assert response.status_code == 400
    assert response.json()["error"]["message"] == "В файле нет позиций"

    other = Workbook()
    other.active.title = "Склады"
    buffer = BytesIO()
    other.save(buffer)
    response = await _import(client, token, buffer.getvalue())
    assert response.status_code == 400
    assert response.json()["error"]["message"] == "В файле нет листа «Позиции»"


async def test_logistics_cannot_export_normative_template(
    client: AsyncClient, logistics_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, logistics_user)
    response = await _export(client, token, request_type="normative")
    assert response.status_code == 403
    one_time = await _export(client, token, request_type="one_time")
    assert one_time.status_code == 200, one_time.text


async def test_imported_items_replace_draft_and_keep_header(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    token = await login_token(client, test_user)
    _, created = await _create(client, token, comment="Комментарий коммерсанта")
    request_id = created["data"]["id"]
    book = Workbook()
    sheet = book.active
    sheet.title = "Позиции"
    sheet.append(["Артикул", "Склад", "Количество", "Единица"])
    sheet.append([catalog["product_code_2"], "Склад Владивосток", 7, "шт"])
    buffer = BytesIO()
    book.save(buffer)
    imported = await _import(client, token, buffer.getvalue())
    assert imported.status_code == 200, imported.text
    item = imported.json()["data"]["items"][0]
    updated = await client.put(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(token),
        json={
            "items": [
                {
                    "product_code": item["product_code"],
                    "warehouse_code": item["warehouse_code"],
                    "quantity_requested": item["quantity_requested"],
                    "unit": item["unit"],
                }
            ]
        },
    )
    assert updated.status_code == 200, updated.text
    detail = await client.get(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(token),
    )
    data = detail.json()["data"]
    assert data["client_name"] == "ООО Ромашка"
    assert data["initiator_comment"] == "Комментарий коммерсанта"
    assert data["expiry_date"] == created["data"]["expiry_date"]
    assert len(data["items"]) == 1
    assert data["items"][0]["product"]["code"] == catalog["product_code_2"]
    assert data["items"][0]["warehouse"]["code"] == catalog["warehouse_code_2"]
    await delete_request(request_id)
