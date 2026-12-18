# API_SPECIFICATION.md
## Standart Reserve — Спецификация API

---

## 1. ОБЩИЕ ПРИНЦИПЫ

### 1.1. Базовый URL
https://api.standart-reserve.ru/api/v1

text

### 1.2. Аутентификация

**JWT (JSON Web Token)**
- Header: `Authorization: Bearer <token>`
- Токен выдается при входе (`/auth/login`)
- Срок жизни токена: 24 часа
- Refresh токен: 7 дней (хранится в `sessions`)

### 1.3. Форматы

| Формат | Описание |
|--------|----------|
| **Запрос** | `application/json` |
| **Ответ** | `application/json` |
| **Дата** | `YYYY-MM-DD` |
| **Дата-время** | `YYYY-MM-DDTHH:MM:SSZ` (ISO 8601 UTC) |
| **Количество** | `DECIMAL(12,2)` → строка или число (в JSON) |

### 1.4. Коды ответов

| Код | Описание |
|-----|----------|
| `200` | Успешно |
| `201` | Создано |
| `400` | Неверный запрос |
| `401` | Не авторизован |
| `403` | Доступ запрещен (недостаточно прав) |
| `404` | Не найдено |
| `409` | Конфликт (дублирование) |
| `422` | Ошибка валидации |
| `500` | Внутренняя ошибка сервера |

### 1.5. Общая структура ответа

```json
{
    "status": "success",
    "data": { ... },
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 100
    }
}
1.6. Ошибки
json
{
    "status": "error",
    "error": {
        "code": "VALIDATION_ERROR",
        "message": "Поле 'quantity' должно быть больше 0",
        "details": [
            {
                "field": "quantity_requested",
                "message": "Значение должно быть > 0"
            }
        ]
    }
}

### 1.7. Группы ролей (канон, как в коде)

`admin` входит в группу, если в коде `require_roles(..., "admin")` или фронтовый `hasLogisticsAccess` (`logistics` + `admin`). Ниже таблицы эндпоинтов ссылаются на эти имена.

| Группа | Роли | Типичные действия |
|--------|------|-------------------|
| **auth** | любой авторизованный, включая `guest` | GET дашбордов, аналитики, списков, просмотр страниц |
| **not_guest** | `commercial`, `pp`, `economist`, `logistics`, `admin` | POST/PUT клиентов |
| **L+A** | `logistics`, `admin` | заказы пополнения, Excel остатков, execute/export разовых, CRUD объектов, админка кроме аудита, удаление клиентов |
| **product_managers** | `pp`, `economist`, `logistics`, `admin` | Excel и правка продуктов, поддонные нормы |
| **shipment_editors** | `logistics`, `economist`, `pp`, `admin` | шаблон и загрузка продаж |
| **batch_managers** | `logistics`, `economist`, `pp`, `admin` | партии загрузки нормативов |
| **client_excel** | `logistics`, `economist` | шаблон, превью и загрузка клиентов |
| **client_export** | `logistics`, `economist`, `admin` | выгрузка клиентов в Excel |
| **request_create** | `commercial` (оба типа); `logistics`, `admin` (только разовый) | UI `/requests/create`, `can_create_request`, шаблон позиций черновика |
| **request_export** | `commercial`, `logistics`, `admin` | экспорт запросов |
| **audit** | `admin` | `GET /admin/audit` |

Фраза «только logistics» в этом документе **не** означает исключение `admin`: пишем **L+A**.

2. АУТЕНТИФИКАЦИЯ И ПОЛЬЗОВАТЕЛИ
2.1. Вход в систему
text
POST /auth/login
Request:

json
{
    "username": "ivanov",
    "password": "secure_password"
}
Response (200):

json
{
    "status": "success",
    "data": {
        "access_token": "eyJhbGciOiJIUzI1NiIs...",
        "refresh_token": "eyJhbGciOiJIUzI1NiIs...",
        "expires_in": 86400,
        "user": {
            "id": "11111111-1111-1111-1111-111111111111",
            "username": "ivanov",
            "full_name": "Иванов Иван",
            "role": "commercial",
            "department": "Коммерческий отдел",
            "department_id": "66111111-1111-1111-1111-111111111111"
        }
    }
}
Errors:

401 — Неверный логин или пароль

403 — Учетная запись заблокирована

Успешный вход пишется в журнал как `user_logged_in`. Неудачный вход и `POST /auth/logout` в журнал не пишутся.

2.2. Выход
text
POST /auth/logout
Headers:

text
Authorization: Bearer <token>
Response (200):

json
{
    "status": "success",
    "message": "Вы вышли из системы"
}
2.3. Обновление токена
text
POST /auth/refresh
Request:

json
{
    "refresh_token": "eyJhbGciOiJIUzI1NiIs..."
}
Response (200):

json
{
    "status": "success",
    "data": {
        "access_token": "eyJhbGciOiJIUzI1NiIs...",
        "expires_in": 86400
    }
}
2.4. Получение профиля
text
GET /auth/profile
Headers:

text
Authorization: Bearer <token>
Response (200):

json
{
    "status": "success",
    "data": {
        "id": "11111111-1111-1111-1111-111111111111",
        "username": "ivanov",
        "email": "ivanov@company.ru",
        "full_name": "Иванов Иван",
        "role": "commercial",
        "department": "Коммерческий отдел",
        "department_id": "66111111-1111-1111-1111-111111111111",
        "last_login_at": "2026-08-18T09:00:00Z"
    }
}
2.5. Смена пароля
text
POST /auth/change-password
Headers:

text
Authorization: Bearer <token>
Request:

json
{
    "old_password": "old_password",
    "new_password": "Abc@1234"
}
Response (200):

json
{
    "status": "success",
    "message": "Пароль изменен"
}

`new_password` должен содержать минимум 8 символов, заглавную и строчную буквы, цифру и специальный символ (`!@#$%^&*()_+-=` и ряд других). Иначе 422.
3. ЗАПРОСЫ (REQUESTS)
3.1. Создать запрос
text
POST /requests
Headers:

text
Authorization: Bearer <token>
Права: любой авторизованный (`get_current_user`), затем `can_create_request`: `commercial` — оба типа; `logistics` и `admin` — только `one_time`. Остальные роли (включая `pp`, `economist`, `guest`) — 403. UI и `ProtectedRoute` совпадают с этим.

Request (нормативный запас):

json
{
    "request_type": "normative",
    "client_name": "ООО 'Ромашка'",
    "expiry_date": "2026-12-31",
    "items": [
        {
            "product_code": 10001,
            "warehouse_code": 2001,
            "quantity_requested": 1000,
            "unit": "шт"
        },
        {
            "product_code": 10002,
            "warehouse_code": 2002,
            "quantity_requested": 500,
            "unit": "шт"
        }
    ],
    "comment": "Срочная потребность"
}
Request (разовое перемещение):

json
{
    "request_type": "one_time",
    "client_name": "ООО 'Ромашка'",
    "items": [
        {
            "product_code": 10001,
            "warehouse_code": 2001,
            "quantity_requested": 200,
            "unit": "шт"
        }
    ],
    "comment": "Разовое перемещение для запуска"
}
Response (201):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "request_type": "normative",
        "status": "draft",
        "client_name": "ООО 'Ромашка'",
        "initiator_id": "11111111-1111-1111-1111-111111111111",
        "department_id": "66111111-1111-1111-1111-111111111111",
        "expiry_date": "2026-12-31",
        "items": [
            {
                "id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                "product_code": 10001,
                "warehouse_code": 2001,
                "quantity_requested": 1000,
                "quantity_approved": null,
                "unit": "шт",
                "category": "A",
                "category_factor": 1,
                "long_distance": false,
                "distance_factor": 1,
                "requirement": 1000
            }
        ],
        "created_at": "2026-08-18T09:00:00Z"
    }
}

`department_id` в запрос **не передаётся** клиентом: при создании копируется `users.department_id` инициатора.

Если в параметрах включён `pallet_multiple`, при `POST /requests` и `PUT /requests/{id}` (черновик) количество каждой позиции округляется **вверх** до кратного поддонной норме. Для `шт` шаг — `pallet_qty` штук (пустое значение = 1 шт). Для `т` количество переводится в штуки через `weight_kg` (1 т = 1000 кг), округляется вверх до целых поддонов и переводится обратно в тонны. Согласование (`quantity_approved`) не округляется.

`requirement` в каждой позиции = эффективное количество (`quantity_approved`, если задано, иначе `quantity_requested`) × коэффициент категории (A=1, B=1.5, C=2) × коэффициент удалённости склада (`long_distance` false=1, true=1.5). Результат округляется до 32 знаков после запятой.

Errors:

400 — Невалидные данные

400 INVALID_EXPIRY_DATE — `expiry_date` раньше 3 месяцев или позже 6 месяцев от даты создания

403 — Недостаточно прав (только commercial для нормативных; commercial/logistics для разовых)

`auto_complete_previous` в теле `POST /requests` и `PUT /requests/{id}` не записывается: черновик остаётся с `false`. Флаг принимает только `POST /requests/{id}/submit`. При утверждении экономистом нормативного запроса с `true` завершаются целые действующие коммерческие запросы этого клиента, в которых есть позиция нового запроса: у запроса и всех его неудалённых нормативов `expiry_date` становится днём утверждения. Новая коммерческая строка получает `valid_from` = день утверждения + 1. Нормативы Excel не меняются. Если флаг `false`, прежние запросы не меняются, новая строка создаётся рядом.

3.1.1. Рассчитать оптимальный запас
text
POST /requests/calculate-optimal
Headers:

text
Authorization: Bearer <token>
Роль: commercial.

Request:

json
{
    "client_id": "cccccccc-cccc-cccc-cccc-cccccccccccc"
}

Поле `items` можно не передавать. Сервер не ограничен списком строк формы: он берёт все неотменённые отгрузки за предыдущие 6 календарных месяцев, по всем артикулам и всем складам. Текущий месяц не входит. Для обычного клиента это его отгрузки. Для участника или группы — отгрузки карточки группы и всех неудалённых участников, а действующие нормативы в ответе — карточки группы. Склад отгрузки — `objects.loading_point`, как в аналитике. Отгрузки `шт` и `т` переводятся в кг (`шт × weight_kg`, `т × 1000`).

Среднемесячная = сумма кг с первого месяца, где отгрузка ≥ 1 кг, до прошлого месяца включительно, делённая на число месяцев в этом хвосте. Нулевые месяцы после первой отгрузки входят в сумму и в делитель.

Паллетный порог — сумма кг за все 6 месяцев. 1 паллета = `products.pallet_qty × products.weight_kg`. Если `pallet_qty` нет или `weight_kg` нет либо равен 0, порог не применяется. Сумма меньше порога — позиция в `skipped_items` с причиной «Реализация меньше 1 паллеты». Нет месяца с отгрузкой ≥ 1 кг — «Нет реализации». Пункт отгрузки без активного склада — «Пункт отгрузки не найден среди складов». Неактивный или неизвестный продукт тоже попадает в `skipped_items` и не предлагается строкой запроса. Ответ при этом `success`, `items` может быть пустым.

`existing_normatives` — действующие коммерческие нормативы клиента: `deleted_at IS NULL`, `valid_from <= CURRENT_DATE`, `expiry_date >= CURRENT_DATE`, `production_request_item_id IS NULL`.

Response (200):

json
{
    "status": "success",
    "data": {
        "client_name": "ООО Ромашка",
        "items": [
            {
                "product_code": 10001,
                "warehouse_code": 2001,
                "product_name": "Подшипник 6204ZZ",
                "warehouse_name": "Склад Ростов",
                "category": "A",
                "weight_kg": 0.25,
                "pallet_qty": 48,
                "calculated_quantity": 90.5,
                "unit": "кг",
                "months_used": 5
            }
        ],
        "existing_normatives": [
            {
                "id": "dddddddd-dddd-dddd-dddd-dddddddddddd",
                "request_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                "created_at": "2026-10-01",
                "client_name": "ООО Ромашка",
                "quantity": 1000,
                "unit": "шт",
                "expiry_date": "2026-12-31",
                "product_code": 10002,
                "product_name": "Корпус чугунный"
            }
        ],
        "skipped_items": [
            {
                "product_code": 10002,
                "warehouse_code": 2001,
                "product_name": "Корпус чугунный",
                "warehouse_name": "Склад Ростов",
                "reason": "Реализация меньше 1 паллеты"
            }
        ]
    }
}

`calculated_quantity` — килограммы в месяц. Новые строки расчёта создаются в тоннах: кг / 1000. Если в уже добавленной строке пользователь переключил единицу на штуки, количество этой строки считается как кг / `weight_kg`. Уже существующая строка с тем же артикулом и складом перезаписывается, остальные строки расчёта добавляются.

Errors:

403 — недостаточно прав (только commercial)

404 — клиент не найден

3.2. Получить список запросов (с фильтрацией)
text
GET /requests
Headers:

text
Authorization: Bearer <token>
Права: любой авторизованный. `pp`, `economist`, `logistics`, `admin` видят все неудалённые (`VIEW_ALL_ROLES`). `commercial` и `guest` — только свои (`initiator_id = current_user.id`); параметр `initiator_id` у них игнорируется.

Перед выборкой сервер переводит нормативные запросы из `active` в `expired`, если `expiry_date` раньше сегодняшнего дня. День `expiry_date` ещё отдаётся как `active`. Фильтр `status=active` после этого не содержит истёкшие, `status=expired` их возвращает. На каждый такой запрос один раз пишется событие `normative_expired`. Строки `normatives` не удаляются. Разовые запросы не меняются. То же чтение выполняется перед карточкой (`GET /requests/{id}`) и выгрузкой (`POST /requests/export`). В истории карточки появляется действие `expired`.

Query параметры:

Параметр	Тип	Описание	Пример
type	string	Тип запроса	normative / one_time
status	string	Статус	draft / pp_approved / ...
client_name	string	Клиент (частичное совпадение)	Ромашка
initiator_id	uuid	Инициатор	11111111-...
warehouse_code	integer	Склад (фильтр по позициям)	2001
product_code	integer	Артикул (фильтр по позициям)	10001
department_id	uuid	Подразделение инициатора	66111111-...
from_date	date	Создан с	2026-08-01
to_date	date	Создан по	2026-08-18
page	integer	Страница	1
limit	integer	Записей на страницу	50
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "request_type": "normative",
            "status": "draft",
            "client_name": "ООО 'Ромашка'",
            "initiator": {
                "id": "11111111-1111-1111-1111-111111111111",
                "full_name": "Иванов Иван",
                "department": "Коммерческий отдел",
                "department_id": "66111111-1111-1111-1111-111111111111"
            },
            "department_id": "66111111-1111-1111-1111-111111111111",
            "department_name": "Коммерческий отдел",
            "items_count": 2,
            "total_quantity": 1500,
            "expiry_date": "2026-12-31",
            "can_resume": false,
            "created_at": "2026-08-18T09:00:00Z"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 15
    }
}
3.3. Получить запрос по ID
text
GET /requests/{request_id}
Headers:

text
Authorization: Bearer <token>
Response (200):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "request_type": "normative",
        "status": "pp_approved",
        "client_name": "ООО 'Ромашка'",
        "initiator": {
            "id": "11111111-1111-1111-1111-111111111111",
            "full_name": "Иванов Иван",
            "department": "Коммерческий отдел",
            "department_id": "66111111-1111-1111-1111-111111111111"
        },
        "department_id": "66111111-1111-1111-1111-111111111111",
        "department_name": "Коммерческий отдел",
        "initiator_comment": "Срочная потребность",
        "comment_pp": "Объем подтвержден, 20% резерв",
        "comment_economy": null,
        "expiry_date": "2026-12-31",
        "items": [
            {
                "id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                "product": {
                    "code": 10001,
                    "name": "Подшипник 6204ZZ",
                    "category": "A",
                    "weight_kg": 0.25
                },
                "warehouse": {
                    "code": 2001,
                    "name": "Склад Ростов",
                    "long_distance": false
                },
                "quantity_requested": 1000,
                "quantity_approved": 800,
                "unit": "шт",
                "category_factor": 1,
                "long_distance": false,
                "distance_factor": 1,
                "requirement": 800,
                "comment": null
            }
        ],
        "approvals": {
            "pp": {
                "approved_at": "2026-08-18T09:30:00Z",
                "approved_by": {
                    "id": "22222222-2222-2222-2222-222222222222",
                    "full_name": "Петров Петр"
                },
                "action": "edit"
            },
            "economy": {
                "approved_at": null,
                "approved_by": null,
                "action": null
            }
        },
        "created_at": "2026-08-18T09:00:00Z",
        "updated_at": "2026-08-18T09:30:00Z",
        "order_number": null,
        "executed_at": null,
        "executed_comment": null,
        "executed_by": null
    }
}
Для разового запроса в статусе `executed` дополнительно возвращаются:

json
{
    "order_number": "РН-2026-08-18-001",
    "executed_at": "2026-08-18T11:00:00Z",
    "executed_comment": "Отгрузка произведена 18.08.2026",
    "executed_by": {
        "id": "44444444-4444-4444-4444-444444444444",
        "full_name": "Кузнецов Кузьма"
    },
    "history": [
        {
            "timestamp": "2026-08-18T11:00:00Z",
            "action": "executed",
            "user_name": "Кузнецов Кузьма",
            "comment": "Разнарядка: РН-2026-08-18-001. Отгрузка произведена 18.08.2026"
        }
    ]
}

text

3.4. Обновить черновик
text
PUT /requests/{request_id}
Headers:

text
Authorization: Bearer <token>
Request (только для статуса draft):

