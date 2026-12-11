from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid4

from httpx import AsyncClient
from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models.normative import Normative
from app.models.request import Request
from app.models.request_decision import RequestDecision
from app.models.request_item import RequestItem
from tests.conftest import (
    AuthUser,
    auth_header,
    delete_request,
    ensure_client,
    login_token,
)
from tests.test_approvals import (
    _create_submitted,
    _pp_approve,
    _two_items,
    valid_expiry_date,
)
from tests.test_pallet_requests import _set_pallet_mode


def _resume_body(items: list[dict], comment: str = "Уточнили объём") -> dict:
    return {"comment": comment, "items": items}


def _kept(catalog: dict[str, int], *, product: str, quantity: int) -> dict:
    code = catalog["product_code"] if product == "first" else catalog["product_code_2"]
    return {
        "product_code": code,
        "warehouse_code": catalog["warehouse_code"],
        "quantity": quantity,
    }


async def _reject_pp(client: AsyncClient, token: str, request_id: str) -> None:
    response = await client.post(
        f"/api/v1/approvals/pp/{request_id}/action",
        headers=auth_header(token),
        json={"action": "reject", "comment": "Нет сырья"},
    )
    assert response.status_code == 200, response.text


async def test_pp_reject_resumes_to_pp_and_second_reject_is_final(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    commercial_token = await login_token(client, test_user)
    pp_token = await login_token(client, pp_user)
    request_id = await _create_submitted(
        client, commercial_token, items=_two_items(catalog)
    )
    await _reject_pp(client, pp_token, request_id)

    detail = await client.get(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(commercial_token),
    )
    assert detail.json()["data"]["can_resume"] is True

    missing = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([]),
    )
    assert missing.status_code == 400

    increased = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([_kept(catalog, product="first", quantity=1001)]),
    )
    assert increased.status_code == 400

    stranger = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(pp_token),
        json=_resume_body([_kept(catalog, product="first", quantity=1000)]),
    )
    assert stranger.status_code == 403

    resumed = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body(
            [_kept(catalog, product="first", quantity=800)],
            comment="Оставляем одну позицию",
        ),
    )
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["data"]["status"] == "pp_approved"

    pending = await client.get(
        "/api/v1/approvals/pp/pending",
        headers=auth_header(pp_token),
    )
    matched = next(item for item in pending.json()["data"] if item["id"] == request_id)
    assert matched["resumed"] is True
    assert matched["rejection_comment"] == "Нет сырья"
    assert matched["resume_comment"] == "Оставляем одну позицию"
    assert len(matched["items"]) == 1
    assert matched["items"][0]["quantity_requested"] == 800

    card = await client.get(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(commercial_token),
    )
    actions = [entry["action"] for entry in card.json()["data"]["history"]]
    assert actions.count("reject") == 1
    assert "resume" in actions
    assert card.json()["data"]["can_resume"] is False

    await _reject_pp(client, pp_token, request_id)
    blocked = await client.get(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(commercial_token),
    )
    assert blocked.json()["data"]["can_resume"] is False
    again = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([_kept(catalog, product="first", quantity=800)]),
    )
    assert again.status_code == 400
    await delete_request(request_id)


