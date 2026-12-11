"""Elapsed normative requests become expired when the list or card is read."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from io import BytesIO
from uuid import uuid4

from httpx import AsyncClient
from openpyxl import load_workbook
from sqlalchemy import func, select

from app.core.database import AsyncSessionLocal
from app.models.event import Event
from app.models.normative import Normative
from app.models.request import Request
from tests.conftest import AuthUser, auth_header, delete_request, login_token

CLIENT = "Тест истечение запроса"


async def _seed(catalog: dict[str, int], test_user: AuthUser) -> dict:
    today = date.today()
    yesterday = today - timedelta(days=1)
    started = today - timedelta(days=10)
    current_id = uuid4()
    elapsed_id = uuid4()
    one_time_id = uuid4()
    rejected_id = uuid4()
    async with AsyncSessionLocal() as session:
        session.add(
            Request(
                id=current_id,
                request_type="normative",
                status="active",
                client_name=CLIENT,
                initiator_id=test_user.id,
                expiry_date=today,
            )
        )
        session.add(
            Request(
                id=elapsed_id,
                request_type="normative",
                status="active",
                client_name=CLIENT,
                initiator_id=test_user.id,
                expiry_date=yesterday,
            )
        )
        session.add(
            Request(
                id=one_time_id,
                request_type="one_time",
                status="approved",
                client_name=CLIENT,
                initiator_id=test_user.id,
                expiry_date=yesterday,
            )
        )
        session.add(
            Request(
                id=rejected_id,
                request_type="normative",
                status="rejected",
                client_name=CLIENT,
                initiator_id=test_user.id,
                expiry_date=yesterday,
            )
        )
        session.add(
            Normative(
                request_id=elapsed_id,
                product_code=catalog["product_code"],
                warehouse_code=catalog["warehouse_code"],
                quantity=Decimal("12"),
                unit="шт",
                client_name=CLIENT,
                expiry_date=yesterday,
                valid_from=started,
                category="A",
                created_at=datetime.combine(started, datetime.min.time(), tzinfo=UTC),
            )
        )
        await session.commit()
    return {
        "current_id": current_id,
        "elapsed_id": elapsed_id,
        "one_time_id": one_time_id,
        "rejected_id": rejected_id,
        "yesterday": yesterday,
        "today": today,
    }


async def _event_count(request_id) -> int:
    async with AsyncSessionLocal() as session:
        total = await session.scalar(
            select(func.count())
            .select_from(Event)
            .where(
                Event.request_id == request_id,
                Event.event_type == "normative_expired",
            )
        )
    return int(total or 0)


def _statuses(payload: dict) -> dict[str, str]:
    return {item["id"]: item["status"] for item in payload["data"]}


async def test_elapsed_normative_becomes_expired_on_read(
    client: AsyncClient, test_user: AuthUser, catalog: dict[str, int]
) -> None:
    seeded = await _seed(catalog, test_user)
    ids = [
        seeded["current_id"],
        seeded["elapsed_id"],
        seeded["one_time_id"],
        seeded["rejected_id"],
    ]
    try:
        token = await login_token(client, test_user)
        headers = auth_header(token)
        elapsed = str(seeded["elapsed_id"])
        current = str(seeded["current_id"])

        exported = await client.post(
            "/api/v1/requests/export",
            headers=headers,
            json={"request_ids": [elapsed]},
        )
        assert exported.status_code == 200, exported.text
        sheet = load_workbook(BytesIO(exported.content)).active
        labels = {
            str(sheet.cell(row=row, column=1).value): sheet.cell(
                row=row, column=2
            ).value
            for row in range(2, sheet.max_row + 1)
        }
        assert labels[elapsed] == "Истёк"
        assert await _event_count(seeded["elapsed_id"]) == 1

        listed = await client.get(
            "/api/v1/requests",
            headers=headers,
            params={"client_name": CLIENT, "limit": 50},
        )
        assert listed.status_code == 200, listed.text
        statuses = _statuses(listed.json())
        assert statuses[current] == "active"
        assert statuses[elapsed] == "expired"
        assert statuses[str(seeded["one_time_id"])] == "approved"
        assert statuses[str(seeded["rejected_id"])] == "rejected"

        active_only = await client.get(
            "/api/v1/requests",
            headers=headers,
            params={"client_name": CLIENT, "status": "active", "limit": 50},
        )
        active_ids = set(_statuses(active_only.json()))
        assert current in active_ids
        assert elapsed not in active_ids

        expired_only = await client.get(
            "/api/v1/requests",
            headers=headers,
            params={"client_name": CLIENT, "status": "expired", "limit": 50},
        )
        assert elapsed in _statuses(expired_only.json())
        assert current not in _statuses(expired_only.json())

        detail = await client.get(f"/api/v1/requests/{elapsed}", headers=headers)
        assert detail.status_code == 200, detail.text
        body = detail.json()["data"]
        assert body["status"] == "expired"
        assert any(item["action"] == "expired" for item in body["history"])
        assert await _event_count(seeded["elapsed_id"]) == 1

        yesterday = seeded["yesterday"].isoformat()
        on_past_day = await client.get(
            "/api/v1/normatives/on-date",
            headers=headers,
            params={
                "date": yesterday,
                "product_code": catalog["product_code"],
                "warehouse_code": catalog["warehouse_code"],
            },
        )
        assert on_past_day.status_code == 200, on_past_day.text
        past_clients = {
            detail["client_name"]
            for item in on_past_day.json()["data"]
            for detail in item["details"]
        }
        assert CLIENT in past_clients

        on_today = await client.get(
            "/api/v1/normatives/on-date",
            headers=headers,
            params={
                "date": seeded["today"].isoformat(),
                "product_code": catalog["product_code"],
                "warehouse_code": catalog["warehouse_code"],
            },
        )
        assert on_today.status_code == 200, on_today.text
        today_clients = {
            detail["client_name"]
            for item in on_today.json()["data"]
            for detail in item["details"]
        }
        assert CLIENT not in today_clients

        async with AsyncSessionLocal() as session:
            row = await session.scalar(
                select(Normative).where(Normative.request_id == seeded["elapsed_id"])
            )
        assert row is not None
        assert row.deleted_at is None
    finally:
        for request_id in ids:
            await delete_request(request_id)