json
{
    "client_name": "ООО 'Тюльпан'",
    "expiry_date": "2026-12-31",
    "items": [
        {
            "product_code": 10001,
            "warehouse_code": 2001,
            "quantity_requested": 1500,
            "unit": "шт"
        }
    ],
    "comment": "Уточненный объем"
}
При редактировании черновика `expiry_date` можно изменять без ограничений, кроме базового: от 3 до 6 месяцев от даты создания (`created_at`). Правило «только уменьшать» на черновик **не** распространяется.

Загрузка позиций из Excel на карточке черновика вызывает этот метод только с `items`. Клиент, срок и комментарий в теле нет — они не меняются. Переданный `items` заменяет позиции целиком. История изменений позиций при этом не пишется, как и при любом другом обновлении черновика.

Errors:

400 INVALID_EXPIRY_DATE — `expiry_date` раньше created_at + 3 месяца или позже created_at + 6 месяцев

400 INVALID_STATUS — запрос не в статусе draft

Response (200):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "status": "draft",
        "updated_at": "2026-08-18T10:00:00Z"
    }
}
3.5. Удалить запрос
text
DELETE /requests/{request_id}
Headers:

text
Authorization: Bearer <token>
Права: только инициатор запроса. Soft delete (`deleted_at`). Связанные записи `normatives` также помечаются `deleted_at`.

**Статусы, доступные для удаления:**
- `draft` ✅
- `pp_approved` ✅
- `economy_check` ✅
- `rejected` ✅ (можно удалить отклонённый запрос)
- `expired` ✅ (можно удалить истёкший запрос)

**Статусы, НЕ доступные для удаления:**
- `active` ❌ (норматив создан)
- `approved` ❌ (разовый согласован)
- `executed` ❌ (разовый исполнен)

Response (200):

json
{
    "status": "success",
    "message": "Запрос удален"
}

Errors:

403 FORBIDDEN — текущий пользователь не инициатор («Только инициатор может удалить запрос»)

400 BAD_REQUEST — статус `active` / `approved` / `executed` (и любой другой, кроме разрешённых). Сообщение: «Невозможно удалить запрос после финального согласования»
3.6. Изменить срок активного норматива
text
PATCH /requests/{request_id}/expiry-date
Headers:

text
Authorization: Bearer <token>
Условия: только нормативный запрос в статусе `active`. Гость (`guest`) не может изменять срок. Новое значение: ≥ `CURRENT_DATE` и ≤ текущей `expiry_date` (только уменьшение). Связанные записи `normatives` обновляются тем же сроком. Если дата изменилась, в журнал пишется `request_expiry_changed` (`details.old_expiry_date`, `details.expiry_date`).

Request:

json
{
    "expiry_date": "2026-10-01"
}

Response (200):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "status": "active",
        "expiry_date": "2026-10-01",
        "updated_at": "2026-08-22T10:00:00Z"
    }
}

Errors:

400 INVALID_STATUS — запрос не в статусе `active` или не нормативный

400 BAD_REQUEST — «Дата окончания не может быть позже текущей» / «Дата окончания не может быть раньше сегодняшнего дня»

403 FORBIDDEN — недостаточно прав

3.7. Отправить на согласование
text
POST /requests/{request_id}/submit
Headers:

text
Authorization: Bearer <token>
Условия: Только для статуса draft, только инициатор

Body:

json
{
    "auto_complete_previous": false
}

`auto_complete_previous` необязателен, по умолчанию false. Для нормативного запроса записывается в `requests` в момент отправки. Для разового запроса остаётся false.

POST /requests/overlapping-normatives

Body: `client_id`, `items` (`product_code`, `warehouse_code`), необязательный `exclude_request_id`. Ответ: `requests` — действующие коммерческие запросы этого клиента, в которых есть хотя бы одна из позиций. Запрос один раз: `id`, `created_at`, `expiry_date`. Действующий норматив: не удалён, `valid_from <= сегодня`, `expiry_date >= сегодня`, не строка Excel.

Response (200):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "status": "pp_approved",
        "updated_at": "2026-08-18T10:00:00Z"
    }
}
3.8. Выгрузить запросы в Excel
text
POST /requests/export
Headers:

text
Authorization: Bearer <token>
Права: **request_export** — `commercial` (только свои запросы), `logistics` и `admin` (любые). Остальные роли — 403. Статус запроса не ограничен: черновик, согласование, активный, отклонённый, просроченный и исполненный выгружаются одинаково.

Request:

