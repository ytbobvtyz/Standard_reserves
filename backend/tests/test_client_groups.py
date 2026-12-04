"""LOG-059: групповой клиент — ИНН равен КССС, новый НЗ пишется на группу."""

from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.actual_shipment import ActualShipment
from app.models.client import Client
from app.models.normative import Normative
from app.models.object import Object
from app.models.product import Product
from app.services.approval_reference import ReferenceKey, load_item_references
from app.services.client_analytics import get_client_analytics
from app.services.client_groups import is_group_client
from tests.conftest import AuthUser, auth_header, delete_request, login_token
from tests.test_requests import request_payload


def test_group_rule_compares_inn_with_decimal_code() -> None:
    assert is_group_client("7703000003", 7703000003) is True
    assert is_group_client("0000000001", 1) is False
    assert is_group_client("9999999999", 9999999999, is_system=True) is False


def _fresh_code() -> int:
    return 1_000_000_000 + (uuid4().int % 8_000_000_000)


async def _create_client(
    client: AsyncClient, token: str, *, code: int, inn: str, name: str
) -> dict:
    response = await client.post(
        "/api/v1/references/clients",
        headers=auth_header(token),
        json={"client_code": code, "inn": inn, "name": name},
    )
    assert response.status_code == 201, response.text
    return response.json()["data"]


