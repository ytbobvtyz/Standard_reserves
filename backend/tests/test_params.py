from httpx import AsyncClient

from tests.conftest import AuthUser, auth_header, login_token


def _params_body(**overrides: object) -> dict:
    body: dict = {
        "category_a": 1,
        "category_b": 1.5,
        "category_c": 2,
        "remote_warehouse": 1.5,
        "pallet_multiple": False,
        "coverage_high_months": 2,
        "coverage_low_months": 4,
        "production_days_a": 10,
        "production_days_b": 20,
        "production_days_c": 60,
        "shipment_ideal_days": 3,
        "shipment_normal_days": 7,
        "shipment_breach_days": 14,
        "collection_ideal_days": 1,
        "collection_normal_days": 3,
        "collection_breach_days": 7,
    }
    body.update(overrides)
    return body


async def test_get_params_authenticated(
    client: AsyncClient, test_user: AuthUser
) -> None:
    token = await login_token(client, test_user)
    response = await client.get("/api/v1/params", headers=auth_header(token))
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["category_a"] == 1
    assert data["category_b"] == 1.5
    assert data["category_c"] == 2
    assert data["remote_warehouse"] == 1.5
    assert data["pallet_multiple"] is False
    assert data["coverage_high_months"] == 2
    assert data["coverage_low_months"] == 4
    assert data["production_days_a"] == 10
    assert data["production_days_b"] == 20
    assert data["production_days_c"] == 60
    assert data["shipment_ideal_days"] == 3
    assert data["shipment_normal_days"] == 7
    assert data["shipment_breach_days"] == 14
    assert data["collection_ideal_days"] == 1
    assert data["collection_normal_days"] == 3
    assert data["collection_breach_days"] == 7


async def test_admin_params_forbidden_for_commercial(
    client: AsyncClient, test_user: AuthUser
) -> None:
    token = await login_token(client, test_user)
    response = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(pallet_multiple=True),
    )
    assert response.status_code == 403


async def test_update_params_validation(
    client: AsyncClient, logistics_user: AuthUser
) -> None:
    token = await login_token(client, logistics_user)
    too_high = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(category_a=3.1),
    )
    assert too_high.status_code == 422

    bad_step = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(category_a=1.15),
    )
    assert bad_step.status_code == 422

    inverted = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(coverage_high_months=4, coverage_low_months=2),
    )
    assert inverted.status_code == 422

    flat_shipment = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(shipment_ideal_days=7, shipment_normal_days=7),
    )
    assert flat_shipment.status_code == 422

    flat_collection = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(collection_ideal_days=3, collection_normal_days=3),
    )
    assert flat_collection.status_code == 422

    bad_days = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(production_days_a=0),
    )
    assert bad_days.status_code == 422

    equal_bounds = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(coverage_high_months=4, coverage_low_months=4),
    )
    assert equal_bounds.status_code == 422


async def test_update_params_saves_user_and_timestamp(
    client: AsyncClient, logistics_user: AuthUser
) -> None:
    token = await login_token(client, logistics_user)
    response = await client.put(
        "/api/v1/admin/params",
        headers=auth_header(token),
        json=_params_body(
            category_a=1.2,
            category_b=1.6,
            category_c=2.1,
            remote_warehouse=1.8,
            pallet_multiple=True,
            coverage_high_months=1.5,
            coverage_low_months=6,
            production_days_a=12,
            production_days_b=24,
            production_days_c=90,
            shipment_ideal_days=2,
            shipment_normal_days=5,
            shipment_breach_days=10,
            collection_ideal_days=2,
            collection_normal_days=4,
            collection_breach_days=6,
        ),
    )
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["category_a"] == 1.2
    assert data["category_b"] == 1.6
    assert data["category_c"] == 2.1
    assert data["remote_warehouse"] == 1.8
    assert data["pallet_multiple"] is True
    assert data["coverage_high_months"] == 1.5
    assert data["coverage_low_months"] == 6
    assert data["production_days_a"] == 12
    assert data["production_days_b"] == 24
    assert data["production_days_c"] == 90
    assert data["shipment_ideal_days"] == 2
    assert data["shipment_normal_days"] == 5
    assert data["shipment_breach_days"] == 10
    assert data["collection_ideal_days"] == 2
    assert data["collection_normal_days"] == 4
    assert data["collection_breach_days"] == 6
    assert data["last_modified_by"]["id"] == str(logistics_user.id)
    assert data["last_modified_by"]["username"] == logistics_user.username
    assert data["last_modified_at"] is not None