json
{
    "request_ids": [
        "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    ]
}

Response (200): файл `.xlsx` (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`), имя `requests_export_YYYY-MM-DD.xlsx`. Перед сборкой файла действует то же истечение, что у списка. Один лист «Запросы». Строка — позиция запроса. Колонки: ID запроса, Статус, Клиент, Тип, Дата создания, Срок действия, Артикул, Название, Склад, Количество запрошено, Количество утверждено, Единица, Комментарий. «Статус» — подпись бейджа; для истёкшего норматива это «Истёк». Комментарий позиции; если его нет — комментарий инициатора.

Errors:

400 — пустой список `request_ids`

403 — роль не commercial/logistics, либо коммерсант передал чужой запрос

404 — запрос не найден или удалён

`can_resume` в списке и в карточке — можно ли текущему пользователю возобновить этот отклонённый норматив. Правило то же, что у `POST /requests/{id}/resume`.

3.8.1. Шаблон позиций черновика
text
POST /requests/draft-items/export
POST /requests/draft-items/import
Это не отчёт из п. 3.8. Запрос в базе не читается и не меняется. Права те же, что у создания: `can_create_request`. `commercial` — нормативный и разовый. `logistics` и `admin` — только разовый, иначе 403. Черновик может быть ещё не сохранён: выгрузка собирается из переданных строк, загрузка возвращает строки для формы. На карточке уже сохранённого черновика интерфейс после подтверждения записывает их через `PUT /requests/{id}` только полем `items`.

Выгрузка, `POST /requests/draft-items/export`. Тело: `request_type` и `items` (`product_code`, необязательные `warehouse_code`, `quantity_requested`, `unit`). Пустой `items` тоже отдаёт файл. Ответ — `.xlsx`, имя `request_items_YYYY-MM-DD.xlsx`.

Два листа. «Позиции»: для обоих типов колонки Артикул, Название, Склад, Количество, Единица. У норматива далее Категория, Удалённость, Потребность. Обратно читаются только Артикул, Склад, Количество и Единица. Название и три колонки норматива — справочные, при загрузке игнорируются, как и любые колонки, которых нет в этом списке. Склад в ячейке — «Название (город)», как в списке формы. Лист «Склады» — тот же список действующих складов, по нему выпадающий список колонки «Склад». В файл попадают переданные строки с артикулом, даже если склад, количество или единица пустые. Название, категория, удалённость и потребность сервер дописывает из справочников на момент выгрузки. Неизвестный артикул остаётся в файле с пустым названием.

Загрузка, `POST /requests/draft-items/import`, `multipart`: файл `.xlsx` (до 10 МБ) и поле `request_type`. Лист «Позиции», колонки ищутся по заголовку. Пустые строки по четырём читаемым колонкам пропускаются. Склад сопоставляется с «Название (город)»; если так не нашлось и название одно среди складов — берётся оно. Успех: `items` (артикул, название, категория, вес, поддонная норма, код и название склада, удалённость, количество, единица) и `warnings`. При включённом округлении до поддона количество поднимается тем же правилом, что при сохранении запроса; предупреждение не отклоняет файл.

Ошибка в любой строке отклоняет файл целиком, в форму ничего не подставляется. 400 `VALIDATION_ERROR`, текст «Файл не загружен. Исправьте строки и загрузите снова.», `error.details`: `{ "row", "message" }`. Причины строк: нет артикула, склада, количества или единицы; единица не `шт` и не `т`; количество не больше 0 или слишком большое; продукт не найден или неактивен; склад не найден, неактивен или название неоднозначно; повтор пары артикул и склад. Нет ни одной позиции — 400 `VALIDATION_ERROR` «В файле нет позиций», без `details`. Файл не `.xlsx`, не читается, нет листа «Позиции» или обязательных колонок — 400 `INVALID_FILE`.

3.9. Возобновить отклонённый норматив
text
POST /requests/{request_id}/resume
Headers:

text
Authorization: Bearer <token>
Только инициатор. Только `request_type = normative` и статус `rejected`. Разовый запрос не возобновляется.

Запрос возвращается на этап, который отказал последним. Если это ПП — статус `pp_approved`. Если экономист — `economy_check`, согласование ПП сохраняется. У каждого этапа один возврат: повторный отказ того же этапа окончательный. Отказ следующего этапа, который этот запрос ещё не отклонял, даёт свой возврат.

Срок в теле не передаётся и не меняется. Возобновление недоступно, когда `expiry_date` раньше, чем сегодня плюс один календарный месяц (`Request.add_months`).

Позиции, которых нет в `items`, снимаются (`deleted_at`). Хотя бы одна остаётся. Количество можно только уменьшить: потолок — `quantity_approved`, а если его нет — `quantity_requested`. При включённом `pallet_multiple` новое количество кратно поддону; текущее число можно оставить, даже если оно некратное. При возврате к ПП отказ строк снимается. При возврате к экономисту отказ строк возвращается к решению ПП. Если после этого не осталось строки, которую ПП не отклонило, запрос не возобновляется.

Снятая позиция не участвует в завершении прежних запросов. Флаг `auto_complete_previous` не переспрашивается.

Request:

json
{
    "comment": "Оставляем меньший объём",
    "items": [
        {
            "product_code": 10001,
            "warehouse_code": 2001,
            "quantity": 800
        }
    ]
}

Response (200): `id`, `status` (`pp_approved` или `economy_check`), `updated_at`.

Комментарий обязателен. Отказ, возобновление и следующее решение пишутся в `request_decisions` и остаются в истории карточки.

Errors:

403 — не инициатор

400 — разовый запрос, неверный статус, повтор этапа, до конца срока меньше месяца, пустой комментарий, пустой набор позиций, увеличение количества, некратный поддон, не осталось позиции без отказа ПП

404 — запрос не найден

В очередях `GET /approvals/pp/pending` и `GET /approvals/economy/pending` у возвращённого запроса: `resumed`, `rejection_comment` (прошлый отказ этого этапа), `resume_comment`.

4. СОГЛАСОВАНИЕ (ПП)
4.1. Получить список запросов на согласование (ПП)
text
GET /approvals/pp/pending
Headers:

text
Authorization: Bearer <token>
Query параметры:

Параметр	Тип	Описание
type	string	normative / one_time
client_name	string	Клиент (частичное совпадение, ILIKE)
page	integer	Страница
limit	integer	Записей на страницу
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "request_type": "normative",
            "client_name": "ООО 'Ромашка'",
            "initiator": {
                "id": "11111111-1111-1111-1111-111111111111",
                "full_name": "Иванов Иван"
            },
            "items": [
                {
                    "product_code": 10001,
                    "product_name": "Подшипник 6204ZZ",
                    "warehouse_code": 2001,
                    "warehouse_name": "Склад Ростов",
                    "quantity_requested": 1000,
                    "rejected": false,
                    "unit": "шт",
                    "pallet_qty": 48,
                    "weight_kg": 0.25,
                    "category": "A",
                    "category_factor": 1,
                    "long_distance": false,
                    "distance_factor": 1,
                    "requirement": 1000,
                    "coverage": {
                        "existing_nz": 500,
                        "monthly_sales": 90,
                        "warehouse_monthly_sales": 120,
                        "product_monthly_sales": 201
                    },
                    "avg_sales_client_total": 120,
                    "avg_sales_client_related": 30,
                    "avg_sales_product_warehouse_total": 180,
                    "avg_sales_product_warehouse_related": 60,
                    "avg_sales_product_all_warehouses_total": 240,
                    "avg_sales_product_all_warehouses_related": 39,
                    "related_products": [
                        {
                            "code": 10002,
                            "name": "Подшипник старый",
                            "avg_sales": 30,
                            "avg_sales_warehouse": 60,
                            "avg_sales_all_warehouses": 39
                        }
                    ]
                }
            ],
            "resumed": false,
            "rejection_comment": null,
            "resume_comment": null,
            "created_at": "2026-08-18T09:00:00Z"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 5
    }
}

`coverage`, поля реализации, `pallet_qty` и `weight_kg` есть у каждой позиции и в `GET /approvals/economy/pending`. Поля только для чтения. Месяцы покрытия интерфейс считает сам: запас после утверждения делится на `avg_sales_client_total`. Границы берутся из `GET /params` (`coverage_high_months`, `coverage_low_months`), а не из этой строки. Число паллет сервер не возвращает: колонка «Кол-во паллет» делит текущее количество согласующего на `pallet_qty`. Для `шт` это деление напрямую, для `т` количество сначала переводится в штуки (`количество × 1000 / weight_kg`). Округление до 2 знаков делает интерфейс. Нет `pallet_qty` или для тонн нет положительного `weight_kg` — в ячейке «—».

| Поле | Смысл |
| --- | --- |
| `existing_nz` | Сумма действующих нормативов этого `requests.client_id`, артикула и склада. Другие карточки группы сюда не входят |
| `sibling_nz` | Действующий норматив других карточек той же группы на этом артикуле и складе. Нет или ноль — поле пустое |
| `monthly_sales` | Среднемесячная реализация артикула и склада. Для участника или группы — корзина: карточка группы и неудалённые участники |
| `warehouse_monthly_sales` | То же по артикулу и складу, все клиенты |
| `product_monthly_sales` | То же по артикулу, все склады и клиенты |
| `pallet_qty` | Поддонная норма продукта, штук на паллете. `null` — нормы нет |
| `weight_kg` | Вес одной штуки, кг. Для позиции в тоннах нужен, чтобы перевести количество в штуки |
| `avg_sales_client_total` | Среднемесячная реализация по запрошенному артикулу и связанным, этот склад. Делитель покрытия и колонка «Реализация клиенту». Для участника или группы сумма идёт по корзине |
| `avg_sales_client_related` | Та же сумма только по связанным, без запрошенного артикула, по той же корзине. В ячейке «Реализация клиенту» фон, если значение > 0 |
| `avg_sales_product_warehouse_total` | Артикул и связанные, этот склад, все клиенты. Колонка «Реализация всего» |
| `avg_sales_product_warehouse_related` | Только связанные, этот склад, все клиенты. В ячейке «Реализация всего» фон, если значение > 0 |
| `avg_sales_product_all_warehouses_total` | Артикул и связанные, все склады |
| `avg_sales_product_all_warehouses_related` | Только связанные, все склады |
| `related_products` | Связанные артикулы без самого запрошенного. У элемента `code`, `name`, `avg_sales` (корзина клиента и склад), `avg_sales_warehouse`, `avg_sales_all_warehouses`. Подсказка «Реализация клиенту» показывает `avg_sales`, подсказка «Реализация всего» — `avg_sales_warehouse` |

Поля `coverage` остаются по запрошенному артикулу. В делитель покрытия они не входят. Срезы склада и всех складов из `coverage` попадают в подсказку покрытия, когда строка требует разбора.

Для увеличения норматива (`request_type = normative` и `auto_complete_previous = false`) запас после утверждения — `existing_nz` (нет строки — 0) плюс введённое количество. Для замены (`auto_complete_previous = true`) и для разового перемещения в запас входит только введённое количество. Нет месяца с отгрузкой ≥ 1 кг — соответствующее поле внутри `coverage` равно `null`, а поле `avg_sales_*` равно `0`; строка требует разбора. Покрытие ≤ `coverage_high_months` — высокая оборачиваемость. Между границами включительно до `coverage_low_months` — обычный запас. Строго выше `coverage_low_months` — низкая оборачиваемость, строка требует разбора. Коэффициенты категории и удалённости в покрытие не входят.

Связанные артикулы в `existing_nz` и в три поля `coverage` не входят. Шесть полей `avg_sales_*` считаются по семейству артикулов: запрошенный и связанные через `parent_code` / `children_code`. Это не группа клиентов. Поля `*_related` — только связанные артикулы. Срезы «клиента» (`avg_sales_client_*` и `related_products.avg_sales`) для участника или группы суммируют корзину. Срезы склада и всех складов по-прежнему по всем клиентам. Нет отгрузок — `0`. Связанные ищутся так же, как `get_related_products`: предки по `parent_code`, потомки по `children_code`.

Страница читается тремя запросами: обход связанных артикулов, `GROUP BY` по действующим `normatives` запрошенных кодов, `GROUP BY` по `actual_shipments` этих кодов. В `existing_nz` входит только клиент позиции и запрошенный артикул. В реализацию склада и артикула входят клиенты, которых нет в строках страницы.

Действующий норматив: `deleted_at IS NULL`, `expiry_date >= CURRENT_DATE`, и строка уже началась. Коммерческая — `normatives.valid_from <= CURRENT_DATE`. Строка Excel — `production_requests.valid_from <= CURRENT_DATE` при `status = active` и неудалённой партии; собственный `normatives.valid_from` её не подменяет.

Нормативы в `шт`, `кг` и `т` перед суммой переводятся в килограммы (`шт × products.weight_kg`, `т × 1000`, `кг` без изменений) и затем в единицу позиции. `т = кг / 1000`, вес для этого не нужен. `шт = кг / weight_kg`. Если вес нет или он 0, а в группе есть килограммы или тонны, поле `шт` равно `null`. Если в группе только штуки, они суммируются как штуки. Штуки без веса в сумму тонн не входят. Если кроме них в группе ничего нет, поле `т` равно `null`.

Среднемесячная реализация — то же окно, что у `POST /requests/calculate-optimal`: предыдущие 6 календарных месяцев, текущий месяц не входит. Отгрузка переводится в кг по `actual_shipments.unit` (`кг` как есть, `т × 1000`, `шт × weight_kg`; штуки без веса дают 0 кг). Среднее — с первого месяца, где сумма ≥ 1 кг, нулевые месяцы после него входят в делитель. Паллетный порог не применяется. Склад — активный неудалённый `objects` с тем же `loading_point`. Пункт без такого склада в суммы не входит, в том числе в срез по всем складам. Клиент позиции — `requests.client_id`. Он обязателен. Если эта карточка — группа или участник, срезы «клиента» читают корзину, а `existing_nz` остаётся на `client_id` запроса. «Общий клиент» считается так же, как любой другой: `null` значит, что норматива или реализации нет, а не что клиент служебный. Единица та же, что у `unit` позиции: `т` — три знака после запятой, `шт` — целое.

4.2. Согласовать запрос (ПП)
text
POST /approvals/pp/{request_id}/action
Headers:

text
Authorization: Bearer <token>
Действия:

API принимает только `approve` и `reject`. Отдельное действие `edit` **не поддерживается** (422). Изменение объёма и срока выполняется в теле `approve`.

1. Подтвердить (с опциональной корректировкой объёма и срока):

json
{
    "action": "approve",
    "items": [
        {
            "product_code": 10001,
            "warehouse_code": 2001,
            "quantity_approved": 800,
            "rejected": false
        }
    ],
    "comment": "Снижаем объем на 20% из-за ограничений по заводу",
    "expiry_date": "2026-12-31"
}

`expiry_date` можно передать в `approve`. Срок должен быть от 3 до 6 месяцев от `created_at`, иначе 400 INVALID_EXPIRY_DATE. Изменение срока пишется в комментарий истории согласования. Если `items` не переданы, `quantity_approved` заполняется из `quantity_requested`.

`rejected` по строке по умолчанию false. `true` — отказ по этой позиции: количество остаётся больше 0, но норматив и строка разового перемещения для логиста по ней не создаются. Экономист видит отказ ПП и может вернуть строку (`rejected: false`). Комментарий обязателен, если отказана хотя бы одна строка. Если отказаны все строки, запрос целиком переходит в `rejected`, нормативы не создаются. Отказ строки не отменяет завершение прежних запросов: при `auto_complete_previous = true` прежний запрос закрывается целиком, включая продукт отклонённой строки. Смена признака пишется в `request_item_history` с `field_name = rejected` и значениями 0/1. Строка `quantity_approved` пишется только когда число изменилось.

2. Отказать:

json
{
    "action": "reject",
    "comment": "Нет необходимого сырья для производства"
}

Отказ всего запроса пишет в `request_item_history` по одной строке на каждую ещё не отказанную позицию: `field_name = rejected`, `old_value = 0`, `new_value = 1`, комментарий отказа. Признак `request_items.rejected` при этом не включается. Если строки уже отказаны в этом же действии, вторая запись не создаётся.
Response (200):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "status": "economy_check",
        "pp_approved_at": "2026-08-18T09:30:00Z",
        "pp_approved_by": {
            "id": "22222222-2222-2222-2222-222222222222",
            "full_name": "Петров Петр"
        },
        "pp_action": "edit",
        "comment_pp": "Снижаем объем на 20% из-за ограничений по заводу"
    }
}
5. СОГЛАСОВАНИЕ (ЭКОНОМИСТ)
5.1. Получить список запросов на согласование (Экономист)
text
GET /approvals/economy/pending
Headers:

text
Authorization: Bearer <token>
Response (200): Аналогично /approvals/pp/pending, включая `items[].coverage`, `avg_sales_*` и `related_products`

5.2. Согласовать запрос (Экономист)
text
POST /approvals/economy/{request_id}/action
Headers:

text
Authorization: Bearer <token>
Действия:

API принимает только `approve` и `reject`. Отдельное действие `edit` **не поддерживается** (422). Изменение объёма и срока выполняется в теле `approve`.

1. Подтвердить (нормативный или разовый, с опциональной корректировкой):

json
{
    "action": "approve",
    "items": [
        {
            "product_code": 10001,
            "warehouse_code": 2001,
            "quantity_approved": 600
        }
    ],
    "comment": "Экономика приемлема",
    "expiry_date": "2026-10-01"
}

`expiry_date` можно передать в `approve`. Для нормативного запроса действует проверка:
- минимум 3 месяца и максимум 6 месяцев от `created_at` (400 INVALID_EXPIRY_DATE);
- только уменьшение: новое значение ≥ `CURRENT_DATE` и ≤ текущей `expiry_date`.
  - 400 BAD_REQUEST «Дата окончания не может быть позже текущей»
  - 400 BAD_REQUEST «Дата окончания не может быть раньше сегодняшнего дня»

Проверка минимума 3 месяца сохраняется при согласовании экономистом.

Если `items` не переданы, `quantity_approved` заполняется из `quantity_requested`.

Новая коммерческая строка норматива получает `valid_from` = день утверждения + 1 и `expiry_date` запроса. Прежняя строка той же позиции при утверждении не удаляется. Если `requests.auto_complete_previous = true`, у найденных запросов и всех их неудалённых нормативов `expiry_date` становится днём утверждения. Списки `GET /dashboard/summary`, `GET /logistics/normative/dashboard` и `GET /normatives` оставляют коммерческую строку, пока `valid_from <= CURRENT_DATE` и `expiry_date >= CURRENT_DATE`, то есть включая день завершения. Строка Excel по-прежнему начинается с `production_requests.valid_from`.

2. Отказать:

json
{
    "action": "reject",
    "comment": "Хранение экономически нецелесообразно"
}

Запись в `request_item_history` та же, что у отказа ПП: по строке на каждую ещё не отказанную позицию, признак `rejected` у позиции не включается.
Response (нормативный, утвержден):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "status": "active",
        "economy_approved_at": "2026-08-18T10:00:00Z",
        "economy_approved_by": {
            "id": "33333333-3333-3333-3333-333333333333",
            "full_name": "Сидоров Сидор"
        },
        "economy_action": "approve",
        "comment_economy": "Экономика приемлема"
    }
}
Response (разовый, утвержден):

json
{
    "status": "success",
    "data": {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "status": "approved",
        "economy_approved_at": "2026-08-18T10:00:00Z",
        "economy_approved_by": {
            "id": "33333333-3333-3333-3333-333333333333",
            "full_name": "Сидоров Сидор"
        }
    }
}
6. ЛОГИСТИКА
6.1. Дашборд логиста — нормативы
text
GET /logistics/normative/dashboard
Headers:

text
Authorization: Bearer <token>
Права: все авторизованные (просмотр). Действия (заказы, Excel, загрузка остатков) — **L+A** (`logistics`, `admin`).
Query параметры:

Параметр	Тип	Описание
warehouse_code	integer	Фильтр по складу
filter_mode	string	all / with_normatives / deficit_only
unit	string	шт / т
client_id	uuid	Необязательный. Только нормативы этого клиента (`normatives.client_id`). Чужие остатки без его НЗ в выборку не входят, даже при `filter_mode=all`. Нет параметра — все клиенты.
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "long_distance": false,
            "long_distance_message": null,
            "deficit_items": [
                {
                    "product_code": 10004,
                    "product_name": "Подшипник 6204ZZ",
                    "category": "A",
                    "normative_quantity": 1000,
                    "requirement": 1000,
                    "available": 100,
                    "no_ready": 0,
                    "ready": 0,
                    "collected": 0,
                    "on_way": 0,
                    "plan": 100,
                    "unit": "шт",
                    "deficit": 300,
                    "client_name": "ООО 'Ромашка'",
                    "default_plant_code": 1001,
                    "default_plant_name": "Завод Московский",
                    "expiry_date": "2026-12-31",
                    "status": "warning",
                    "is_active": true,
                    "parent_code": 10001,
                    "children_code": null,
                    "group_key": "10004",
                    "group_index": 0,
                    "is_group_main": true,
                    "hide_group_metrics": false
                },
                {
                    "product_code": 10001,
                    "product_name": "Подшипник 6204ZZ (стар.)",
                    "category": "A",
                    "normative_quantity": 0,
                    "requirement": 0,
                    "available": 400,
                    "no_ready": 100,
                    "ready": 50,
                    "collected": 30,
                    "on_way": 20,
                    "plan": 600,
                    "unit": "шт",
                    "deficit": 0,
                    "client_name": "ООО 'Ромашка'",
                    "expiry_date": "2026-12-31",
                    "status": "ok",
                    "is_active": false,
                    "parent_code": null,
                    "children_code": 10004,
                    "group_key": "10004",
                    "group_index": 0,
                    "is_group_main": false,
                    "hide_group_metrics": true
                }
            ],
            "total_deficit": 300,
            "deficit_count": 1
        }
    ],
    "summary": {
        "total_deficit": 300,
        "deficit_warehouses": 1,
        "deficit_products": 1
    }
}

`available` — «Доступно из запаса». `no_ready` — «Перемещения: не произведено». `ready` — «Перемещения: произведено». `collected` — «Перемещения: собрано в ТС». `on_way` — «Перемещения: в пути». `plan` — `available + no_ready + ready + collected + on_way`.

У позиции есть `movements` — живые строки `movement_lines` этой пары склад + артикул — и `production_level`. Поле `production_level` равно `overdue`, если среди `no_ready` есть просрочка, иначе `warning`, если есть предупреждение, иначе `null`. Строка без даты уровень не поднимает. Элемент `movements`: `stage`, `trade_document`, `outbound_delivery`, `line_no`, `loading_point`, `required_date`, `quantity_kg`, `age_days`, `target_days`, `level` (`ok` / `warning` / `overdue` / `unknown` или `null`), `shipment_band` и `collection_band` (`ideal` / `normal` / `minor` / `critical` или `null`). Возраст — календарные дни до сегодня. Для `no_ready` он считается от «Треб. дата поставки», норма — `production_days_*` категории артикула, `level`: нет даты — `unknown`, дата в будущем — `ok`, день строго после нормы — `overdue`, с 80% нормы включительно по день нормы — `warning`, раньше — `ok`. Для `ready` возраст от «Дата создания ИП», полоса `shipment_band`: до `shipment_ideal_days` включительно `ideal`, до `shipment_normal_days` `normal`, до `shipment_breach_days` `minor`, дальше `critical`. Для `collected` возраст от «Дата создания ТЗ», полоса `collection_band` по `collection_*_days` тем же правилом. Нет даты или дата в будущем — полоса `null`. У `on_way` строк нет.

`default_plant_code` и `default_plant_name` — основной завод артикула, `products.plant_id`. Нет `plant_id` — оба поля `null`, в таблице «—». Второй и третий заводы сюда не подставляются. Подбор завода для заказа по-прежнему может взять запасную площадку.

`no_ready`, `ready`, `collected` и `on_way` в БД хранятся в кг. В ответе они, как `available` и `plan`, пересчитаны в запрошенную `unit`: `шт` = кг / `products.weight_kg`, `т` = кг / 1000. Если веса нет, в ответе 0. Округление: 2 знака для `шт`, 6 знаков для `т`. Пустого остатка нет: поля всегда числа, 0 если количества нет. `full_stock` в этот ответ не входит.

`requirement` (Потребность) = `normative_quantity` × коэффициент категории (A=1, B=1.5, C=2) × коэффициент удалённости (`long_distance` false=1, true=1.5).

Родственные артикулы (`parent_code` / `children_code`) на одном складе склеиваются в группу:

- главный — `is_active = true` и `children_code IS NULL`, идёт первым (`is_group_main: true`);
- у главного `normative_quantity` / `requirement` — сумма по группе; `available`, `no_ready`, `ready`, `collected`, `on_way` и `plan` — только свои;
- `deficit` главного = потребность группы − сумма `plan` всех членов группы;
- у остальных `hide_group_metrics: true`: норматив, потребность и дефицит в ответе 0 (на UI скрыты), свои `available`, `no_ready`, `ready`, `collected`, `on_way` и `plan` сохраняются;
- `generate-orders` создаёт позицию только на главный артикул с групповым дефицитом.

`deficit` одиночной позиции без родственников = `requirement` − `plan`, как раньше.

Для склада с `long_distance = true` возвращаются `long_distance: true` и сообщение:

```json
{
    "long_distance": true,
    "long_distance_message": "Ввиду удалённого расположения склада, пополнение возможно по железной дороге — срок доставки около 1 месяца от даты готовности продукции на производственной площадке, в связи с чем нормативы увеличены"
}
```

6.1.1. Сроки производства
text
GET /logistics/normative/production-aging
Права: все авторизованные. Список — только `movement_lines.stage = no_ready`.

Query: `warehouse_code`, `category` (`A` / `B` / `C`), `loading_point`, `level` = `all` (по умолчанию) / `overdue` / `warning` / `attention`. `attention` — `overdue` и `warning` вместе. Сводка считается после склада, категории и пункта отгрузки и до фильтра `level`.

Элемент: `trade_document`, `line_no`, `loading_point`, `warehouse_code`, `warehouse_name`, `product_code`, `product_name`, `category`, `required_date`, `age_days`, `target_days`, `level`, `quantity_kg`. Сводка: `overdue_lines`, `overdue_tons`, `warning_lines`, `warning_tons`. Тонны — кг / 1000, три знака. `loading_points` — пункты отгрузки до фильтра категории и уровня, по выбранному складу.

text
GET /logistics/normative/production-aging/export
Те же query. Права: `logistics`, `admin`. Ответ — `.xlsx`, имя `production-aging.xlsx`, лист «Сроки производства». Колонки: пункт отгрузки, склад, артикул, название, категория, разнарядка, позиция, дата выдачи, дней в работе, норма, статус, количество в кг.

6.2. Проверить два Excel остатков
text
POST /logistics/normative/preview
Headers:

text
Authorization: Bearer <token>
Content-Type: multipart/form-data
Права: **L+A** (`logistics`, `admin`). Остальные роли получают 403 FORBIDDEN.

В базу ничего не пишется. Ответ — первые 10 непустых строк каждого файла и список ошибок. `can_upload` = true только если ошибок нет и в «Доступных остатках» есть хотя бы одна строка.

Form-data:

Поле	Тип	Описание
available_file	file	«Доступные остатки», .xlsx
moving_file	file	«Перемещения», .xlsx

Колонки ищутся по заголовку первой строки, не по номеру.

Файл «Доступные остатки»:

Колонка	Поле	Описание
КССС материала	product_code	Артикул → products.code
Завод + Склад	warehouse_code	Пара objects.erp_plant_code + objects.erp_warehouse_code, тип warehouse. Если несколько — активный с наименьшим code
Запас	full_stock	Физический остаток, число ≥ 0
Доступно из запаса	available	Доступно. Отрицательное значение допустимо
Всего поступлений	on_way	В пути, число ≥ 0

Повтор пары артикул + завод + склад — ошибка. Пустые строки пропускаются.

Файл «Перемещения»:

Колонка	Поле	Правило
Склад-получатель	warehouse_code	objects.erp_warehouse_code, тип warehouse. Колонки «Завод-получатель» в выгрузке нет
№ продукта	product_code	Артикул → products.code
Открыто (не включено в ИП)	no_ready	Если «Стат. движ.мат.» пусто. Суммируется. «ПродажнЕдиница» переводится в кг
Вес нетто	ready	Если статус A (латинская или кириллическая) и «Транспортный заказ» пуст. Уже в кг, без пересчёта единицы
Вес нетто	collected	Если статус A и «Транспортный заказ» не пуст. Уже в кг
Стат. движ.мат.	фильтр	Пусто → no_ready; A → ready или collected; прочие значения (в образце C) в суммы не входят
ТоргДокумент	trade_document	Необязательная. Номер разнарядки
Поз. разнарядки	line_no	Необязательная
Пункт отгрузки	loading_point	Необязательная
Треб. дата поставки	required_date	Необязательная. Дата выдачи разнарядки
Дата создания ИП	production_date	Необязательная. Дата производства
Дата создания ТЗ	collection_date	Необязательная. Дата сбора в транспорт
Исх. поставка	outbound_delivery	Необязательная. Номер исходящей поставки

Нет необязательной колонки — соответствующее поле строки `null`. Повтор заголовка необязательной колонки — ошибка. Строка с ненулевым количеством и статусом пусто или A пишется в `movement_lines`. Статус C и нулевое количество в таблицу не попадают. `on_way` по-прежнему только из файла остатков.

«ПродажнЕдиница»: `КГ` без изменений, `ШТ` × products.weight_kg, `т` × 1000. В образце встречаются только `КГ` и `ШТ`. Дубли строк файла 2 разрешены и суммируются. Пара артикул + склад из файла 2, которой нет в файле 1, не ошибка: `full_stock`, `available` и `on_way` для неё равны 0, количества перемещений суммируются как обычно.

«Запас», «Всего поступлений», «Вес нетто» и «Открыто» должны быть числами ≥ 0. «Доступно из запаса» может быть отрицательным. Пустой артикул или склад, неизвестный склад, нет обязательной колонки, повтор пары в файле остатков — ошибка с номером строки Excel, загрузка не выполняется. Неизвестный артикул — предупреждение: строка пропускается, остальные строки загружаются. `error_details[].file` и `warning_details[].file` = `available` или `moving`. В ответ попадают первые 300 ошибок и первые 300 предупреждений; поля `errors` и `warnings` — полные числа. `can_upload` = true, если ошибок нет и есть хотя бы одна строка с известным артикулом.

Response (200):

json
{
    "status": "success",
    "data": {
        "available_preview": [
            {
                "row": 2,
                "product_code": "2121553",
                "plant": "2401",
                "warehouse": "F004",
                "full_stock": "8280",
                "available": "4680",
                "on_way": "0"
            }
        ],
        "moving_preview": [
            {
                "row": 2,
                "product_code": "3186390",
                "warehouse": "F010",
                "status": "C",
                "net_weight": "830.4",
                "opened": "0",
                "sales_unit": "КГ",
                "transport_order": "6100338078"
            }
        ],
        "available_rows": 2145,
        "moving_rows": 12287,
        "errors": 1,
        "message": "Проверка не пройдена: 1 ошибок",
        "can_upload": false,
        "error_details": [
            {"row": 4, "file": "available", "message": "Склад ERP 2401/X999 не найден"}
        ]
    }
}

6.2.0. Загрузить остатки из двух Excel
text
POST /logistics/normative/upload
Те же поля `available_file` и `moving_file`, те же права и та же проверка, что у preview.

Если проверка не пройдена — 400 VALIDATION_ERROR, база не меняется.

Если проверка пройдена, одна транзакция:
1. Для складов из файла «Доступные остатки» удалить текущие `available_balances`.
2. Вставить строки файла: `full_stock`, `available`, `on_way`, `unit` = `кг`, `source` = `excel_upload`, `last_sync_at` = NOW(). `no_ready`, `ready`, `collected` пока 0.
3. Суммировать файл «Перемещения» в `no_ready`, `ready`, `collected`. Если пары нет в файле остатков, сначала создать позицию с `full_stock` = 0, `available` = 0, `on_way` = 0.
4. `plan` = `available + no_ready + ready + collected + on_way`.
5. Снимок: удалить `available_balances_history` за текущую дату UTC по складам из файла остатков и вставить `full_stock`, `available`, `plan`, `unit`, `snapshot_date`, `snapshot_at`, `uploaded_by`. Позиции, которые есть только в перемещениях и на складе вне файла остатков, дописываются в снимок точечно. Поля пути и перемещений в слепок не пишутся.
6. Обновить `sync_metadata`.
7. Удалить все `movement_lines` и вставить живые строки этой загрузки. Срок в строку не пишется: он считается при чтении из дат и `params`.

Позиция, которой больше нет в файле остатков, исчезает со склада из этого файла и из снимка этого дня. Склад, которого нет в файле остатков, целиком не заменяется: пишутся только позиции из файла перемещений. Повторная загрузка в тот же день заменяет снимок складов из файла остатков.

Response (200):

json
{
    "status": "success",
    "data": {
        "uploaded": 2,
        "created": 1,
        "updated": 1,
        "errors": 0,
        "message": "Загружено 2",
        "error_details": []
    }
}
Errors:

400 INVALID_FILE — не Excel или пустой файл

400 VALIDATION_ERROR — файлы не прошли проверку, данные не записаны

403 FORBIDDEN — не L+A (`logistics`, `admin`)

6.2.1. Дата и автор последней загрузки остатков
text
GET /logistics/normative/sync-info
Headers:

text
Authorization: Bearer <token>
Права: все авторизованные (как дашборд). Данные читаются из `sync_metadata`.

Response (200):

json
{
    "status": "success",
    "data": {
        "last_balances_sync_at": "2026-08-22T14:30:00Z",
        "last_balances_sync_by": {
            "id": "44444444-4444-4444-4444-444444444444",
            "username": "ivanov",
            "full_name": "Иванов Иван",
            "role": "logistics"
        }
    }
}

Если загрузки ещё не было, `last_balances_sync_at` и `last_balances_sync_by` равны `null`.

6.2.2. Снимки остатков
text
GET /logistics/normative/history
Headers:

text
Authorization: Bearer <token>
Права: любой авторизованный пользователь.

Query:

Параметр	Описание
product_code	Артикул, необязательно
warehouse_code	Склад, необязательно
date_from	Начало периода, `YYYY-MM-DD`, включительно
date_to	Конец периода, `YYYY-MM-DD`, включительно
page	Страница, по умолчанию 1
limit	Размер страницы, по умолчанию 50, максимум 200

`date_from` позже `date_to` — `400 VALIDATION_ERROR`.

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "snapshot_date": "2026-10-27",
            "snapshot_at": "2026-10-27T12:00:00Z",
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "product_code": 10001,
            "product_name": "Подшипник 6204ZZ",
            "available": 10.5,
            "plan": 12.0,
            "full_stock": 15.0,
            "unit": "кг",
            "source": "excel_upload",
            "uploaded_by": "44444444-4444-4444-4444-444444444444",
            "created_at": "2026-10-27T12:00:00Z"
        }
    ],
    "meta": {"page": 1, "limit": 50, "total": 1}
}

Сортировка: дата снимка по убыванию, затем склад и артикул.

6.2.3. Даты снимков
text
GET /logistics/normative/history/dates
Права: любой авторизованный пользователь.

Возвращает даты, за которые есть хотя бы один снимок, по убыванию.

json
{
    "status": "success",
    "data": ["2026-10-27", "2026-10-25"]
}

6.3. Сформировать заказы на пополнение
text
POST /logistics/normative/{warehouse_code}/generate-orders
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`). Остальные роли получают 403 FORBIDDEN.
Request:

json
{
    "product_codes": [10001, 10002]
}
Опционально: если `product_codes` не указаны — все позиции с дефицитом по складу.

6.3.1. Сформировать заказы по нескольким складам
text
POST /logistics/normative/generate-orders
Права: **L+A** (`logistics`, `admin`).

json
{
    "warehouse_codes": [2001, 2002],
    "product_codes": [10001]
}
`warehouse_codes` обязателен (хотя бы один склад). Ответ тот же, что у 6.3: список заказов, сгруппированных по заводам.
Response (200):

json
{
    "status": "success",
    "data": {
        "orders": [
            {
                "plant_code": 1001,
                "plant_name": "Завод Московский",
                "warehouse_code": 2001,
                "warehouse_name": "Склад Ростов",
                "items": [
                    {
                        "product_code": 10001,
                        "product_name": "Подшипник 6204ZZ",
                        "deficit": 400,
                        "unit": "шт"
                    }
                ],
                "estimated_delivery_days": 5
            }
        ],
        "total_orders": 1,
        "total_products": 1,
        "total_quantity": 400
    }
}
6.4. Выгрузить заказы в Excel
text
GET /logistics/normative/export
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`) — действие, не просмотр. Остальные роли — 403.
Query параметры:

Параметр	Тип	Описание
warehouse_code	integer	Склад
product_codes	array	Артикулы (через запятую)
Response: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet

6.4.1. Выгрузить разнарядки в формате B2B
text
POST /logistics/normative/export-b2b
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`). Остальные роли — 403 FORBIDDEN.

