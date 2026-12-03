"""Групповой клиент — карточка, у которой ИНН равен десятичной записи КССС.

Новый норматив пишется на группу. Реализация группы — отгрузки самой
карточки и всех неудалённых участников.
"""

from collections import defaultdict
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.client import Client


def is_group_client(inn: str, client_code: int, *, is_system: bool = False) -> bool:
    return not is_system and inn == str(client_code)


async def normative_subject(db: AsyncSession, client: Client) -> Client:
    """Карточка, на которую записывается новый норматив."""
    if client.group_id is None:
        return client
    from app.services.clients import get_client

    return await get_client(db, client.group_id)


async def sales_client_ids(db: AsyncSession, client: Client) -> list[UUID]:
    """Клиенты, чьи отгрузки входят в реализацию этого среза."""
    if client.group_id is not None:
        subject_id = client.group_id
    elif client.is_group:
        subject_id = client.id
    else:
        return [client.id]
    member_ids = list(
        await db.scalars(
            select(Client.id).where(
                Client.group_id == subject_id,
                Client.deleted_at.is_(None),
            )
        )
    )
    return list(dict.fromkeys([subject_id, *member_ids]))


async def member_names(db: AsyncSession, group_id: UUID) -> list[str]:
    return list(
        await db.scalars(
            select(Client.name)
            .where(
                Client.group_id == group_id,
                Client.deleted_at.is_(None),
            )
            .order_by(Client.name, Client.client_code)
        )
    )


async def baskets_for(
    db: AsyncSession, client_ids: list[UUID]
) -> dict[UUID, list[UUID]]:
    """Корзина реализации для каждого клиента: сам, либо группа и участники."""
    unique = list(dict.fromkeys(client_ids))
    if not unique:
        return {}
    rows = (
        await db.execute(
            select(Client.id, Client.group_id, Client.is_group).where(
                Client.id.in_(unique)
            )
        )
    ).all()
    subject_of: dict[UUID, UUID | None] = {}
    subjects: set[UUID] = set()
    for row in rows:
        if row.group_id is not None:
            subject_of[row.id] = row.group_id
            subjects.add(row.group_id)
        elif row.is_group:
            subject_of[row.id] = row.id
            subjects.add(row.id)
        else:
            subject_of[row.id] = None
    members: dict[UUID, list[UUID]] = defaultdict(list)
    if subjects:
        member_rows = (
            await db.execute(
                select(Client.group_id, Client.id).where(
                    Client.group_id.in_(subjects),
                    Client.deleted_at.is_(None),
                )
            )
        ).all()
        for group_id, member_id in member_rows:
            members[group_id].append(member_id)
    baskets: dict[UUID, list[UUID]] = {}
    for client_id in unique:
        subject = subject_of.get(client_id)
        if subject is None:
            baskets[client_id] = [client_id]
            continue
        baskets[client_id] = list(dict.fromkeys([subject, *members.get(subject, [])]))
    return baskets