@pytest.mark.asyncio
async def test_matching_inn_creates_group_and_members_are_manual(
    client: AsyncClient, test_user: AuthUser, logistics_user: AuthUser
) -> None:
    token = await login_token(client, test_user)
    logistics = await login_token(client, logistics_user)
    group_code = _fresh_code()
    member_code = _fresh_code()
    other_code = _fresh_code()
    group = await _create_client(
        client,
        token,
        code=group_code,
        inn=str(group_code),
        name=f"Копытные {group_code}",
    )
    member = await _create_client(
        client,
        token,
        code=member_code,
        inn=f"{member_code:012d}",
        name=f"Рога и копыта {member_code}",
    )
    other = await _create_client(
        client,
        token,
        code=other_code,
        inn=str(other_code),
        name=f"Другая группа {other_code}",
    )
    assert group["is_group"] is True
    assert group["client_code"] == group_code
    assert member["is_group"] is False
    assert other["is_group"] is True

    attached = await client.put(
        f"/api/v1/references/clients/{group['id']}/members",
        headers=auth_header(token),
        json={"member_ids": [member["id"]]},
    )
    assert attached.status_code == 200, attached.text
    body = attached.json()["data"]
    assert [item["name"] for item in body["members"]] == [
        f"Рога и копыта {member_code}"
    ]

    listed = await client.get(
        "/api/v1/references/clients",
        headers=auth_header(token),
        params={"q": f"Рога и копыта {member_code}"},
    )
    row = next(item for item in listed.json()["data"] if item["id"] == member["id"])
    assert row["group_id"] == group["id"]
    assert row["group_name"] == f"Копытные {group_code}"

    rejected = await client.put(
        f"/api/v1/references/clients/{other['id']}/members",
        headers=auth_header(token),
        json={"member_ids": [member["id"]]},
    )
    assert rejected.status_code == 409

    not_a_group = await client.put(
        f"/api/v1/references/clients/{member['id']}/members",
        headers=auth_header(token),
        json={"member_ids": []},
    )
    assert not_a_group.status_code == 400

    blocked = await client.delete(
        f"/api/v1/references/clients/{group['id']}",
        headers=auth_header(logistics),
    )
    assert blocked.status_code == 409

    moved = await client.put(
        f"/api/v1/references/clients/{member['id']}",
        headers=auth_header(token),
        json={
            "name": member["name"],
            "is_active": True,
            "department_id": None,
            "group_id": other["id"],
        },
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["data"]["group_id"] == other["id"]
    assert moved.json()["data"]["group_name"] == other["name"]

    cleared = await client.put(
        f"/api/v1/references/clients/{member['id']}",
        headers=auth_header(token),
        json={
            "name": member["name"],
            "is_active": True,
            "department_id": None,
            "group_id": None,
        },
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["data"]["group_id"] is None

    nested = await client.put(
        f"/api/v1/references/clients/{group['id']}",
        headers=auth_header(token),
        json={
            "name": group["name"],
            "is_active": True,
            "department_id": None,
            "group_id": other["id"],
        },
    )
    assert nested.status_code == 400


@pytest.mark.asyncio
async def test_normative_request_is_saved_on_the_group(
    client: AsyncClient,
    test_user: AuthUser,
    logistics_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    token = await login_token(client, test_user)
    logistics = await login_token(client, logistics_user)
    group_code = _fresh_code()
    member_code = _fresh_code()
    group = await _create_client(
        client,
        token,
        code=group_code,
        inn=str(group_code),
        name=f"АСТО {group_code}",
    )
    member = await _create_client(
        client,
        token,
        code=member_code,
        inn=f"{member_code:012d}",
        name=f"ООО АСТО Север {member_code}",
    )
    await client.put(
        f"/api/v1/references/clients/{group['id']}/members",
        headers=auth_header(token),
        json={"member_ids": [member["id"]]},
    )
    payload = request_payload(
        client_id=member["id"],
        items=[
            {
                "product_code": catalog["product_code"],
                "warehouse_code": catalog["warehouse_code"],
                "quantity_requested": 10,
                "unit": "шт",
            }
        ],
    )
    payload.pop("client_name", None)
    created = await client.post(
        "/api/v1/requests",
        headers=auth_header(token),
        json=payload,
    )
    assert created.status_code == 201, created.text
    data = created.json()["data"]
    assert data["client_id"] == group["id"]
    assert data["client_name"] == f"АСТО {group_code}"
    await delete_request(data["id"])

    one_time = request_payload(
        request_type="one_time",
        client_id=member["id"],
        expiry_date=None,
        items=[
            {
                "product_code": catalog["product_code"],
                "warehouse_code": catalog["warehouse_code"],
                "quantity_requested": 10,
                "unit": "шт",
            }
        ],
    )
    one_time.pop("client_name", None)
    moved = await client.post(
        "/api/v1/requests",
        headers=auth_header(logistics),
        json=one_time,
    )
    assert moved.status_code == 201, moved.text
    moved_data = moved.json()["data"]
    assert moved_data["client_id"] == member["id"]
    await delete_request(moved_data["id"])


@pytest.mark.asyncio
async def test_group_slice_includes_member_shipments_and_sibling_normative(
    test_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    suffix = uuid4().hex[:6]
    group_id = uuid4()
    member_id = uuid4()
    code = 7705000000 + int(suffix[:4], 16) % 1000
    product_code = catalog["product_code"]
    previous_point: str | None = None
    occupant_id: int | None = None
    occupant_point: str | None = None
    pinned = False
    try:
        async with AsyncSessionLocal() as session:
            product = await session.get(Product, product_code)
            warehouse = await session.get(Object, catalog["warehouse_code"])
            assert product is not None
            assert warehouse is not None
            point = suffix[:4].upper()
            occupant = await session.scalar(
                select(Object).where(
                    Object.loading_point == point,
                    Object.code != warehouse.code,
                )
            )
            if occupant is not None:
                occupant_id = occupant.code
                occupant_point = occupant.loading_point
                occupant.loading_point = None
            previous_point = warehouse.loading_point
            warehouse.loading_point = point
            pinned = True
            session.add_all(
                [
                    Client(
                        id=group_id,
                        client_code=code,
                        inn=str(code),
                        name=f"Группа {suffix}",
                        is_active=True,
                        is_group=True,
                    ),
                    Client(
                        id=member_id,
                        client_code=code + 1,
                        inn=f"{code + 1:012d}",
                        name=f"Участник {suffix}",
                        is_active=True,
                        is_group=False,
                        group_id=group_id,
                    ),
                ]
            )
            await session.flush()
            session.add(
                Normative(
                    product_code=product_code,
                    warehouse_code=catalog["warehouse_code"],
                    quantity=Decimal("5"),
                    unit="т",
                    client_name=f"Участник {suffix}",
                    client_id=member_id,
                    expiry_date=date(2099, 1, 1),
                    valid_from=date(2026, 1, 1),
                    category="A",
                )
            )
            session.add(
                ActualShipment(
                    client_id=member_id,
                    product_code=product_code,
                    quantity=Decimal("1000"),
                    unit="кг",
                    shipment_date=date(2026, 8, 15),
                    loading_point=point,
                    uploaded_by=test_user.id,
                )
            )
            await session.commit()

        async with AsyncSessionLocal() as session:
            opened = await get_client_analytics(
                session,
                client_id=member_id,
                date_from=date(2026, 6, 1),
                date_to=date(2026, 11, 30),
                warehouse_codes=None,
                product_codes=None,
                include_related=False,
                granularity="month",
                today=date(2026, 11, 25),
            )
            references = await load_item_references(
                session,
                [
                    ReferenceKey(
                        client_id=group_id,
                        product_code=product_code,
                        warehouse_code=catalog["warehouse_code"],
                        unit="т",
                        weight_kg=product.weight_kg or Decimal("0"),
                    )
                ],
                today=date(2026, 11, 25),
            )
        assert opened.group_id == group_id
        assert opened.group_name == f"Группа {suffix}"
        assert opened.member_names == [f"Участник {suffix}"]
        assert any(item.code == product_code for item in opened.products)
        reference = references[
            ReferenceKey(
                client_id=group_id,
                product_code=product_code,
                warehouse_code=catalog["warehouse_code"],
                unit="т",
                weight_kg=product.weight_kg or Decimal("0"),
            )
        ]
        assert reference.sibling_nz == Decimal("5")
        assert reference.coverage.monthly_sales is not None
        assert reference.coverage.monthly_sales > 0
    finally:
        async with AsyncSessionLocal() as session:
            await session.execute(
                ActualShipment.__table__.delete().where(
                    ActualShipment.client_id == member_id
                )
            )
            await session.execute(
                Normative.__table__.delete().where(Normative.client_id == member_id)
            )
            member = await session.get(Client, member_id)
            group = await session.get(Client, group_id)
            if member is not None:
                await session.delete(member)
            if group is not None:
                await session.delete(group)
            if pinned:
                warehouse = await session.get(Object, catalog["warehouse_code"])
                if warehouse is not None:
                    warehouse.loading_point = previous_point
            if occupant_id is not None:
                occupant = await session.get(Object, occupant_id)
                if occupant is not None:
                    occupant.loading_point = occupant_point
            await session.commit()