Принимает список маршрутов (завод → склад) с позициями дефицита. Возвращает ZIP-архив: один Excel-файл на каждый маршрут.

Request:

json
{
    "routes": [
        {
            "plant_code": 1001,
            "plant_name": "Завод Московский",
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "items": [
                {
                    "product_code": 10001,
                    "product_name": "Подшипник 6204ZZ",
                    "deficit": 400,
                    "unit": "шт"
                }
            ]
        }
    ]
}

Поля маршрута:

| Поле | Тип | Обязательное | Описание |
|------|-----|--------------|----------|
| `plant_code` | integer | ✅ | Код завода → `objects.code` |
| `plant_name` | string | ❌ | Имя завода (для имени файла; если пусто — из справочника) |
| `warehouse_code` | integer | ✅ | Код склада → `objects.code` |
| `warehouse_name` | string | ❌ | Имя склада (для имени файла; если пусто — из справочника) |
| `items` | array | ✅ | Позиции маршрута (хотя бы одна) |

Поля позиции:

| Поле | Тип | Обязательное | Описание |
|------|-----|--------------|----------|
| `product_code` | integer | ✅ | Артикул → `products.code` |
| `product_name` | string | ❌ | Подпись с фронта (в Excel пишется `products.name`) |
| `deficit` | number | ✅ | Дефицит в единицах `unit` |
| `unit` | string | ✅ | `шт` / `кг` / `т` (допускаются `ШТ`, `КГ`) |

Пересчёт дефицита в килограммы (`products.weight_kg` — вес 1 шт в кг нетто):

| `unit` | Формула |
|--------|---------|
| `шт` | `deficit × products.weight_kg` |
| `т` | `deficit × 1000` |
| `кг` | `deficit` |

Значение округляется до 2 знаков после запятой.

Response (200): ZIP-архив.

- `Content-Type: application/zip`
- `Content-Disposition: attachment; filename="b2b_orders_YYYYMMDD.zip"`
- Каждый файл: `{plant_name} → {warehouse_name}.xlsx`
- Лист `Разнарядка`, колонки:

| Колонка | Описание |
|---------|----------|
| Артикул | `products.code` |
| Наименование | `products.name` |
| Дефицит (кг) | Пересчитанный дефицит в килограммах |

Errors:

400 VALIDATION_ERROR — пустой список маршрутов или нет данных для выгрузки

400 NOT_FOUND / VALIDATION_ERROR — продукт не найден

403 FORBIDDEN — не L+A (`logistics`, `admin`)

6.5. Разовые перемещения — список
text
GET /logistics/one-time/list
Headers:

text
Authorization: Bearer <token>
Права: все авторизованные (просмотр). Исполнение и Excel — **L+A** (`logistics`, `admin`).
Query параметры:

Параметр	Тип	Описание
status	string	approved / executed
client_name	string	Клиент (частичное совпадение)
page	integer	Страница
limit	integer	Записей на страницу
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "cccccccc-cccc-cccc-cccc-cccccccccccc",
            "client_name": "ООО 'Ромашка'",
            "status": "approved",
            "items": [
                {
                    "product_code": 10001,
                    "product_name": "Подшипник 6204ZZ",
                    "warehouse_code": 2001,
                    "warehouse_name": "Склад Ростов",
                    "quantity": 200,
                    "unit": "шт"
                }
            ],
            "created_at": "2026-08-18T09:00:00Z",
            "order_number": "РН-2026-08-18-001",
            "executed_at": "2026-08-18T11:00:00Z",
            "executed_comment": "Отгрузка произведена 18.08.2026"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 3
    }
}
6.6. Справочники для фильтров разовых
text
GET /logistics/one-time/initiators
GET /logistics/one-time/clients
Права: все авторизованные. `initiators` — список заявителей разовых запросов. `clients` — список уникальных имён клиентов.

6.7. Выгрузить разовый запрос в Excel
text
GET /logistics/one-time/{request_id}/export
Права: **L+A** (`logistics`, `admin`). Response: Excel-файл.