async def test_economy_reject_skips_pp_and_keeps_pp_line_rejection(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    economist_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    commercial_token = await login_token(client, test_user)
    pp_token = await login_token(client, pp_user)
    economist_token = await login_token(client, economist_user)
    request_id = await _create_submitted(
        client, commercial_token, items=_two_items(catalog)
    )
    approved = await client.post(
        f"/api/v1/approvals/pp/{request_id}/action",
        headers=auth_header(pp_token),
        json={
            "action": "approve",
            "comment": "Вторую не берём",
            "items": [
                {
                    "product_code": catalog["product_code"],
                    "warehouse_code": catalog["warehouse_code"],
                    "quantity_approved": 700,
                    "rejected": False,
                },
                {
                    "product_code": catalog["product_code_2"],
                    "warehouse_code": catalog["warehouse_code"],
                    "quantity_approved": 400,
                    "rejected": True,
                },
            ],
        },
    )
    assert approved.status_code == 200, approved.text
    rejected = await client.post(
        f"/api/v1/approvals/economy/{request_id}/action",
        headers=auth_header(economist_token),
        json={"action": "reject", "comment": "Дорого"},
    )
    assert rejected.status_code == 200, rejected.text

    only_refused = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([_kept(catalog, product="second", quantity=400)]),
    )
    assert only_refused.status_code == 400

    resumed = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body(
            [
                _kept(catalog, product="first", quantity=700),
                _kept(catalog, product="second", quantity=400),
            ],
            comment="Объём ПП сохраняем",
        ),
    )
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["data"]["status"] == "economy_check"

    pp_pending = await client.get(
        "/api/v1/approvals/pp/pending",
        headers=auth_header(pp_token),
    )
    assert request_id not in {item["id"] for item in pp_pending.json()["data"]}
    economy_pending = await client.get(
        "/api/v1/approvals/economy/pending",
        headers=auth_header(economist_token),
    )
    matched = next(
        item for item in economy_pending.json()["data"] if item["id"] == request_id
    )
    assert matched["resumed"] is True
    by_code = {item["product_code"]: item for item in matched["items"]}
    assert by_code[catalog["product_code"]]["quantity_approved"] == 700
    assert by_code[catalog["product_code_2"]]["rejected"] is True
    await delete_request(request_id)


async def test_economy_reject_after_pp_resume_can_resume_again(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    economist_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    commercial_token = await login_token(client, test_user)
    pp_token = await login_token(client, pp_user)
    economist_token = await login_token(client, economist_user)
    request_id = await _create_submitted(client, commercial_token)
    await _reject_pp(client, pp_token, request_id)
    resumed = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([_kept(catalog, product="first", quantity=1000)]),
    )
    assert resumed.status_code == 200, resumed.text
    await _pp_approve(client, pp_token, request_id)
    rejected = await client.post(
        f"/api/v1/approvals/economy/{request_id}/action",
        headers=auth_header(economist_token),
        json={"action": "reject", "comment": "Не сходится экономика"},
    )
    assert rejected.status_code == 200, rejected.text
    detail = await client.get(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(commercial_token),
    )
    assert detail.json()["data"]["can_resume"] is True
    second = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body(
            [_kept(catalog, product="first", quantity=900)],
            comment="Снижаем после экономиста",
        ),
    )
    assert second.status_code == 200, second.text
    assert second.json()["data"]["status"] == "economy_check"
    await delete_request(request_id)


async def test_resume_blocked_when_less_than_a_month_remains(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    commercial_token = await login_token(client, test_user)
    pp_token = await login_token(client, pp_user)
    request_id = await _create_submitted(client, commercial_token)
    await _reject_pp(client, pp_token, request_id)
    async with AsyncSessionLocal() as session:
        request = await session.get(Request, request_id)
        assert request is not None
        request.expiry_date = date.today() + timedelta(days=20)
        await session.commit()
    hidden = await client.get(
        f"/api/v1/requests/{request_id}",
        headers=auth_header(commercial_token),
    )
    assert hidden.json()["data"]["can_resume"] is False
    response = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([_kept(catalog, product="first", quantity=1000)]),
    )
    assert response.status_code == 400
    assert "меньше месяца" in response.json()["error"]["message"]
    await delete_request(request_id)