6.8. Отметить разовое перемещение как исполненное
text
POST /logistics/one-time/{request_id}/execute
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`). Остальные роли получают 403 FORBIDDEN.
Request:

json
{
    "order_number": "РН-2026-08-18-001",
    "comment": "Отгрузка произведена 18.08.2026"
}
Response (200):

json
{
    "status": "success",
    "data": {
        "id": "cccccccc-cccc-cccc-cccc-cccccccccccc",
        "status": "executed",
        "executed_at": "2026-08-18T11:00:00Z",
        "order_number": "РН-2026-08-18-001",
        "executed_comment": "Отгрузка произведена 18.08.2026"
    }
}

6.9. Дашборд нормативов (главная)

Права: все авторизованные (`get_current_user`).

| Метод | Эндпоинт | Описание | Права |
|-------|----------|----------|-------|
| GET | `/dashboard/summary` | North Star метрики | auth |
| GET | `/dashboard/normative-trend` | Динамика нормативов | auth |
| GET | `/dashboard/exceptions` | Список исключений (дефицит > 0) | auth |
| GET | `/dashboard/warehouse-coverage` | Покрытие по складам | auth |
| GET | `/dashboard/expiry-calendar` | Нормативы, истекающие по дням | auth |
| GET | `/dashboard/nz-by-department` | НЗ по управлениям продаж | auth |
| GET | `/dashboard/top-clients` | Топ клиентов по объёму НЗ | auth |

6.9.1. Сводка
text
GET /dashboard/summary
Response (200):

json
{
    "status": "success",
    "data": {
        "active_count": 2,
        "active_quantity": 1.235,
        "deficit_quantity": 0.735,
        "coverage_pct": 40.49,
        "coverage_with_transfers": 40.49,
        "coverage_available_only": 8.1,
        "expiring_30d": 1,
        "expiring_30d_quantity": 1.235,
        "avg_remaining_days": 5,
        "total_full_stock": 1234.568,
        "total_available": 987.654,
        "production_overdue_lines": 0,
        "production_overdue_tons": 0,
        "production_warning_lines": 0,
        "production_warning_tons": 0,
        "unit": "т"
    }
}

Query: `unit` = `т` (по умолчанию) или `кг`, `warehouse_code` — склад, `department_id` — подразделение клиента (`clients.department_id`), `date_from` / `date_to` — границы периода для плашек остатков. Пустой `department_id` не фильтрует. Нормативы соединяются с клиентом: `normatives.client_id = clients.id`. `date_from` / `date_to` на KPI (активные НЗ, дефицит, покрытия, истечения) не действуют.

Массы в ответе — `ROUND(value, 3)`. Проценты покрытия — 0–100, два знака.

`active_count` — число действующих записей `normatives`. `active_quantity` — сумма их массы. `deficit_quantity` — сумма по позициям НЗ (склад + артикул) `max(0, норматив − plan)`. `coverage_with_transfers` = `(active_quantity − deficit_quantity) / active_quantity × 100`. `coverage_available_only` — та же формула, но дефицит позиции = `max(0, норматив − available)`, без плана. `coverage_pct` совпадает с `coverage_with_transfers`. Если `active_quantity = 0`, оба покрытия равны 0. Если дефицит позиции неположительный, в сумму он не входит; при нулевой сумме дефицита покрытие 100%. `expiring_30d` — число НЗ с `expiry_date` в ближайшие 30 дней, `expiring_30d_quantity` — их масса. `avg_remaining_days` — средний остаток срока, дни; на панели KPI не показывается.

`total_full_stock` и `total_available` — суммы `full_stock` и `available`, всегда в тоннах, `ROUND(value, 3)`. `unit` на них не действует. Килограммы делятся на 1000, тонны не делятся, штуки умножаются на `products.weight_kg` и делятся на 1000. Отрицательные величины входят в сумму. На дашборде это две карточки над KPI.

`production_overdue_*` и `production_warning_*` — строки `no_ready` дольше нормы и с 80% нормы. Тонны с тремя знаками. `warehouse_code` их режет. `department_id`, `date_from` и `date_to` не режут: это текущие `movement_lines`, не снимок.

Фильтры плашек (LOG-069):

- нет `warehouse_code`, `department_id`, дат — все текущие строки `available_balances`;
- `warehouse_code` без подразделения — остатки этого склада;
- `department_id` — только пары склад + артикул из действующих НЗ клиентов этого подразделения (с складом — пересечение). Нет таких НЗ — оба поля 0;
- `date_from` и/или `date_to` — вместо текущих остатков последний снимок каждой пары в диапазоне из `available_balances_history` по `snapshot_date`. Нет снимка — позиция не входит. Если `date_from > date_to`, границы меняются местами.

Тот же `department_id` принимается на `GET /dashboard/normative-trend`, `/exceptions`, `/warehouse-coverage`, `/expiry-calendar`, `/nz-by-department`, `/top-clients`. `GET /dashboard/warehouse-coverage` дополнительно принимает `client_id`: вместе с `department_id` он ограничивает норматив, доступный остаток, plan и дефицит артикулами из НЗ выбранного клиента.

6.9.2. Динамика нормативов
text
GET /dashboard/normative-trend
Query:

| Параметр | Тип | Описание |
|----------|-----|----------|
| product_code | integer | Артикул |
| warehouse_code | integer | Склад |
| date_from | date | Начало периода |
| date_to | date | Конец периода |
| group_by | string | `day` / `week` / `month` (по умолчанию `week`) |
| period | string | Алиас `group_by` |
| unit | string | `т` (по умолчанию) / `кг` |
| department_id | uuid | Подразделение клиента |
| client_id | uuid | Клиент (`normatives.client_id`), необязательно |

По умолчанию: 30 дней / 12 недель / 12 месяцев **назад** и 180 дней **вперёд**. НЗ попадает в бакет, если интервал действия пересекает период: коммерческий — `normatives.valid_from` … `expiry_date`; партия Excel (`production_requests`) — `valid_from` … `expiry_date` (только `status = active`, не удалена). Без фильтра склада — серии по складам. При фильтре склада без артикула — серии по артикулам, не больше 9 крупнейших плюс серия «Остальные». `date_from` / `date_to` и `client_id` опциональны. Поиск артикула на экране идёт по всему справочнику продуктов, а не по заранее обрезанной странице.

Response (200):

json
{
    "status": "success",
    "data": {
        "group_by": "week",
        "date_from": "2026-06-29",
        "date_to": "2026-09-16",
        "unit": "т",
        "periods": ["2026-06-29", "2026-07-06"],
        "series": [
            {
                "key": "warehouse:2001",
                "warehouse_code": 2001,
                "warehouse_name": "Склад Ростов",
                "product_code": null,
                "product_name": null,
                "points": [
                    {"period": "2026-06-29", "total_normative": 1000, "count_active": 1}
                ]
            }
        ]
    }
}

6.9.3. Исключения
text
GET /dashboard/exceptions
Query: `warehouse_code`, `department_id`, `product_code`, `page`, `limit` (по умолчанию 20), `unit` (`т` / `кг`).

В ответе только позиции с `deficit > 0`, сортировка по дефициту по убыванию. `status`: `critical` если дефицит ≥ 40% потребности, иначе `attention`. `request_id` — коммерческий запрос-основание, если есть.

json
{
    "status": "success",
    "data": [
        {
            "product_code": 10001,
            "product_name": "Подшипник 6204ZZ",
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "normative_quantity": 1000,
            "requirement": 1000,
            "available": 600,
            "plan": 600,
            "deficit": 0.1,
            "unit": "т",
            "status": "critical",
            "request_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
        }
    ],
    "meta": {"page": 1, "limit": 20, "total": 1}
}

6.9.4. Календарь истечений
text
GET /dashboard/expiry-calendar
Query: `date_from`, `date_to` (по умолчанию сегодня … +89 дней), `unit` (`т` / `кг`), `warehouse_code`, `department_id`. Группировка действующих НЗ по `expiry_date`. `quantity` — масса истекающих НЗ.

json
{
    "status": "success",
    "data": {
        "date_from": "2026-09-16",
        "date_to": "2026-12-13",
        "unit": "т",
        "days": [
            {"date": "2026-10-01", "count": 3, "quantity": 1.5}
        ]
    }
}

6.9.5. Покрытие по складам
text
GET /dashboard/warehouse-coverage
Query: `unit` (`т` / `кг`), `warehouse_code`, `department_id`, `client_id`. Без этих фильтров «доступно» и `plan` — как шапка склада на дашборде логиста (`filter_mode=all`, включая остатки без НЗ и дочерние артикулы группы). `planned` = `plan - available` (≥ 0). Норматив и дефицит — по действующим НЗ. `mismatch = true`, если стек выше норматива.

Если задан `department_id` и/или `client_id`, в расчёт входят только пары склад + артикул из действующих нормативов этого отбора. Остатки, `plan` и дефицит чужих артикулов не суммируются. `coverage_pct` = `(normative_quantity − deficit) / normative_quantity × 100`. При нулевом нормативе покрытие 0. Если дефицит по всем позициям отбора неположительный, покрытие 100%. Без фильтра формула покрытия прежняя: `plan / requirement`, а при нулевой потребности — 100%.

json
{
    "status": "success",
    "data": {
        "unit": "т",
        "warehouses": [
            {
                "warehouse_code": 2001,
                "warehouse_name": "Склад Ростов",
                "normative_quantity": 1.5,
                "available": 1.2,
                "planned": 0.3,
                "deficit": 0.4,
                "requirement": 1.6,
                "coverage_pct": 75,
                "mismatch": true,
                "unit": "т"
            }
        ]
    }
}

6.9.6. НЗ по подразделениям
text
GET /dashboard/nz-by-department
Query: `unit` (`т` / `кг`), `department_id`, `warehouse_code`. Группировка действующих НЗ по `clients.department_id`, внутри — по складу. Клиенты без подразделения — «Без управления». Сортировка подразделений по сумме `nz_quantity` по убыванию.

json
{
    "status": "success",
    "data": {
        "unit": "т",
        "items": [
            {
                "department_id": "66111111-1111-1111-1111-111111111111",
                "department_name": "Коммерческий отдел",
                "warehouses": [
                    {
                        "warehouse_code": 2001,
                        "warehouse_name": "Склад Ростов",
                        "nz_quantity": 1.5
                    }
                ]
            }
        ]
    }
}

6.9.7. Топ клиентов
text
GET /dashboard/top-clients
Query: `unit` (`т` / `кг`), `limit` (по умолчанию 10), `department_id`, `warehouse_code`. Группировка по `clients.id`, сортировка по объёму по убыванию. Нулевые объёмы не входят. Если после лимита остался объём, в конец добавляется элемент `client_name = "Остальные"`, `is_other = true` — сумма всех, кто не вошёл в топ. «Остальные» не участвуют в сортировке и стоят последними.

6.10. Фактическая реализация

Таблица `actual_shipments`. Список доступен любому авторизованному. Шаблон и загрузка — **shipment_editors** (`logistics`, `economist`, `pp`, `admin`).

6.10.1. Список
text
GET /logistics/actual-shipments
Права: любой авторизованный.

Query: `client_id` (UUID), `product_code`, `warehouse_code`, `date_from`, `date_to` (включительно), `page`, `limit` (по умолчанию 50, максимум 200).

`warehouse_code` — код объекта-склада. Склад определяется по `objects.loading_point`: в выборку попадают отгрузки с тем же пунктом отгрузки. Если объекта нет, он удалён или у него не заполнен пункт отгрузки, список пустой.

`date_from` позже `date_to` — `400 VALIDATION_ERROR`. Строки с `deleted_at` не возвращаются. Сортировка: дата отгрузки по убыванию.

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            "client_id": "cccccccc-cccc-cccc-cccc-cccccccccccc",
            "client_code": 100,
            "client_name": "ООО Ромашка",
            "product_code": 10001,
            "product_name": "Подшипник 6204ZZ",
            "quantity": 12.5,
            "unit": "кг",
            "shipment_date": "2026-10-01",
            "loading_point": "2R05",
            "invoice_number": "6100289395",
            "route": "Автотранспорт(Москва->Подольск)"
        }
    ],
    "meta": {"page": 1, "limit": 50, "total": 1}
}

6.10.2. Шаблон Excel
text
GET /logistics/actual-shipments/template
Права: **shipment_editors** (`logistics`, `economist`, `pp`, `admin`). Остальные — 403.

Файл `actual-shipments-template.xlsx`. Колонки в порядке выгрузки ERP: `Пункт отгрузки`, `Клиент`, `Имя клиента`, `№ продукта`, `Назв. позиции`, `Вес нетто`, `Дата фактического ОМ`, `Транспортный заказ`, `Описание Маршрута`. Единицы измерения в файле нет: вес нетто всегда в килограммах. `Имя клиента` и `Назв. позиции` справочные и в базу не пишутся.

6.10.3. Загрузка с предпросмотром
text
POST /logistics/actual-shipments/upload
Headers:

text
Authorization: Bearer <token>
Content-Type: multipart/form-data
Права: **shipment_editors** (`logistics`, `economist`, `pp`, `admin`).

Form-data: `file` — `.xlsx` / `.xls`, не больше 10 МБ.

Query: `confirm` (`true` / `false`, по умолчанию `false`).

Без подтверждения сервер разбирает файл и ничего не пишет. С `confirm=true` сохраняются строки, прошедшие сверку, а не только 50 строк предпросмотра. Повтор того же файла дубли не добавляет.

Сверка идёт по номеру транспортного заказа (`invoice_number`) среди строк с `deleted_at IS NULL`. Заказы, которых нет в файле, не меняются. Для каждого номера сравнивается набор строк «артикул + вес нетто»: порядок не важен, одинаковые строки считаются отдельно. Клиент, дата, пункт отгрузки и маршрут на решение не влияют.

- Номера нет среди живых строк — строки файла вставляются. В `updated_orders` и `unchanged_orders` номер не входит.
- Набор совпал — заказ пропускается. `unchanged_orders` увеличивается на 1. Строки не попадают в `preview` и не записываются.
- Набор отличается — живые строки этого номера получают `deleted_at`, вместо них пишутся строки файла. Номер попадает в `updated_order_numbers`. `updated_orders` — длина этого списка.

Строка без номера не сохраняется. Если клиент и продукт при этом известны, она считается в `rows_without_order`. Ошибка разбора и неизвестный клиент или продукт в этот счётчик не входят: у них свои поля.

Если у номера есть строка с ошибкой разбора или с клиентом либо продуктом не из справочника, заказ целиком не записывается и уже сохранённые строки не удаляются. Годные строки этого номера получают ошибку «Транспортный заказ … не загружен целиком, потому что не все его строки прошли проверку».

Строка с пустой `Дата фактического ОМ` не ошибка и заказ не блокирует: отгрузка ещё не состоялась, строка учитывается в `skipped_rows` и не сохраняется. Клиент или продукт, которых нет в справочнике, тоже не ошибка разбора: такие строки не сохраняются и попадают в `missing_clients` / `missing_products` (код, наименование из файла, число строк). Из-за них не сохраняется и весь их транспортный заказ.

Колонки:

Колонка	Обязательность	Описание
Пункт отгрузки	да	Код до 10 символов. Сохраняется как есть, сверка со складом — позже
Клиент	да	КССС. Нет в справочнике — строка пропускается
Имя клиента	нет	Справочное наименование из ERP
№ продукта	да	Артикул. Нет в справочнике — строка пропускается
Назв. позиции	нет	Справочное наименование из ERP
Вес нетто	да	Килограммы, число больше 0
Дата фактического ОМ	да в шапке	Пустая ячейка — строка пропускается. Иначе ДД.ММ.ГГГГ или дата Excel
Транспортный заказ	нет в шапке	До 25 символов, хранится в invoice_number. Пустая ячейка — строка не сохраняется
Описание Маршрута	нет	До 50 символов, хранится в route

Response (200):

json
{
    "status": "success",
    "data": {
        "saved": false,
        "total_rows": 3,
        "valid_rows": 1,
        "inserted": 0,
        "skipped_rows": 1,
        "rows_without_order": 0,
        "updated_orders": 0,
        "unchanged_orders": 0,
        "updated_order_numbers": [],
        "errors": 0,
        "message": "К загрузке 1 строк, без даты отгрузки 1, клиентов нет в справочнике 1. Данные не сохранены.",
        "preview": [],
        "error_details": [],
        "missing_clients": [{"client_code": 999, "client_name": "Чужой", "rows": 1}],
        "missing_products": []
    }
}

`preview` — первые 50 строк, которые будут записаны (новые и обновлённые заказы): клиент и продукт из справочника, вес нетто, единица `кг`, пункт отгрузки, дата, транспортный заказ, маршрут и номер строки Excel. Неизменившиеся заказы в предпросмотр не входят. После подтверждения `saved` = true, только если `inserted` > 0. `inserted` — число вставленных строк, включая замену обновлённых заказов; помеченные удалёнными строки в это число не входят. `unit` новых строк всегда `кг`. В `message` при ненулевых счётчиках добавляются фрагменты «без транспортного заказа N», «обновлено X ТЗ», «не обновлялись Y ТЗ». Список номеров есть только в `updated_order_numbers`.

400 INVALID_FILE — не Excel, пустой файл, нет обязательной колонки или файл больше 10 МБ.

403 FORBIDDEN — роль не из списка редакторов.

6.11. Аналитика запасов

Чтение существующих таблиц `normatives`, `available_balances_history` и `actual_shipments`. Срез клиента (6.11.5) остатки не читает. Новых таблиц нет. Права: любой авторизованный пользователь.

6.11.1. Динамика запаса
text
GET /analytics/stock-dynamics
Headers:

text
Authorization: Bearer <token>
Query:

Параметр	Тип	Обязательный	Описание
product_code	integer	да	Артикул норматива. Остаток и реализация тоже по нему, если нет `stock_product_codes`
stock_product_codes	integer[]	нет	Артикулы остатка, фактического остатка и реализации. Нет параметра — только `product_code`. Пустое значение — этих рядов нет. Норматив не режет
warehouse_code	integer	нет	Один склад. Игнорируется, если передан `warehouse_codes`
warehouse_codes	integer[]	нет	Склады. Нет параметра — все. Пустое значение — ни одного
department_id	uuid	нет	Подразделение клиента (`clients.department_id`)
client_id	uuid	нет	Один клиент. Для реализации игнорируется, если передан `client_ids`
client_ids	uuid[]	нет	Клиенты серии «Реализация». Нет параметра — все. Пустое значение — ни одного. Норматив и остатки не режет
date_from	date	да	Начало периода, включительно
date_to	date	да	Конец периода, включительно
granularity	string	нет	`month` (по умолчанию), `week` или `day`

Массивы передаются повторением параметра: `client_ids=<uuid>&client_ids=<uuid>`, `warehouse_codes=2001&warehouse_codes=2002`, `stock_product_codes=10001&stock_product_codes=10002`. Пустой выбор — параметр без значения (`client_ids=`, `stock_product_codes=`). Некорректный uuid или код — `400 VALIDATION_ERROR` («Некорректный stock_product_codes» для этого списка).

`stock_product_codes` задаёт артикулы доступного остатка, фактического остатка и реализации. Список не дополняется `product_code`: снятый основной артикул в эти ряды не входит. Норматив всегда считается только по `product_code`. Нет параметра — остаток и реализация тоже только по `product_code`. Пустой список оставляет норматив и обнуляет остальные ряды в `null`.

`date_from` позже `date_to` — `400 VALIDATION_ERROR`.

Неделя начинается с понедельника, месяц — с первого числа. Точка на оси — начало такого интервала. В расчёт входят только дни внутри `date_from`…`date_to`.

Все величины в тоннах, округление до 3 знаков (`products.weight_kg`, 1 т = 1000 кг). Нет наблюдения — `null`, не 0.

Норматив — сумма действующих строк. Коммерческая строка действует с `normatives.valid_from` по `expiry_date` включительно. Строка Excel-партии действует с `production_requests.valid_from` по `expiry_date`, только если партия `active` и не удалена. Строка входит в интервал один раз, если пересекает хотя бы один его день. На гранулярности `month` в ответ идёт этот уровень. На `week` он делится на 4, на `day` — на 28. Удалённые строки не входят. Фильтры: артикул, склад (`warehouse_code` или `warehouse_codes`), один клиент (`client_id`), подразделение клиента. Список `client_ids` норматив не режет.

Доступный остаток: отрицательный остаток снимка перед суммой заменяется нулём, затем склады одного дня суммируются. На `month` по дневным итогам месяца берутся минимум (`available_min`), медиана (`available_median`) и максимум (`available_max`). При чётном числе дней медиана — среднее двух центральных. На `week` остаются только минимум и максимум этой недели, `available_median` равен `null`. На `day` в `available_median` лежит запас этого дня, `available_min` и `available_max` равны `null`. В минимум и максимум входят только дни, на которые есть строка снимка этого артикула. День без слепка не подставляется нулём и не тянет минимум к нулю. Фильтры: артикул и склад (`warehouse_code` или `warehouse_codes`). Клиент и подразделение остаток не режут.

Фактический остаток (`full_stock_min`, `full_stock_median`, `full_stock_max`): то же правило полос, что у доступного остатка, по полю `available_balances_history.full_stock`. На `week` медиана равна `null`, на графике только минимум и максимум. День без слепка — `null`, не 0. Дата входит в расчёт, только если в этот день слепок записал ненулевой `full_stock` хотя бы у одной позиции: день, где во всех строках `full_stock = 0`, пропускается. Ноль у артикула на такой записанной дате остаётся нулём. Те же фильтры: артикул и склад; клиент и подразделение не режут.

Реализация — сумма `actual_shipments.quantity` внутри интервала (месяц, неделя или день), без накопления. Интервал без отгрузок — `null`. Удалённые строки не входят. Фильтры: артикул, клиент (`client_id`, а если передан `client_ids` — только этот список), подразделение клиента. Склад — через `objects.loading_point` (`warehouse_code` или `warehouse_codes`): если у выбранных складов нет пункта отгрузки, серия реализации пустая. Снятый склад исключает и отгрузки включённых клиентов с этого пункта.

Response (200):

json
{
    "status": "success",
    "data": {
        "dates": ["2026-10-01", "2026-11-01"],
        "normative": [1000.5, 900],
        "available_min": [700, 650],
        "available_median": [800.2, 760],
        "available_max": [910, 880],
        "full_stock_min": [820, 740],
        "full_stock_median": [850, 790],
        "full_stock_max": [900, 860],
        "actual": [120.5, 40],
        "unit": "т"
    }
}

6.11.2. Сводка за шесть месяцев
text
GET /analytics/stock-summary
Права: любой авторизованный пользователь.

Query: `product_code` (обязательный), `stock_product_codes`, `warehouse_code`, `warehouse_codes`, `department_id`, `client_id`, `client_ids`. Период графика не передаётся: всегда шесть календарных месяцев, включая текущий, по сегодня (UTC). Смысл списков тот же, что у 6.11.1: `client_ids` режет только реализацию, `warehouse_codes` — остаток, норматив и отгрузки этих складов, `stock_product_codes` — остаток и реализацию. `normative_avg` всегда только по `product_code`.

В каждой строке: `available_median` — медиана дневных остатков месяца, `actual` — сумма отгрузок месяца, `normative_avg` — средний дневной уровень норматива. День без норматива в среднем считается нулём; если за месяц норматива не было вовсе, `normative_avg` равен `null`. Правила фильтров, нуля вместо минуса и `null` вместо отсутствия наблюдения те же, что у 6.11.1.

json
{
    "status": "success",
    "data": {
        "months": [
            {
                "month": "2026-05-01",
                "available_median": null,
                "actual": null,
                "normative_avg": null
            },
            {
                "month": "2026-06-01",
                "available_median": null,
                "actual": null,
                "normative_avg": null
            },
            {
                "month": "2026-07-01",
                "available_median": null,
                "actual": null,
                "normative_avg": null
            },
            {
                "month": "2026-08-01",
                "available_median": null,
                "actual": null,
                "normative_avg": null
            },
            {
                "month": "2026-09-01",
                "available_median": null,
                "actual": null,
                "normative_avg": null
            },
            {
                "month": "2026-10-01",
                "available_median": 8,
                "actual": 4,
                "normative_avg": 16
            }
        ],
        "unit": "т"
    }
}

6.11.3. Первая дата данных
text
GET /analytics/stock-dynamics/bounds
Права: любой авторизованный пользователь.

Query: `product_code` (обязательный), `stock_product_codes`, `warehouse_code`, `warehouse_codes`, `department_id`, `client_id`, `client_ids`. Первая дата остатка и отгрузки ищется по `stock_product_codes`, первая дата норматива — только по `product_code`.

Эндпоинт остаётся: `earliest_date` — минимум из начала действия норматива, первой даты снимка остатка и первой даты отгрузки с теми же правилами фильтров, что у 6.11.1. Если данных нет — `null`. Страница `/analytics` его не вызывает: для гранулярности «месяц» период по умолчанию — последние 12 месяцев (`today − 12 months` … сегодня), без «всего времени».

json
{
    "status": "success",
    "data": {"earliest_date": "2024-03-01"}
}

6.11.4. Клиенты и склады для чекбоксов
text
GET /analytics/filters
Права: любой авторизованный пользователь.

Query: `product_code` (необязательный), `stock_product_codes` (необязательный). Без обоих суммы по всем артикулам. `stock_product_codes` ограничивает отгрузки этими артикулами и не дополняется `product_code`; пустой список возвращает пустые `clients` и `warehouses`. Если передан только `product_code`, суммы по нему.

Окно — шесть календарных месяцев, включая текущий, с первого числа первого месяца по сегодня (UTC). Те же границы, что у сводки 6.11.2. Удалённые отгрузки не входят. Вес переводится в килограммы (`кг` как есть, `т × 1000`, `шт × products.weight_kg`) и округляется до 2 знаков. Сортировка по сумме по убыванию, при равенстве — по названию.

Клиент — неудалённая строка `clients`, у которой в окне есть отгрузка. Склад — активный неудалённый `objects` типа `warehouse`, чей `loading_point` совпал с отгрузкой. Отгрузка без такого склада в список складов не входит, в сумму клиента входит.

json
{
    "status": "success",
    "data": {
        "clients": [
            {
                "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                "name": "ООО Ромашка",
                "shipment_kg": 6000.0
            }
        ],
        "warehouses": [
            {
                "code": 2001,
                "name": "Склад Ростов",
                "shipment_kg": 7000.0
            }
        ],
        "unit": "кг"
    }
}

6.11.5. Аналитика по клиенту
text
GET /analytics/clients/{client_id}
Права: любой авторизованный пользователь.

Неизвестный или удалённый клиент — `404 NOT_FOUND`. `date_from` позже `date_to` — `400 VALIDATION_ERROR`. Некорректный код в списке — `400 VALIDATION_ERROR` («Некорректный warehouse_codes» или «Некорректный product_codes»).

Query:

Параметр	Тип	Обязательный	Описание
date_from	date	да	Начало периода графика, включительно
date_to	date	да	Конец периода графика, включительно
granularity	string	нет	`month` (по умолчанию), `week` или `day`. Те же бакеты, что у 6.11.1
include_related	boolean	нет	По умолчанию `true`. Родственники входят в среднемесячную артикула и среза
member_ids	uuid[]	нет	Участники группы, чьи норматив и отгрузки входят в расчёт. Нет параметра — все. Пустое значение — ни одного участника. Карточка самой группы входит всегда. Чужой id игнорируется
warehouse_codes	integer[]	нет	Склады графика и среза. Нет параметра — все, включая пункты без склада. Пустое значение — ни одного
product_codes	integer[]	нет	Артикулы графика и среза. Нет параметра — все. Пустое значение — ни одного

Списки передаются повторением параметра. Пустой выбор — параметр без значения (`product_codes=`).

Ответ не зависит от галочек в таблицах: `warehouses`, `products` и `unmatched` всегда полные для выбранных карточек. `warehouse_codes` и `product_codes` режут только `chart` и `slice`. Пустой список обнуляет график и срез (`normative` и `actual` — `null`, у среза норматив `0`, среднемесячная и период `null`, `outside_normative` = false), таблицы остаются.

Для группы и участника `members` — все неудалённые участники (`id`, `client_code`, `name`), независимо от `member_ids`. `member_names` — те же имена. `member_ids` сужает корзину: в норматив, отгрузки, график, срез и таблицы входят карточка группы и отмеченные участники.

Норматив — тонны, три знака. Коммерческая строка действует с `normatives.valid_from` по `expiry_date`. Строка Excel — с `production_requests.valid_from` по `expiry_date`, только `status = active` и партия не удалена. Удалённые строки не входят. «Норматив сейчас» — сумма строк, у которых начало ≤ сегодня ≤ `expiry_date`. На графике строка входит в бакет, если пересекает хотя бы один его день. Месяц отдаёт этот уровень. Неделя делит его на 4, день — на 28. Бакет без строки — `null`.

Реализация — сумма `actual_shipments` клиента. Удалённые строки не входят. Склад — активный неудалённый `objects` типа `warehouse` с тем же `loading_point`. Пункт без такого склада в строки складов не входит. Килограммы: `кг` как есть, `т × 1000`, `шт × products.weight_kg` (штуки без веса дают 0). На графике сумма бакета в тоннах, без накопления. Интервал без отгрузок — `null`.

Среднемесячная — то же окно, что у `POST /requests/calculate-optimal`: предыдущие 6 календарных месяцев, текущий не входит. Среднее с первого месяца, где сумма ≥ 1 кг; нулевые месяцы после него входят в делитель. Результат переводится в тонны и округляется до трёх знаков. Если после округления выходит 0 или такого месяца нет — `null`.

Покрытие — `normative_tons / avg_monthly_tons`, один знак, `ROUND_HALF_UP`. Нет среднемесячной — `null`. `outside_normative` — норматив сейчас равен 0, и при этом есть среднемесячная или реализация за период графика.

Строка склада или артикула есть, если у клиента по ней есть норматив, действующий сегодня или пересекающий `date_from`…`date_to`, либо отгрузка в окне среднемесячной или в периоде графика.

Строка склада суммирует все артикулы клиента на этом складе. `include_related` её не меняет. Среднемесячная и «за период» — только отгрузки, сопоставленные с этим складом.

Строка артикула: норматив — сумма действующих строк клиента по всем складам. Среднемесячная — только сопоставленные отгрузки. При `include_related = true` в неё добавляются сопоставленные отгрузки родственников (`load_related_by_codes`: предки по `parent_code`, потомки по `children_code`), каждый код один раз. Норматив родственника в строку не входит. «За период» — отгрузки самого артикула, включая пункты без склада, без родственников. `related` перечисляет родственников и их собственную среднемесячную по сопоставленным складам; список есть и при выключенном флаге.

`unmatched` — пункты, не совпавшие с активным складом, у которых есть среднемесячная или реализация за период. Норматив такого пункта всегда 0.

Срез. Норматив — действующие строки отмеченных артикулов на отмеченных складах, без расширения на родственников. Реализация за период — отгрузки отмеченных артикулов за `date_from`…`date_to`; пункты без склада входят, только если `warehouse_codes` не передан. Среднемесячная считается по тому же составу складов. Если `product_codes` задан и `include_related = true`, в делитель добавляются родственники отмеченных кодов. Если список артикулов не передан, флаг делитель не расширяет: в сумму уже входят все артикулы клиента. График родственниками не расширяется никогда.

json
{
    "status": "success",
    "data": {
        "client_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "client_name": "ООО Ромашка",
        "department_name": "Коммерческий отдел",
        "is_system": false,
        "chart": {
            "dates": ["2026-06-01", "2026-07-01"],
            "normative": [2.4, 2.4],
            "actual": [6.0, null],
            "unit": "т"
        },
        "slice": {
            "normative_tons": 2.4,
            "avg_monthly_tons": 1.2,
            "period_tons": 6.0,
            "coverage_months": 2.0,
            "outside_normative": false
        },
        "warehouses": [
            {
                "code": 2001,
                "name": "Склад Ростов",
                "normative_tons": 2.4,
                "avg_monthly_tons": 1.2,
                "period_tons": 6.0,
                "coverage_months": 2.0,
                "outside_normative": false
            }
        ],
        "products": [
            {
                "code": 10001,
                "name": "Подшипник",
                "normative_tons": 2.4,
                "avg_monthly_tons": 1.2,
                "period_tons": 6.0,
                "coverage_months": 2.0,
                "outside_normative": false,
                "related": [
                    {
                        "code": 10002,
                        "name": "Подшипник старый",
                        "avg_monthly_tons": 0.4
                    }
                ]
            }
        ],
        "unmatched": [
            {
                "loading_point": "Z711",
                "avg_monthly_tons": 0.2,
                "period_tons": 1.0,
                "coverage_months": 0.0,
                "outside_normative": true
            }
        ]
    }
}

7. НОРМАТИВЫ
7.1. Получить текущие нормативы
text
GET /normatives
Headers:

text
Authorization: Bearer <token>
Query параметры:

Параметр	Тип	Описание
warehouse_code	integer	Склад
product_code	integer	Артикул
client_name	string	Клиент (частичное совпадение)
category	string	A/B/C
department_id	uuid	Подразделение инициатора запроса или загрузившего Excel-партию
search	string	Поиск по коду или названию продукта
source	string	`all` (по умолчанию) или `requests`. `requests` — только коммерческие строки, `production_request_item_id IS NULL`. Строки Excel-партий не входят
page	integer	Страница
limit	integer	Записей на страницу
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "dddddddd-dddd-dddd-dddd-dddddddddddd",
            "product_code": 10001,
            "product_name": "Подшипник 6204ZZ",
            "category": "A",
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "quantity": 1000,
            "unit": "шт",
            "client_name": "ООО 'Ромашка'",
            "department_id": "66111111-1111-1111-1111-111111111111",
            "department_name": "Коммерческий отдел",
            "expiry_date": "2026-12-31",
            "created_at": "2026-08-18T10:00:00Z"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 10
    }
}
7.2. Получить нормативы на дату
text
GET /normatives/on-date
Headers:

text
Authorization: Bearer <token>
Query параметры:

Параметр	Тип	Обязательный	Описание
date	date	✅	Дата среза
warehouse_code	integer	❌	Склад
product_code	integer	❌	Артикул
department_id	uuid	❌	Подразделение инициатора запроса или загрузившего Excel-партию
search	string	❌	Поиск по коду или названию продукта
source	string	❌	`all` (по умолчанию) или `requests`. Смысл тот же, что у `GET /normatives`
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "product_code": 10001,
            "product_name": "Подшипник 6204ZZ",
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "total_quantity": 1000,
            "unit": "шт",
            "details": [
                {
                    "client_name": "ООО 'Ромашка'",
                    "quantity": 1000,
                    "expiry_date": "2026-12-31",
                    "department_id": "66111111-1111-1111-1111-111111111111",
                    "department_name": "Коммерческий отдел",
                    "request_id": "88888888-8888-8888-8888-888888888888",
                    "author_name": "Иванов Иван"
                }
            ]
        }
    ]
}
7.3. Выгрузить нормативы в Excel
text
GET /normatives/export
Headers:

text
Authorization: Bearer <token>
Query параметры: те же, что у `GET /normatives/on-date`, плюс опциональные `category` (A/B/C) и `client_name`.
Response (200): файл `.xlsx` (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`), имя `normatives_export_YYYY-MM-DD.xlsx` по дате среза. Лист «Нормативы», колонки: Артикул (целое), Название, Склад, Запрос (`№` + первые 8 символов UUID либо пусто), Автор, Количество (число), Ед., Срок действия (дата `DD.MM.YYYY`), Клиент, Подразделение. Учитываются дата среза и фильтры страницы.
7.4. Расчет норматива (формула)
text
GET /normatives/calculate
Headers:

text
Authorization: Bearer <token>
Query параметры:

Параметр	Тип	Обязательный	Описание
product_code	integer	✅	Артикул
warehouse_code	integer	✅	Склад
Response (200):

json
{
    "status": "success",
    "data": {
        "product_code": 10001,
        "product_name": "Подшипник 6204ZZ",
        "category": "A",
        "warehouse_code": 2001,
        "warehouse_name": "Склад Ростов",
        "monthly_consumption": 1000,
        "distance_factor": 1,
        "category_factor": 1,
        "calculated_normative": 1000,
        "unit": "шт"
    }
}
7.5. Получить цепочку родственных артикулов
text
GET /products/{product_code}/related
Headers:

text
Authorization: Bearer <token>
Response (200):

json
{
    "status": "success",
    "data": {
        "product_code": 10001,
        "product_name": "Подшипник 6204ZZ",
        "related_products": [
            {
                "code": 10101,
                "name": "Подшипник 6204ZZ (новая этикетка)",
                "relation": "child",
                "is_active": true
            },
            {
                "code": 99001,
                "name": "Подшипник 6204ZZ (старая этикетка)",
                "relation": "parent",
                "is_active": false
            }
        ]
    }
}
8. СПРАВОЧНИКИ

Управление номенклатурой (Этап 7.1) — **product_managers**: `pp`, `economist`, `logistics`, `admin`:

| Метод | Эндпоинт | Описание | Права |
|-------|----------|----------|-------|
| GET | `/references/products` | Список продуктов | все авторизованные |
| GET | `/references/products/{code}` | Карточка продукта | все авторизованные |
| GET | `/references/products/export` | Выгрузить продукты в Excel | все авторизованные |
| GET | `/references/products/template` | Скачать Excel-шаблон | product_managers |
| POST | `/references/products/upload` | Загрузить продукты из Excel | product_managers |
| GET | `/references/products/{code}/edit` | Получить продукт для редактирования | product_managers |
| PUT | `/references/products/{code}` | Обновить продукт | product_managers |
| DELETE | `/references/products/{code}` | Удалить продукт | product_managers |

Управление объектами (Этап 7.2) — **L+A** (`logistics`, `admin`):

| Метод | Эндпоинт | Описание | Права |
|-------|----------|----------|-------|
| GET | `/references/objects` | Список объектов | все авторизованные |
| GET | `/references/objects/{code}` | Карточка объекта | все авторизованные |
| POST | `/references/objects` | Создать объект | L+A |
| GET | `/references/objects/{code}/edit` | Получить объект для редактирования | L+A |
| PUT | `/references/objects/{code}` | Обновить объект | L+A |
| DELETE | `/references/objects/{code}` | Удалить объект | L+A |

Просмотр списков и карточек продуктов/объектов доступен всем авторизованным ролям, включая `commercial` и `guest`.

Справочник клиентов (подробности и сценарии — `docs/CLIENTS_SPEC.MD`):

| Метод | Эндпоинт | Описание | Права |
|-------|----------|----------|-------|
| GET | `/references/clients` | Список с поиском | любой авторизованный |
| GET | `/references/clients/{id}` | Карточка | любой авторизованный |
| POST | `/references/clients` | Создать | все, кроме `guest` (`commercial`, `pp`, `economist`, `logistics`, `admin`) |
| PUT | `/references/clients/{id}` | Обновить | все, кроме `guest` |
| PUT | `/references/clients/{id}/members` | Состав группы. Тело: `member_ids` | все, кроме `guest` |
| DELETE | `/references/clients/{id}` | Soft delete | `logistics`, `admin` |
| GET | `/references/clients/template` | Шаблон Excel | `logistics`, `economist` |
| POST | `/references/clients/preview` | Предпросмотр Excel | `logistics`, `economist` |
| POST | `/references/clients/upload` | Загрузка Excel | `logistics`, `economist` |
| GET | `/references/clients/export` | Выгрузка Excel | `logistics`, `economist`, `admin` |

8.1. Получить список продуктов
text
GET /references/products
Headers:

text
Authorization: Bearer <token>
Query параметры:

Параметр	Тип	Описание
search	string	Поиск по коду или названию
gtin	string	Поиск по GTIN (ILIKE, частичное совпадение)
category	string	A/B/C
is_active	boolean	Только активные
include_analogs	boolean	Если true — к найденным продуктам добавить активные аналоги по цепочке parent_code/children_code
page	integer	Страница
limit	integer	Записей на страницу
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "code": 10001,
            "name": "Подшипник 6204ZZ",
            "category": "A",
            "plant_id": 1001,
            "plant_name": "Завод Московский",
            "weight_kg": 0.250,
            "pallet_qty": 48,
            "monthly_consumption": 1000,
            "is_active": true,
            "is_analog": false,
            "gtin": "4601234567890",
            "mark_control": false,
            "last_modified_at": "2026-08-20T12:00:00Z"
        },
        {
            "code": 10101,
            "name": "Подшипник 6204ZZ (новая этикетка)",
            "category": "A",
            "plant_id": 1001,
            "plant_name": "Завод Московский",
            "weight_kg": 0.250,
            "monthly_consumption": 800,
            "is_active": true,
            "is_analog": true,
            "gtin": "4601234567890",
            "mark_control": false,
            "last_modified_at": "2026-08-20T12:00:00Z"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 500
    }
}

`include_analogs=true`: в `data` сначала идут продукты, совпавшие с поиском
(`is_analog: false`), затем активные аналоги по всей связанной цепочке
`parent_code`/`children_code` (`is_analog: true`). Неактивные аналоги не
возвращаются. Продукт, который сам совпал с поиском, не дублируется как аналог.
`meta.total` считает только совпадения поиска (без раздувания аналогами).

Особый случай точного поиска по числовому коду: при сочетании
`is_active=true&include_analogs=true` найденный неактивный товар сохраняется в
ответе как `is_active: false, is_analog: false` и служит начальной точкой поиска
замен. Благодаря этому запрос по выведенному из ассортимента артикулу возвращает
сам артикул и его активные аналоги. Выбирать неактивный товар клиент не должен.

8.1.1. Получить продукт по коду
text
GET /references/products/{code}
Права: все авторизованные. 404, если продукт не найден или удалён.