async def test_one_time_request_cannot_resume(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    commercial_token = await login_token(client, test_user)
    pp_token = await login_token(client, pp_user)
    request_id = await _create_submitted(
        client,
        commercial_token,
        request_type="one_time",
        expiry_date=None,
    )
    await _reject_pp(client, pp_token, request_id)
    response = await client.post(
        f"/api/v1/requests/{request_id}/resume",
        headers=auth_header(commercial_token),
        json=_resume_body([_kept(catalog, product="first", quantity=1000)]),
    )
    assert response.status_code == 400
    await delete_request(request_id)


async def test_resume_quantity_must_match_pallet_unless_unchanged(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    await _set_pallet_mode(
        enabled=True, product_code=catalog["product_code"], pallet_qty=48
    )
    try:
        commercial_token = await login_token(client, test_user)
        pp_token = await login_token(client, pp_user)
        request_id = await _create_submitted(client, commercial_token)
        created = await client.get(
            f"/api/v1/requests/{request_id}",
            headers=auth_header(commercial_token),
        )
        ceiling = created.json()["data"]["items"][0]["quantity_requested"]
        await _reject_pp(client, pp_token, request_id)
        broken = await client.post(
            f"/api/v1/requests/{request_id}/resume",
            headers=auth_header(commercial_token),
            json=_resume_body(
                [_kept(catalog, product="first", quantity=int(ceiling) - 1)]
            ),
        )
        assert broken.status_code == 400
        kept = await client.post(
            f"/api/v1/requests/{request_id}/resume",
            headers=auth_header(commercial_token),
            json=_resume_body(
                [_kept(catalog, product="first", quantity=int(ceiling))]
            ),
        )
        assert kept.status_code == 200, kept.text
        await delete_request(request_id)
    finally:
        await _set_pallet_mode(
            enabled=False, product_code=catalog["product_code"], pallet_qty=None
        )


async def test_withdrawn_line_does_not_complete_previous_request(
    client: AsyncClient,
    test_user: AuthUser,
    pp_user: AuthUser,
    economist_user: AuthUser,
    catalog: dict[str, int],
) -> None:
    client_id = await ensure_client("ООО Возобновление")
    old_request_id = uuid4()
    old_norm_id = uuid4()
    old_expiry = Request.add_months(date.today(), 4)
    request_id: str | None = None
    try:
        async with AsyncSessionLocal() as session:
            session.add(
                Request(
                    id=old_request_id,
                    request_type="normative",
                    status="active",
                    client_id=client_id,
                    client_name="ООО Возобновление",
                    initiator_id=test_user.id,
                    expiry_date=old_expiry,
                )
            )
            session.add(
                Normative(
                    id=old_norm_id,
                    request_id=old_request_id,
                    product_code=catalog["product_code"],
                    warehouse_code=catalog["warehouse_code"],
                    quantity=Decimal("100"),
                    unit="шт",
                    client_id=client_id,
                    client_name="ООО Возобновление",
                    expiry_date=old_expiry,
                    valid_from=date.today() - timedelta(days=1),
                    category="A",
                )
            )
            await session.commit()

        commercial_token = await login_token(client, test_user)
        pp_token = await login_token(client, pp_user)
        economist_token = await login_token(client, economist_user)
        created = await client.post(
            "/api/v1/requests",
            headers=auth_header(commercial_token),
            json={
                "request_type": "normative",
                "client_id": str(client_id),
                "expiry_date": valid_expiry_date(),
                "items": _two_items(catalog),
                "comment": "Снимем пересечение",
            },
        )
        assert created.status_code == 201, created.text
        request_id = created.json()["data"]["id"]
        submitted = await client.post(
            f"/api/v1/requests/{request_id}/submit",
            headers=auth_header(commercial_token),
            json={"auto_complete_previous": True},
        )
        assert submitted.status_code == 200, submitted.text
        await _reject_pp(client, pp_token, request_id)
        resumed = await client.post(
            f"/api/v1/requests/{request_id}/resume",
            headers=auth_header(commercial_token),
            json=_resume_body([_kept(catalog, product="second", quantity=400)]),
        )
        assert resumed.status_code == 200, resumed.text
        await _pp_approve(client, pp_token, request_id)
        approved = await client.post(
            f"/api/v1/approvals/economy/{request_id}/action",
            headers=auth_header(economist_token),
            json={"action": "approve", "comment": "Берём оставшуюся"},
        )
        assert approved.status_code == 200, approved.text

        async with AsyncSessionLocal() as session:
            old_request = await session.get(Request, old_request_id)
            assert old_request is not None
            assert old_request.expiry_date == old_expiry
            withdrawn = (
                await session.scalars(
                    select(RequestItem).where(
                        RequestItem.request_id == request_id,
                        RequestItem.product_code == catalog["product_code"],
                    )
                )
            ).one()
            assert withdrawn.deleted_at is not None
            decisions = (
                await session.scalars(
                    select(RequestDecision).where(
                        RequestDecision.request_id == request_id
                    )
                )
            ).all()
            actions = {item.action for item in decisions}
            assert actions >= {"reject", "resume", "approve"}
    finally:
        if request_id is not None:
            await delete_request(request_id)
        await delete_request(old_request_id)