Response (200): тот же объект, что GET `/references/products/{code}/edit` (`ProductDetail`).
8.2. Получить список объектов (склады/заводы)
text
GET /references/objects
Headers:

text
Authorization: Bearer <token>
Query параметры:

Параметр	Тип	Описание
type	string	plant / warehouse
city	string	Город (частичное совпадение, ILIKE)
is_active	boolean	Только активные
page	integer	Страница (по умолчанию 1)
limit	integer	Записей на страницу (по умолчанию 50, максимум 200)
Response (200):

json
{
    "status": "success",
    "data": [
        {
            "code": 1001,
            "name": "Завод Московский",
            "city": "Москва",
            "region": "Московская область",
            "address": null,
            "type": "plant",
            "erp_plant_code": 2401,
            "erp_warehouse_code": null,
            "loading_point": null,
            "is_active": true,
            "long_distance": false,
            "last_modified_at": "2026-08-20T12:00:00Z"
        },
        {
            "code": 2001,
            "name": "Склад Ростов",
            "city": "Ростов-на-Дону",
            "region": "Ростовская область",
            "address": null,
            "type": "warehouse",
            "erp_plant_code": null,
            "erp_warehouse_code": "F005",
            "loading_point": "2R05",
            "is_active": true,
            "long_distance": false,
            "last_modified_at": "2026-08-18T09:00:00Z"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 15
    }
}

8.2.1. Получить объект по коду
text
GET /references/objects/{code}
Права: все авторизованные. 404, если объект не найден или удалён.

Response (200): объект списка (`ObjectListItem`). Для полного набора полей редактирования — GET `/references/objects/{code}/edit` (**L+A**).
8.3. Получить список пользователей
text
GET /references/users
Headers:

text
Authorization: Bearer <token>
Права: любой авторизованный, кроме `guest` (403).

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "11111111-1111-1111-1111-111111111111",
            "username": "ivanov",
            "email": "ivanov@company.ru",
            "full_name": "Иванов Иван",
            "role": "commercial",
            "department": "Коммерческий отдел",
            "department_id": "66111111-1111-1111-1111-111111111111",
            "is_active": true
        }
    ]
}
8.4. Получить список подразделений
text
GET /references/departments
Headers:

text
Authorization: Bearer <token>
Права: все авторизованные.

Query параметры: `is_active` (boolean, по умолчанию true), `has_normatives` (boolean, по умолчанию false).

`has_normatives=true` оставляет подразделения, у которых есть или когда-либо были нормативы: `SELECT DISTINCT clients.department_id FROM normatives JOIN clients ON normatives.client_id = clients.id WHERE clients.department_id IS NOT NULL`. Истёкшие и удалённые нормативы учитываются. `is_active` при этом по-прежнему применяется.

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "66111111-1111-1111-1111-111111111111",
            "name": "Коммерческий отдел",
            "is_active": true
        }
    ]
}
8.5. Скачать Excel-шаблон продуктов
text
GET /references/products/template
Headers:

text
Authorization: Bearer <token>
Права: **product_managers** (`pp`, `economist`, `logistics`, `admin`)

Response (200): файл application/vnd.openxmlformats-officedocument.spreadsheetml.sheet

Колонки шаблона: code, name, status, children_code, parent_code, category, mark_control, gtin, plant_id, weight_kg, pallet_qty

8.5.1. Выгрузить продукты в Excel
text
GET /references/products/export
Headers:

text
Authorization: Bearer <token>
Права: все авторизованные

Query параметры те же, что у списка (`search`, `gtin`, `category`, `is_active`). Пагинация не применяется — выгружаются все совпадения.

Response (200): файл `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
`Content-Disposition: attachment; filename="products_export_YYYY-MM-DD.xlsx"`

Колонки: code, name, category, weight_kg, pallet_qty, gtin, is_active, parent_code, children_code, plant_id, second_plant_id, third_plant_id, mark_control, last_modified_at, last_modified_by

8.6. Загрузить продукты из Excel
text
POST /references/products/upload
Headers:

text
Authorization: Bearer <token>
Content-Type: multipart/form-data
Права: **product_managers** (`pp`, `economist`, `logistics`, `admin`)

Form-data: file — .xlsx или .xls

Правила ячеек:
- status: «Активный» → is_active=true, пустая → false
- mark_control: «да» → true, «нет» → false
- gtin: пусто или ровно 13 цифр; **не уникален** (родитель и потомок могут иметь один GTIN)
- parent_code / children_code: целые или пусто; **не проверяются** на наличие в БД (ссылка сохраняется как есть)
- обязательные при создании: `code` (уникальный PK), `name` (не пустой), `category` (A/B/C); `plant_id` и `weight_kg` нужны новым строкам из‑за NOT NULL в таблице
- `pallet_qty`: целое ≥ 1 или пусто (поддонная норма)
- по code: существующая запись обновляется, иначе создаётся

Response (200):

json
{
    "status": "success",
    "data": {
        "created": 2,
        "updated": 3,
        "errors": 1,
        "message": "Загружено 5, ошибок 1",
        "error_details": [
            {"row": 4, "message": "GTIN должен содержать 13 цифр"}
        ]
    }
}
8.6.1. Поддонные нормы (массовое обновление)
text
GET /references/products/pallet-norms/template
POST /references/products/pallet-norms/preview
POST /references/products/pallet-norms/upload
Права: **product_managers** (`pp`, `economist`, `logistics`, `admin`)

Шаблон `.xlsx`: колонки «Артикул», «Количество штук на поддоне». Новые продукты не создаются — обновляются только существующие артикулы. Повтор артикула: действует последнее значение.

`preview` не пишет в БД. Ответ:
json
{
    "status": "success",
    "data": {
        "file_rows": 10,
        "matched": 8,
        "unmatched": 2,
        "errors": 0,
        "message": "В вашем файле 10 записей, найдены позиции для 8 записей, они будут обновлены",
        "error_details": []
    }
}

`upload` применяет matched-строки и возвращает `updated`, `unmatched`, `errors`.
8.7. Получить продукт для редактирования
text
GET /references/products/{code}/edit
Headers:

text
Authorization: Bearer <token>
Права: **product_managers** (`pp`, `economist`, `logistics`, `admin`)

Response (200):

json
{
    "status": "success",
    "data": {
        "code": 10001,
        "name": "Подшипник 6204ZZ",
        "description": null,
        "category": "A",
        "plant_id": 1001,
        "plant_name": "Завод Московский",
        "second_plant_id": null,
        "third_plant_id": null,
        "weight_kg": 0.25,
        "pallet_qty": 48,
        "monthly_consumption": 1000,
        "is_active": true,
        "parent_code": null,
        "children_code": 10004,
        "gtin": "4601234567890",
        "mark_control": false,
        "last_modified_by": {
            "id": "22222222-2222-2222-2222-222222222222",
            "full_name": "Петров Петр"
        },
        "last_modified_at": "2026-08-20T12:00:00Z"
    }
}
8.8. Обновить продукт
text
PUT /references/products/{code}
Headers:

text
Authorization: Bearer <token>
Права: **product_managers** (`pp`, `economist`, `logistics`, `admin`)

Поле code не изменяется. Тело:

json
{
    "name": "Подшипник 6204ZZ",
    "description": null,
    "category": "A",
    "is_active": true,
    "weight_kg": 0.25,
    "pallet_qty": 48,
    "monthly_consumption": 1000,
    "gtin": "4601234567890",
    "mark_control": false,
    "plant_id": 1001,
    "second_plant_id": null,
    "third_plant_id": null,
    "parent_code": null,
    "children_code": 10004
}
Валидация: категория A/B/C, вес > 0, GTIN пусто или ровно 13 цифр (дубликаты разрешены), parent_code/children_code не проверяются на существование.

Response (200): тот же объект, что GET .../edit. last_modified_by/at обновляются.

8.9. Удалить продукт
text
DELETE /references/products/{code}
Headers:

text
Authorization: Bearer <token>
Права: **product_managers** (`pp`, `economist`, `logistics`, `admin`)

Soft delete (deleted_at). Если есть связанные записи в normatives, request_items или available_balances — 409:

json
{
    "status": "error",
    "error": {
        "code": "HAS_RELATIONS",
        "message": "Нельзя удалить продукт: есть связанные нормативы, позиции запросов или остатки"
    }
}
Response (200):

json
{
    "status": "success",
    "message": "Продукт удален"
}
8.10. Создать объект
text
POST /references/objects
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`)

Тело:

json
{
    "code": 3001,
    "name": "Склад Тестовый",
    "city": "Москва",
    "region": null,
    "address": null,
    "type": "warehouse",
    "erp_warehouse_code": "T001",
    "loading_point": "2T01",
    "is_active": true,
    "long_distance": false
}
Правила:
- `code` — целое число > 0, уникален (иначе 409 ALREADY_EXISTS)
- `name`, `city` — не пустые
- `type` — `plant` или `warehouse`
- для `plant`: `erp_plant_code` обязателен, 4 цифры (1000-9999)
- для `warehouse`: `erp_warehouse_code` обязателен, 4 символа (буквы/цифры)
- `erp_plant_code`, `erp_warehouse_code` и `loading_point` можно заполнять для **любого** типа объекта
- `loading_point` — опционально, если заполнен: 4 символа (буквы/цифры); уникален среди неудалённых объектов (иначе 409 CONFLICT «Пункт отгрузки уже используется»). Пустые значения могут повторяться
- `erp_plant_code` и `erp_warehouse_code` **не** уникальны: одинаковые коды ERP можно задать нескольким объектам
- `is_active` по умолчанию true
- `long_distance` — признак удалённого склада (по умолчанию false). Имеет смысл только для `type = warehouse`; для `plant` всегда сохраняется false
- невалидные ERP-поля → 400 VALIDATION_ERROR
- `last_modified_by` / `last_modified_at` заполняются автоматически

Response (200): тот же объект, что GET .../edit.

8.11. Получить объект для редактирования
text
GET /references/objects/{code}/edit
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`)

Response (200):

json
{
    "status": "success",
    "data": {
        "code": 3001,
        "name": "Склад Тестовый",
        "city": "Москва",
        "region": null,
        "address": null,
        "type": "warehouse",
        "erp_plant_code": null,
        "erp_warehouse_code": "T001",
        "loading_point": "2T01",
        "is_active": true,
        "long_distance": false,
        "last_modified_by": {
            "id": "44444444-4444-4444-4444-444444444444",
            "full_name": "Кузнецов Кузьма"
        },
        "last_modified_at": "2026-08-20T12:00:00Z"
    }
}
8.12. Обновить объект
text
PUT /references/objects/{code}
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`)

Поле `code` не изменяется. Переданные поля обновляются; непереданные сохраняют текущие значения.

json
{
    "name": "Склад Тестовый (обновлён)",
    "city": "Санкт-Петербург",
    "region": "Санкт-Петербург",
    "address": null,
    "type": "warehouse",
    "erp_warehouse_code": "T009",
    "loading_point": "2T09",
    "is_active": true,
    "long_distance": true
}
Валидация: name/city не пустые, type = plant|warehouse, те же правила ERP что при создании. ERP-коды можно менять.

Response (200): тот же объект, что GET .../edit. last_modified_by/at обновляются.

8.13. Удалить объект
text
DELETE /references/objects/{code}
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`)

Soft delete (deleted_at). Если есть связанные записи в products (plant_id / second_plant_id / third_plant_id), request_items, normatives или available_balances — 409:

json
{
    "status": "error",
    "error": {
        "code": "HAS_RELATIONS",
        "message": "Нельзя удалить объект: есть связанные продукты, позиции запросов, нормативы или остатки"
    }
}
Response (200):

json
{
    "status": "success",
    "message": "Объект удален"
}
9. АДМИНИСТРИРОВАНИЕ ПОЛЬЗОВАТЕЛЕЙ

Управление учётными записями и подразделениями — роли `logistics` и `admin`. `admin` добавляется в те же `require_roles`, где уже есть `logistics`: отдельной матрицы прав нет, согласование ПП и экономиста администратору не передаётся. Журнал действий — только `admin`.

| Метод | Эндпоинт | Описание | Права |
|-------|----------|----------|-------|
| GET | `/admin/users` | Список пользователей (с фильтрами) | `logistics`, `admin` |
| POST | `/admin/users` | Создать пользователя | `logistics`, `admin` |
| GET | `/admin/users/{id}` | Получить пользователя для редактирования | `logistics`, `admin` |
| PUT | `/admin/users/{id}` | Обновить пользователя | `logistics`, `admin` |
| DELETE | `/admin/users/{id}` | Удалить пользователя (soft delete) | `logistics`, `admin` |
| POST | `/admin/users/{id}/reset-password` | Сбросить пароль | `logistics`, `admin` |
| GET | `/admin/departments` | Список подразделений | `logistics`, `admin` |
| POST | `/admin/departments` | Создать подразделение | `logistics`, `admin` |
| PUT | `/admin/departments/{id}` | Переименовать подразделение | `logistics`, `admin` |
| DELETE | `/admin/departments/{id}` | Удалить подразделение (soft delete) | `logistics`, `admin` |
| GET | `/admin/audit` | Журнал действий | `admin` |
| GET | `/params` | Текущие коэффициенты и настройки | все авторизованные |
| GET | `/admin/params` | Текущие коэффициенты (админ) | `logistics`, `admin` |
| PUT | `/admin/params` | Обновить коэффициенты и настройки | `logistics`, `admin` |

9.1. Список пользователей
text
GET /admin/users
Headers:

text
Authorization: Bearer <token>
Права: **L+A** (`logistics`, `admin`). Остальные роли — 403 FORBIDDEN.

Query параметры:

Параметр	Тип	Описание
search	string	Поиск по username, email, full_name (ILIKE)
role	string	commercial / pp / economist / logistics / guest
department_id	uuid	Подразделение
is_active	boolean	Фильтр по `is_active` (среди неудалённых, если `deleted` не true)
deleted	boolean	Если true — только мягко удалённые (`deleted_at` задан). По умолчанию удалённые скрыты
page	integer	Страница (по умолчанию 1)
limit	integer	Записей на страницу (по умолчанию 50)

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "11111111-1111-1111-1111-111111111111",
            "username": "ivanov",
            "email": "ivanov@company.ru",
            "full_name": "Иванов Иван",
            "role": "commercial",
            "department_id": "66111111-1111-1111-1111-111111111111",
            "department_name": "Коммерческий отдел",
            "is_active": true,
            "created_at": "2026-08-18T09:00:00Z",
            "deleted_at": null
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 5
    }
}
9.2. Создать пользователя
text
POST /admin/users
Права: **L+A** (`logistics`, `admin`).

Request:

json
{
    "username": "sidorova",
    "email": "sidorova@company.ru",
    "full_name": "Сидорова Анна",
    "role": "commercial",
    "department_id": "66111111-1111-1111-1111-111111111111",
    "password": "Abc@1234"
}
Правила:
- `username` и `email` уникальны (иначе 409 ALREADY_EXISTS)
- пароль хешируется bcrypt, в ответе не возвращается
- пароль: минимум 8 символов, заглавная и строчная буквы, цифра и специальный символ (иначе 422)
- `role` ∈ commercial / pp / economist / logistics / admin / guest. Роль `admin` может назначить только администратор (иначе 403 FORBIDDEN)
- `department_id` опционален; если задан — подразделение должно существовать
- денормализованное поле `users.department` заполняется именем подразделения

Response (201): объект пользователя (как в 9.1), без пароля.

9.3. Получить пользователя
text
GET /admin/users/{id}
Права: **L+A** (`logistics`, `admin`). 404, если пользователь не найден.

Response (200): тот же объект, что в списке.

9.4. Обновить пользователя
text
PUT /admin/users/{id}
Права: **L+A** (`logistics`, `admin`). Поле `username` не изменяется.

Request:

json
{
    "email": "sidorova@company.ru",
    "full_name": "Сидорова Анна Петровна",
    "role": "pp",
    "department_id": "66222222-2222-2222-2222-222222222222",
    "is_active": true
}
Правила:
- `email` уникален среди других пользователей (иначе 409)
- нельзя сменить роль последнего активного логиста на другую (400 LAST_LOGISTICS)
- нельзя деактивировать последнего активного логиста (400 LAST_LOGISTICS)
- логист не может изменить пользователя с ролью `admin` и не может назначить роль `admin` (403 FORBIDDEN)
- нельзя сменить роль или деактивировать последнего активного администратора (400 LAST_ADMIN)
- обновление удалённого пользователя — 400

Response (200): обновлённый пользователь.

9.5. Удалить пользователя
text
DELETE /admin/users/{id}
Права: **L+A** (`logistics`, `admin`). Soft delete: `deleted_at = NOW()`.

Проверки:
- нельзя удалить себя (400 CANNOT_DELETE_SELF)
- нельзя удалить последнего активного логиста (400 LAST_LOGISTICS)
- логист не может удалить администратора (403 FORBIDDEN)
- нельзя удалить последнего активного администратора (400 LAST_ADMIN)
- повторное удаление — 404

Response (200):

json
{
    "status": "success",
    "message": "Пользователь удален"
}
9.6. Сбросить пароль
text
POST /admin/users/{id}/reset-password
Права: **L+A** (`logistics`, `admin`).

Генерирует новый пароль из 8 символов, соответствующий политике сложности (заглавная и строчная буквы, цифра, специальный символ), хеширует и сохраняет. Действующие сессии пользователя отзываются. Новый пароль возвращается **один раз**.

Response (200):

json
{
    "status": "success",
    "data": {
        "new_password": "Abc@1234"
    }
}
Errors: 404 — пользователь не найден; 400 — пользователь удалён; 403 — логист сбрасывает пароль администратора.

9.7. Список подразделений
text
GET /admin/departments
Права: **L+A** (`logistics`, `admin`). Используется на странице подразделений и в выпадающем списке при создании/редактировании пользователя.

Возвращаются все неудалённые подразделения (включая неактивные), с количеством назначенных неудалённых пользователей.

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "66111111-1111-1111-1111-111111111111",
            "name": "Коммерческий отдел",
            "is_active": true,
            "users_count": 3
        }
    ]
}
9.8. Создать подразделение
text
POST /admin/departments
Права: **L+A** (`logistics`, `admin`).

Request:

json
{
    "name": "Отдел логистики"
}
Правила:
- `name` обрезается по краям, не может быть пустым
- название уникально среди неудалённых подразделений (иначе 409 ALREADY_EXISTS)
- `is_active` всегда true при создании

Response (201): объект подразделения (как в 9.7).

9.9. Переименовать подразделение
text
PUT /admin/departments/{id}
Права: **L+A** (`logistics`, `admin`). 404, если подразделение не найдено или удалено.

Request:

json
{
    "name": "Коммерческий блок"
}
Правила:
- название уникально среди других неудалённых (иначе 409 ALREADY_EXISTS)
- денормализованное поле `users.department` обновляется у всех пользователей с этим `department_id`

Response (200): обновлённое подразделение.

9.10. Удалить подразделение
text
DELETE /admin/departments/{id}
Права: **L+A** (`logistics`, `admin`). Soft delete: `deleted_at = NOW()`.

Проверки:
- нельзя удалить, если есть неудалённые пользователи с этим `department_id` (409 HAS_RELATIONS)
- исторические запросы (`requests.department_id`) удаление не блокируют
- повторное удаление — 404

Response (200):

json
{
    "status": "success",
    "message": "Подразделение удалено"
}

9.11. Параметры (коэффициенты)
text
GET /params
GET /admin/params
Права: GET `/params` — все авторизованные; GET/PUT `/admin/params` — `logistics` и `admin`.

Response (200):

json
{
    "status": "success",
    "data": {
        "category_a": 1,
        "category_b": 1.5,
        "category_c": 2,
        "remote_warehouse": 1.5,
        "pallet_multiple": false,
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
        "last_modified_by": {
            "id": "44444444-4444-4444-4444-444444444444",
            "username": "logistics",
            "full_name": "Кузнецов Кузьма"
        },
        "last_modified_at": "2026-09-15T06:00:00Z"
    }
}

PUT /admin/params — тело: `category_a`, `category_b`, `category_c`, `remote_warehouse` (1–3, шаг 0,1), `pallet_multiple` (boolean), `coverage_high_months` и `coverage_low_months` (0,1–36, шаг 0,1, вторая граница строго больше первой), `production_days_a`, `production_days_b`, `production_days_c`, `shipment_ideal_days`, `shipment_normal_days`, `shipment_breach_days`, `collection_ideal_days`, `collection_normal_days`, `collection_breach_days`. Дневные поля обязательны, целые от 1 до 365. Внутри отгрузки и внутри сбора пороги строго растут. При сохранении обновляются `last_modified_by` и `last_modified_at`. Невалидный шаг, диапазон или порядок границ — 422. Потребность на дашборде пересчитывается сразу из новых коэффициентов. Дневные нормы потребность не меняют. При `pallet_multiple = true` новые запросы коммерсанта/логиста принимаются только кратно поддонной норме (округление вверх на создании/правке черновика). Границы покрытия читает окно согласования через `GET /params`. Дневные нормы читают дашборд логиста и очередь сроков.

9.12. Журнал действий
text
GET /admin/audit
Права: только `admin`. Остальные роли, включая `logistics`, — 403 FORBIDDEN.

Query (обязательные `date_from`, `date_to`, формат `YYYY-MM-DD`, границы включительно, UTC):

`user_id`, `event_type`, `entity_type` — необязательные точные фильтры. `request_number` — необязательный номер запроса: первые символы UUID (как на карточке, обычно 8), с `№` или без. События без этого запроса в выборку не входят. `page` (с 1), `limit` (по умолчанию 50, максимум 200).

`entity_label` приходит с бэкенда из `details.label`. Для продукта и объекта `entity_id` пустой, код — в `details.code`.

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "uuid",
            "created_at": "2026-11-10T14:32:05Z",
            "user": {
                "id": "uuid",
                "full_name": "Иванов И.",
                "role": "commercial"
            },
            "event_type": "request_created",
            "entity_type": "request",
            "entity_id": "uuid",
            "entity_label": "Запрос (ООО Ромашка)",
            "details": {}
        }
    ],
    "meta": { "page": 1, "limit": 50, "total": 1234 }
}

10. УПРАВЛЕНИЕ ОСТАТКАМИ
На MVP загрузка остатков выполняется двумя Excel через `POST /logistics/normative/preview` и `POST /logistics/normative/upload` (доступные остатки и перемещения). Эндпоинты `/inventory/*` **не реализованы**.

11. ИНТЕГРАЦИЯ С ТАРИФАМИ (ЗАДЕЛ, НЕ РЕАЛИЗОВАНО)
`GET /tariffs/delivery` в MVP отсутствует. Экономист принимает решение без отображения тарифов.

12. ИСТОРИЯ И АУДИТ
12.1. Получить историю изменений запроса
text
GET /requests/{request_id}/history
Headers:

text
Authorization: Bearer <token>
Одна строка на записанное изменение позиции, включая снятые при возобновлении. `product_code`, `product_name`, `warehouse_code`, `warehouse_name` называют позицию. `field_name`: `quantity_requested`, `quantity_approved`, `rejected`, `withdrawn`. Для `rejected` и `withdrawn` значения 0 и 1. Строка количества есть только если число изменилось. Отказ всего запроса добавляет `rejected` 0 → 1 на каждую позицию, которая ещё не была отказана. `changed_by.role` — роль автора (`pp`, `economist`, `commercial` и остальные).

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "item_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            "product_code": 10001,
            "product_name": "Подшипник 6204ZZ",
            "warehouse_code": 2001,
            "warehouse_name": "Склад Ростов",
            "field_name": "quantity_approved",
            "old_value": 1000,
            "new_value": 800,
            "changed_by": {
                "id": "22222222-2222-2222-2222-222222222222",
                "full_name": "Петров Петр",
                "role": "pp"
            },
            "changed_at": "2026-08-18T09:30:00Z",
            "comment": "Снижаем объем на 20%"
        }
    ]
}
13. ЗАДЕЛ ПОД АГЕНТА ЛОГИСТА
Таблица `events` создана, триггеры пишут события. HTTP-эндпоинты `/agent/events` и `/agent/events/{id}/process` в MVP **не реализованы**.

14. СВОДКА ЭНДПОИНТОВ
14.1. Группировка по функционалу (реализовано)
Группа	Эндпоинты	Количество
Аутентификация	/auth/login, logout, refresh, profile, change-password	5
Запросы	/requests, /requests/{id}, submit, history, expiry-date	7
Согласование (ПП)	/approvals/pp/pending, /approvals/pp/{id}/action	2
Согласование (экономист)	/approvals/economy/pending, /approvals/economy/{id}/action	2
Логистика нормативы	dashboard, upload, sync-info, history, history/dates, export, export-b2b, generate-orders, /{wh}/generate-orders	9
Фактическая реализация	list, template, upload	3
Логистика разовые	list, initiators, clients, export, execute	5
Нормативы	/normatives, on-date, calculate	3
Продукты (related)	/products/{code}/related	1
Справочники продукты	list, export, template, upload, get, edit, put, delete	8
Справочники объекты	list, create, get, edit, put, delete	6
Справочники пользователи	/references/users	1
Справочники подразделения	/references/departments	1
Администрирование	/admin/users, /admin/users/{id}, reset-password, /admin/departments, /admin/audit	11
Партии нормативов	/production-requests, template, upload, dates, delete	5
Дашборд нормативов	/dashboard/summary, normative-trend, exceptions, warehouse-coverage, expiry-calendar	5
Аналитика запасов	/analytics/stock-dynamics, /analytics/stock-dynamics/bounds, /analytics/stock-summary, /analytics/filters, /analytics/clients/{id}	5
ИТОГО реализовано		79
Не реализовано (задел)	/inventory/*, /tariffs/*, /agent/*, /auth/register	—
14.2. Ролевой доступ
Роль	Доступные эндпоинты
guest	Просмотр справочников, нормативов, дашборда нормативов, аналитики запасов, дашборда логистики, снимков остатков и фактической реализации (только чтение)
commercial	Создание запросов (нормативные + разовые), просмотр своих запросов, дашборд нормативов, аналитика запасов, просмотр логистики, снимков остатков и фактической реализации (только чтение)
pp	Согласование (ПП), просмотр всех запросов, CRUD продуктов, Excel-загрузка, просмотр логистики, управление партиями нормативов, дашборд нормативов, аналитика запасов, загрузка фактической реализации
economist	Согласование (экономист), просмотр всех запросов, CRUD продуктов, Excel-загрузка, просмотр логистики, управление партиями нормативов, дашборд нормативов, аналитика запасов, загрузка фактической реализации
logistics	Дашборд нормативов, аналитика запасов, дашборд логиста, формирование заказов, исполнение разовых, выгрузка Excel, выгрузка разнарядок B2B (ZIP), загрузка остатков, CRUD продуктов и объектов, управление партиями нормативов, администрирование пользователей и подразделений (`/admin/*` кроме `/admin/audit`), загрузка фактической реализации
admin	Все эндпоинты роли `logistics`, плюс `GET /admin/audit`. Согласование ПП и экономиста недоступно
15. ПРИМЕР ПОЛНОГО FLOW
15.1. Нормативный запас — полный цикл
text
1. Коммерция: POST /requests → создает черновик (draft)
2. Коммерция: POST /requests/{id}/submit → отправляет на ПП
3. ПП: GET /approvals/pp/pending → видит запрос
4. ПП: POST /approvals/pp/{id}/action (approve) → утверждает
5. Экономист: GET /approvals/economy/pending → видит запрос
6. Экономист: POST /approvals/economy/{id}/action (approve) → утверждает
7. Автоматически: создается запись в normatives (сервис при approve экономиста; в БД также есть триггер)
8. Логист: GET /logistics/normative/dashboard → видит дефицит
9. Логист: POST /logistics/normative/generate-orders → формирует заказы
10. Логист: POST /logistics/normative/export-b2b → выгружает разнарядки B2B (ZIP Excel)
11. Логист: GET /logistics/normative/export → выгружает Excel дашборда
15.2. Разовое перемещение — полный цикл
text
1. Коммерция/Логист: POST /requests → создает разовый запрос (draft)
2. Коммерция/Логист: POST /requests/{id}/submit → отправляет на ПП (статус pp_approved)
3. ПП: GET /approvals/pp/pending → видит запрос
4. ПП: POST /approvals/pp/{id}/action (approve) → утверждает
5. Экономист: GET /approvals/economy/pending → видит запрос
6. Экономист: POST /approvals/economy/{id}/action (approve) → утверждает → статус approved
7. Логист: GET /logistics/one-time/list → видит запрос
8. Логист: POST /logistics/one-time/{id}/execute → отмечает исполненным
15.3. Excel-партия нормативов
text
1. ПП / экономист / логист: GET /production-requests/template → скачивает шаблон
2. POST /production-requests/upload (file, valid_from, valid_to, client_name?) → партия + нормативы
3. GET /normatives и GET /logistics/normative/dashboard → новые нормативы видны с даты valid_from
4. PATCH /production-requests/{id}/dates → меняет период и expiry_date нормативов
5. DELETE /production-requests/{id} → партия и нормативы удалены каскадом
16. ПРОИЗВОДСТВЕННЫЕ ЗАПРОСЫ (ПАРТИИ EXCEL)

Доступ ко всем эндпоинтам: **batch_managers** (`logistics`, `economist`, `pp`, `admin`). Остальные роли — 403.

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| GET | `/production-requests` | Список партий (пагинация) |
| GET | `/production-requests/template` | Excel-шаблон |
| POST | `/production-requests/upload` | Загрузить партию |
| PATCH | `/production-requests/{id}/dates` | Изменить период партии |
| DELETE | `/production-requests/{id}` | Удалить партию каскадом |

Правило дат: `valid_from <= valid_to`. Исторический `valid_from` разрешён (не обязан быть ≥ сегодня).

16.1. Список партий
text
GET /production-requests
Query: `page` (default 1), `limit` (default 50, max 200). Сортировка: `created_at` DESC. Только неудалённые (`deleted_at IS NULL`).

Response (200):

json
{
    "status": "success",
    "data": [
        {
            "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "batch_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            "source": "excel_upload",
            "uploaded_by": {
                "id": "22222222-2222-2222-2222-222222222222",
                "username": "pp",
                "full_name": "Петров Петр",
                "role": "pp",
                "department": "Планирование производства",
                "department_id": "66222222-2222-2222-2222-222222222222"
            },
            "client_name": "ООО 'Ромашка'",
            "valid_from": "2026-08-01",
            "valid_to": "2026-11-01",
            "status": "active",
            "items_count": 2,
            "created_at": "2026-08-25T10:00:00Z"
        }
    ],
    "meta": {
        "page": 1,
        "limit": 50,
        "total": 1
    }
}

16.2. Скачать Excel-шаблон
text
GET /production-requests/template
Response (200): `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
Файл: `production_normatives_template.xlsx`

Колонки шаблона (порядок фиксирован): `Завод ERP`, `Склад ERP`, `Артикул`, `Количество`, `Ед.`, `Клиент`.

16.2.1. Предпросмотр файла партии
text
POST /production-requests/preview
Form-data: `file`. Ответ: `total_rows`, `parse_error_count`, `inactive_products` (`code`, `name`).

16.3. Загрузить партию
text
POST /production-requests/upload
Content-Type: multipart/form-data
Права: **batch_managers** (`logistics`, `economist`, `pp`, `admin`).

Form-data:

Поле	Тип	Обязательное	Описание
file	file	✅	Excel `.xlsx` / `.xls`, максимум 10 МБ
valid_from	date	✅	Начало действия
valid_to	date	✅	Окончание действия
client_name	string	❌	Общий клиент (если в строке Excel клиент пуст)
inactive_policy	string	❌	`active_only` (по умолчанию) или `include_inactive`

Правила файла:
- первые три колонки обязательны и идут в порядке `Завод ERP`, `Склад ERP`, `Артикул`;
- далее обязательны `Количество`, `Ед.`; колонка `Клиент` необязательна;
- склад определяется по паре `objects.erp_plant_code` + `objects.erp_warehouse_code`;
- принимаются активные завод и склад; неактивный товар по умолчанию пропускается;
- клиент строки имеет приоритет над общим `client_name`; общий клиент и клиент в строке необязательны — норматив загружается и без них;
- `POST /production-requests/preview` возвращает список неактивных артикулов в файле;
- `inactive_policy=include_inactive` загружает нормативы и по неактивным артикулам, не включая их обратно в справочник;
- единицы: `шт` / `кг` / `т` (и синонимы Excel);
- количество округляется по единице: `шт` — 2 знака, `кг` — 3, `т` — 6; если после округления получается 0, строка попадает в `error_details`;
- строки независимы: валидные загружаются, невалидные — в `error_details` `{row, message}`.

Если `valid_to < valid_from` — 400 INVALID_DATES. Если файл не Excel / пустой / > 10 МБ — 400 INVALID_FILE. Если все содержательные строки невалидны, партия не создаётся: `production_request` = `null`, ошибки возвращаются.

Response (201):

json
{
    "status": "success",
    "data": {
        "production_request": {
            "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "batch_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            "source": "excel_upload",
            "uploaded_by": {
                "id": "22222222-2222-2222-2222-222222222222",
                "username": "pp",
                "full_name": "Петров Петр",
                "role": "pp"
            },
            "client_name": "ООО 'Ромашка'",
            "valid_from": "2026-08-01",
            "valid_to": "2026-11-01",
            "status": "active",
            "items_count": 2,
            "created_at": "2026-08-25T10:00:00Z",
            "items": [
                {
                    "id": "cccccccc-cccc-cccc-cccc-cccccccccccc",
                    "product_code": 10001,
                    "warehouse_code": 2401005,
                    "quantity": 1000,
                    "unit": "шт",
                    "client_name": "ООО 'Ромашка'",
                    "category": "A"
                }
            ]
        },
        "total_rows": 4,
        "imported_count": 2,
        "error_count": 2,
        "message": "Загружено 2 строк из 4",
        "error_details": [
            {"row": 4, "message": "активный артикул 99999999 не найден"},
            {"row": 5, "message": "Количество: ожидается число"}
        ]
    }
}

Для каждой импортированной строки создаётся активный норматив: `request_id` = NULL, `production_request_item_id` задан, `expiry_date` = `valid_to`.

16.4. Изменить даты партии
text
PATCH /production-requests/{id}/dates
Request:

json
{
    "valid_from": "2026-08-15",
    "valid_to": "2026-12-15"
}

Обновляет `valid_from` / `valid_to` партии и `expiry_date` всех связанных нормативов (= `valid_to`). 404, если партия не найдена. 422, если `valid_to < valid_from`.

Response (200): `ProductionRequestDetail` (как объект `production_request` в 16.3).

16.5. Удалить партию
text
DELETE /production-requests/{id}
Физическое удаление (`session.delete`). Позиции и нормативы снимаются каскадом. 404, если партия не найдена.

Response (200):

json
{
    "status": "success",
    "message": "Партия загрузки удалена"
}

Версия: 1.21
Дата: 24.11.2026
Статус: Утверждена