# DATA_MODEL.md
## Standart Reserve — Модель данных

---

## 1. ОБЩИЕ ПРИНЦИПЫ

### 1.1. Соглашения

| Правило | Описание |
|---------|----------|
| **Первичные ключи** | `INTEGER` для справочников (артикулы, коды объектов), `UUID` для транзакционных таблиц |
| **Временные метки** | `TIMESTAMP WITH TIME ZONE` (храним в UTC) |
| **Мягкое удаление** | Используем `deleted_at TIMESTAMP` вместо физического удаления |
| **Аудит** | История позиций — в `request_item_history`; изменения номенклатуры — в `audit_log` |
| **Индексы** | По всем foreign key и часто фильтруемым полям |
| **Наименования** | snake_case, английские названия |

### 1.2. Обозначения

| Обозначение | Значение |
|-------------|----------|
| `PK` | Первичный ключ |
| `FK` | Внешний ключ |
| `NOT NULL` | Поле обязательно для заполнения |
| `DEFAULT` | Значение по умолчанию |

---

## 2. ER-ДИАГРАММА (MERMAID)
erDiagram
    %% ============================================
    %% СПРАВОЧНИКИ
    %% ============================================

    products {
        int code PK "артикул (целочисленный)"
        text name "наименование"
        text description "описание"
        char category "A/B/C"
        int plant_id FK "основной завод"
        int second_plant_id FK "второй завод (опционально)"
        int third_plant_id FK "третий завод (опционально)"
        decimal weight_kg "вес 1 шт в кг нетто"
        int pallet_qty "штук на поддоне (опционально)"
        decimal monthly_consumption "потребление в месяц"
        boolean is_active "активный"
        int parent_code "ссылка на старый артикул (без FK)"
        int children_code "ссылка на новый артикул (без FK)"
        varchar gtin "GTIN-13 (может повторяться)"
        boolean mark_control "Честный знак"
        uuid last_modified_by FK "кто изменил"
        timestamp last_modified_at "когда изменили"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    audit_log {
        uuid id PK
        text entity_type "product / ..."
        text entity_id "код сущности"
        text action "create/update/delete/upload"
        uuid changed_by FK
        jsonb payload
        timestamp created_at
    }

    objects {
        int code PK "код объекта"
        text name "наименование"
        text city "город"
        text region "регион"
        text address "адрес"
        varchar type "plant / warehouse"
        int erp_plant_code "ERP завод, 4 цифры"
        varchar erp_warehouse_code "ERP склад, 4 символа"
        varchar loading_point "пункт отгрузки, уникальный"
        boolean is_active "активный"
        boolean long_distance "удалённый склад (ЖД)"
        uuid last_modified_by FK "кто изменил"
        timestamp last_modified_at "когда изменили"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    departments {
        uuid id PK "идентификатор"
        text name "наименование (уникальное)"
        boolean is_active "активное"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    users {
        uuid id PK "идентификатор"
        varchar username "логин (уникальный)"
        varchar email "email (уникальный)"
        text password_hash "хэш пароля"
        text full_name "ФИО"
        varchar role "commercial/pp/economist/logistics/admin/guest"
        text department "название отдела (денормализация)"
        uuid department_id FK "подразделение"
        boolean is_active "активный"
        timestamp last_login_at "последний вход"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    sessions {
        uuid id PK "идентификатор"
        uuid user_id FK "пользователь"
        text token "токен сессии (уникальный)"
        inet ip_address "IP-адрес"
        text user_agent "User-Agent"
        timestamp expires_at "срок действия"
        timestamp created_at "дата создания"
        timestamp revoked_at "дата отзыва"
    }

    password_reset_tokens {
        uuid id PK "идентификатор"
        uuid user_id FK "пользователь"
        text token "токен сброса (уникальный)"
        timestamp expires_at "срок действия"
        boolean used "использован"
        timestamp created_at "дата создания"
    }

    %% ============================================
    %% ЗАПРОСЫ И СОГЛАСОВАНИЯ
    %% ============================================

    requests {
        uuid id PK "идентификатор"
        varchar request_type "normative / one_time"
        varchar status "draft/pp_approved/economy_check/active/approved/rejected/expired/executed (без pp_rework/economy_rework)"
        text client_name "метка авторства"
        uuid initiator_id FK "инициатор"
        uuid department_id FK "подразделение инициатора (снимок)"
        text initiator_comment "комментарий инициатора"
        text comment_pp "комментарий ПП"
        text comment_economy "комментарий экономиста"
        date expiry_date "срок действия (только нормативные)"
        boolean auto_complete_previous "завершить найденные запросы в день утверждения"
        timestamp approved_at "дата утверждения"
        timestamp executed_at "дата исполнения"
        uuid executed_by FK "кто исполнил (разовые)"
        text order_number "номер разнарядки (разовые)"
        text executed_comment "комментарий исполнения"
        timestamp pp_approved_at "дата согласования ПП"
        uuid pp_approved_by FK "кто согласовал от ПП"
        varchar pp_action "approve/reject/edit"
        timestamp economy_approved_at "дата согласования экономиста"
        uuid economy_approved_by FK "кто согласовал от экономистов"
        varchar economy_action "approve/reject/edit"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    request_items {
        uuid id PK "идентификатор"
        uuid request_id FK "запрос"
        int product_code FK "артикул"
        int warehouse_code FK "склад"
        decimal quantity_requested "запрошенный объем"
        decimal quantity_approved "утвержденный объем"
        boolean rejected "отказ по строке, норматив не создаётся"
        varchar unit "шт / т"
        text comment "комментарий по позиции"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
    }

    request_item_history {
        uuid id PK "идентификатор"
        uuid request_item_id FK "позиция запроса"
        varchar field_name "quantity_requested / quantity_approved / rejected"
        decimal old_value "первое изменение quantity_approved = quantity_requested"
        decimal new_value "новое значение"
        uuid changed_by FK "кто изменил"
        timestamp changed_at "дата изменения"
        text comment "комментарий"
    }

    %% ============================================
    %% ПАРТИИ EXCEL (ПРОИЗВОДСТВЕННЫЕ ЗАПРОСЫ)
    %% ============================================

    production_requests {
        uuid id PK "идентификатор"
        uuid batch_id "уникальный идентификатор партии"
        varchar source "excel_upload"
        uuid uploaded_by FK "кто загрузил"
        text client_name "общий клиент (опционально)"
        date valid_from "начало действия"
        date valid_to "окончание действия"
        varchar status "active / archived / cancelled"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    production_request_items {
        uuid id PK "идентификатор"
        uuid production_request_id FK "партия"
        int product_code FK "артикул"
        int warehouse_code FK "склад"
        decimal quantity "объём"
        varchar unit "шт / кг / т"
        text client_name "итоговый клиент"
        char category "снимок A/B/C"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    %% ============================================
    %% НОРМАТИВЫ И ОСТАТКИ
    %% ============================================

    normatives {
        uuid id PK "идентификатор"
        uuid request_id FK "запрос-основание (nullable)"
        uuid production_request_item_id FK "позиция Excel-партии (nullable, unique)"
        int product_code FK "артикул"
        int warehouse_code FK "склад"
        decimal quantity "утвержденный объем"
        varchar unit "шт / кг / т"
        text client_name "метка авторства"
        date valid_from "начало действия коммерческой строки"
        date expiry_date "срок действия"
        char category "A/B/C"
        timestamp created_at "дата создания"
        timestamp updated_at "дата обновления"
        timestamp deleted_at "дата удаления (soft delete)"
    }

    available_balances {
        int warehouse_code PK "склад"
        int product_code PK "артикул"
        decimal available "доступно из запаса"
        decimal plan "available + no_ready + ready + collected + on_way"
        decimal full_stock "физический запас"
        decimal on_way "в пути"
        decimal no_ready "не готово"
        decimal ready "готово, без транспортного заказа"
        decimal collected "собрано, есть транспортный заказ"
        varchar unit "кг после Excel, исторически шт / т / ШТ / КГ"
        timestamp last_sync_at "дата последней синхронизации"
        varchar source "excel_upload / manual"
    }

    movement_lines {
        uuid id PK
        int warehouse_code FK "склад"
        int product_code FK "артикул"
        varchar stage "no_ready / ready / collected"
        varchar trade_document "ТоргДокумент, разнарядка"
        varchar outbound_delivery "Исх. поставка"
        varchar line_no "Поз. разнарядки"
        varchar loading_point "Пункт отгрузки"
        date required_date "Треб. дата поставки, дата выдачи"
        date production_date "Дата создания ИП"
        date collection_date "Дата создания ТЗ"
        decimal quantity_kg "кг, больше 0"
        timestamp created_at
    }

    sync_metadata {
        int id PK "всегда 1 (singleton)"
        timestamp last_balances_sync_at "дата последней загрузки остатков"
        uuid last_balances_sync_by FK "кто загрузил"
        timestamp updated_at "дата обновления записи"
    }

    params {
        int id PK "всегда 1 (singleton)"
        decimal category_a "коэф. категории A, 1–3 шаг 0,1"
        decimal category_b "коэф. категории B, 1–3 шаг 0,1"
        decimal category_c "коэф. категории C, 1–3 шаг 0,1"
        decimal remote_warehouse "коэф. удалённого склада, 1–3 шаг 0,1"
        boolean pallet_multiple "запросы кратно паллетной норме"
        decimal coverage_high_months "высокая оборачиваемость, мес., по умолчанию 2"
        decimal coverage_low_months "требует разбора свыше, мес., по умолчанию 4"
        int production_days_a "срок не произведено, кат. A, дни, по умолчанию 10"
        int production_days_b "кат. B, по умолчанию 20"
        int production_days_c "кат. C, по умолчанию 60"
        int shipment_ideal_days "произведено, зелёный до, по умолчанию 3"
        int shipment_normal_days "произведено, жёлтый до, по умолчанию 7"
        int shipment_breach_days "произведено, оранжевый до, по умолчанию 14"
        int collection_ideal_days "собрано, зелёный до, по умолчанию 1"
        int collection_normal_days "собрано, жёлтый до, по умолчанию 3"
        int collection_breach_days "собрано, оранжевый до, по умолчанию 7"
        uuid last_modified_by FK "кто изменил"
        timestamp last_modified_at "когда изменили"
        timestamp created_at
        timestamp updated_at
    }

    %% ============================================
    %% БУДУЩИЙ АГЕНТ
    %% ============================================

    events {
        uuid id PK "идентификатор"
        varchar event_type "тип события, см. CHECK"
        uuid request_id FK "запрос"
        jsonb payload "данные события"
        boolean processed "обработано"
        timestamp processed_at "дата обработки"
        timestamp created_at "дата создания"
        uuid user_id FK "кто выполнил действие"
        varchar entity_type "request/product/client/object/user/normative/upload"
        uuid entity_id "id сущности, если он UUID"
        jsonb details "подпись и доп. поля журнала"
    }

    %% ============================================
    %% СВЯЗИ
    %% ============================================

    %% Логическая самосвязь products (без FK: коды могут появиться позже)
    products ||--o{ products : "parent_code / children_code"

    %% Products → Objects (заводы)
    products }o--|| objects : "plant_id"
    products }o--|| objects : "second_plant_id"
    products }o--|| objects : "third_plant_id"
    products }o--o| users : "last_modified_by"
    objects }o--o| users : "last_modified_by"
    users ||--o{ audit_log : "changed_by"

    %% Departments → Users / Requests
    departments ||--o{ users : "department_id"
    departments ||--o{ requests : "department_id"

    %% Users → Sessions
    users ||--o{ sessions : "имеет"
    users ||--o{ password_reset_tokens : "имеет"

    %% Requests → Users
    requests }o--|| users : "initiator_id"
    requests }o--|| users : "pp_approved_by"
    requests }o--|| users : "economy_approved_by"

    %% Production requests → Users / Items
    users ||--o{ production_requests : "uploaded_by"
    production_requests ||--o{ production_request_items : "содержит"
    production_request_items }o--|| products : "product_code"
    production_request_items }o--|| objects : "warehouse_code"

    %% Requests → Request Items
    requests ||--o{ request_items : "содержит"

    %% Request Items → Products / Objects
    request_items }o--|| products : "product_code"
    request_items }o--|| objects : "warehouse_code"

    %% Request Items → History
    request_items ||--o{ request_item_history : "имеет"

    %% History → Users
    request_item_history }o--|| users : "changed_by"

    %% Normatives → Requests / Production items / Products / Objects
    normatives }o--o| requests : "request_id"
    production_request_items ||--o| normatives : "production_request_item_id"
    normatives }o--|| products : "product_code"
    normatives }o--|| objects : "warehouse_code"

    %% Available Balances → Products / Objects
    available_balances }o--|| products : "product_code"
    available_balances }o--|| objects : "warehouse_code"

    available_balances_history {
        uuid id PK
        date snapshot_date "дата снимка, UTC"
        timestamp snapshot_at "момент загрузки"
        int warehouse_code FK
        int product_code FK
        decimal available
        decimal plan
        decimal full_stock "физический запас"
        varchar unit "кг после Excel, также шт / т / ШТ / КГ"
        varchar source "excel_upload"
        uuid uploaded_by FK
        timestamp created_at
    }

    actual_shipments {
        uuid id PK
        uuid client_id FK
        int product_code FK
        decimal quantity
        varchar unit "шт / кг / т"
        date shipment_date
        varchar loading_point "код пункта отгрузки ERP"
        varchar invoice_number
        varchar route
        uuid uploaded_by FK
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    available_balances_history }o--|| products : "product_code"
    available_balances_history }o--|| objects : "warehouse_code"
    available_balances_history }o--o| users : "uploaded_by"
    actual_shipments }o--|| products : "product_code"
    actual_shipments }o--o| users : "uploaded_by"

    %% Sync metadata / params → Users
    users ||--o| sync_metadata : "last_balances_sync_by"
    users ||--o| params : "last_modified_by"

    %% Events → Requests
    events }o--|| requests : "request_id"
    
3. СПРАВОЧНИКИ
3.1. products — Номенклатура
Хранит информацию о продукции. Артикул (code) является первичным ключом.

sql
CREATE TABLE products (
    code INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    category CHAR(1) NOT NULL CHECK (category IN ('A', 'B', 'C')),
    plant_id INTEGER NOT NULL REFERENCES objects(code),
    second_plant_id INTEGER REFERENCES objects(code),
    third_plant_id INTEGER REFERENCES objects(code),
    weight_kg DECIMAL(12,4) NOT NULL,
    pallet_qty INTEGER CHECK (pallet_qty IS NULL OR pallet_qty >= 1),
    monthly_consumption DECIMAL(12,2),
    is_active BOOLEAN DEFAULT true,
    parent_code INTEGER,
    children_code INTEGER,
    gtin VARCHAR(13),
    mark_control BOOLEAN DEFAULT false,
    last_modified_by UUID REFERENCES users(id),
    last_modified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- Индексы
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_plant_id ON products(plant_id);
CREATE INDEX idx_products_is_active ON products(is_active) WHERE is_active = true;
CREATE INDEX idx_products_parent_code ON products(parent_code) WHERE parent_code IS NOT NULL;
CREATE INDEX idx_products_children_code ON products(children_code) WHERE children_code IS NOT NULL;
CREATE INDEX idx_products_gtin ON products(gtin) WHERE gtin IS NOT NULL;
CREATE INDEX idx_products_last_modified_at ON products(last_modified_at);
CREATE INDEX idx_products_last_modified_by ON products(last_modified_by);
Поля:

Поле	Тип	Обязательное	Описание
code	INTEGER	✅	Артикул (PK)
name	TEXT	✅	Наименование
description	TEXT	❌	Описание
category	CHAR(1)	✅	A/B/C
plant_id	INTEGER	✅	Основной завод → objects.code
second_plant_id	INTEGER	❌	Второй завод → objects.code
third_plant_id	INTEGER	❌	Третий завод → objects.code
weight_kg	DECIMAL(12,4)	✅	Вес 1 шт в кг нетто
pallet_qty	INTEGER	❌	Поддонная норма, штук на поддоне (≥ 1)
monthly_consumption	DECIMAL(12,2)	❌	Потребление в месяц
is_active	BOOLEAN	✅	Активный (по умолчанию true)
parent_code	INTEGER	❌	Ссылка на старый артикул (логическая, без FK; код может ещё не существовать)
children_code	INTEGER	❌	Ссылка на новый артикул (логическая, без FK; код может ещё не существовать)
gtin	VARCHAR(13)	❌	GTIN-13, 13 цифр если заполнен; может повторяться у родителя и потомка
mark_control	BOOLEAN	✅	Честный знак (по умолчанию false)
last_modified_by	UUID	❌	Кто изменил → users.id
last_modified_at	TIMESTAMP	✅	Когда изменили
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)
3.1.1. audit_log — Журнал изменений справочников
sql
CREATE TABLE audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'upload')),
    changed_by UUID REFERENCES users(id),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_audit_log_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_log_changed_by ON audit_log(changed_by);
CREATE INDEX idx_audit_log_created_at ON audit_log(created_at);
3.2. objects — Объекты (заводы и склады)
Объединенная таблица для заводов и складов. Тип определяется полем type.

sql
CREATE TABLE objects (
    code INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    region TEXT,
    address TEXT,
    type VARCHAR(20) NOT NULL CHECK (type IN ('plant', 'warehouse')),
    erp_plant_code INTEGER,
    erp_warehouse_code VARCHAR(4),
    loading_point VARCHAR(4),
    is_active BOOLEAN DEFAULT true,
    long_distance BOOLEAN DEFAULT false,
    last_modified_by UUID REFERENCES users(id),
    last_modified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_objects_type ON objects(type);
CREATE INDEX idx_objects_city ON objects(city);
CREATE INDEX idx_objects_last_modified_at ON objects(last_modified_at);
CREATE INDEX idx_objects_last_modified_by ON objects(last_modified_by);
CREATE INDEX idx_objects_erp_plant_code ON objects(erp_plant_code) WHERE erp_plant_code IS NOT NULL;
CREATE INDEX idx_objects_erp_warehouse_code ON objects(erp_warehouse_code) WHERE erp_warehouse_code IS NOT NULL;
CREATE UNIQUE INDEX uq_objects_loading_point ON objects(loading_point)
    WHERE loading_point IS NOT NULL AND deleted_at IS NULL;
Поля:

Поле	Тип	Обязательное	Описание
code	INTEGER	✅	Код объекта (PK)
name	TEXT	✅	Наименование
city	TEXT	✅	Город
region	TEXT	❌	Регион
address	TEXT	❌	Адрес
type	VARCHAR(20)	✅	plant или warehouse
erp_plant_code	INTEGER	❌	Номер завода в ERP (4 цифры; обязателен для plant; не уникален)
erp_warehouse_code	VARCHAR(4)	❌	Номер склада в ERP (4 символа; обязателен для warehouse; не уникален)
loading_point	VARCHAR(4)	❌	Пункт отгрузки ERP (4 символа; уникален среди неудалённых, если заполнен)
is_active	BOOLEAN	✅	Активный (по умолчанию true)
long_distance	BOOLEAN	✅	Удалённый склад, коэффициент ×1,5 (по умолчанию false; имеет смысл для `warehouse`)
last_modified_by	UUID	❌	Кто изменил → users.id
last_modified_at	TIMESTAMP	❌	Когда изменили
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)
3.3. departments — Подразделения
Справочник подразделений компании. При создании запроса `department_id` копируется с пользователя-инициатора (снимок на момент создания).

sql
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE UNIQUE INDEX uq_departments_name ON departments(name) WHERE deleted_at IS NULL;
CREATE INDEX idx_departments_is_active ON departments(is_active) WHERE is_active = true;


Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
name	TEXT	✅	Наименование (уникально среди неудалённых)
is_active	BOOLEAN	✅	Активное (по умолчанию true)
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)

3.4. users — Пользователи
sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role VARCHAR(30) NOT NULL CHECK (role IN (
        'commercial', 'pp', 'economist', 'logistics', 'admin', 'guest'
    )),
    department TEXT,
    department_id UUID REFERENCES departments(id),
    is_active BOOLEAN DEFAULT true,
    last_login_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_department_id ON users(department_id);
CREATE INDEX idx_users_is_active ON users(is_active) WHERE is_active = true;


Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
username	VARCHAR(100)	✅	Логин (уникальный)
email	VARCHAR(255)	✅	Email (уникальный)
password_hash	TEXT	✅	Хэш пароля (bcrypt/argon2)
full_name	TEXT	✅	ФИО
role	VARCHAR(30)	✅	commercial / pp / economist / logistics / admin / guest
department	TEXT	❌	Название отдела (денормализация для API; синхронизируется с `departments.name`)
department_id	UUID	❌	Подразделение → departments.id
is_active	BOOLEAN	✅	Активный (по умолчанию true)
last_login_at	TIMESTAMP	❌	Последний вход
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)

3.5. sessions — сессии пользователей
sql
CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    ip_address INET,
    user_agent TEXT,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    revoked_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_token ON sessions(token);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX idx_sessions_revoked_at ON sessions(revoked_at) WHERE revoked_at IS NULL;


Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
user_id	UUID	✅	Пользователь → users.id (ON DELETE CASCADE)
token	TEXT	✅	Токен сессии (уникальный)
ip_address	INET	❌	IP-адрес
user_agent	TEXT	❌	User-Agent
expires_at	TIMESTAMP	✅	Срок действия
created_at	TIMESTAMP	✅	Дата создания
revoked_at	TIMESTAMP	❌	Дата отзыва (logout)

3.6. password_reset_tokens — сброс пароля
sql
CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_password_reset_tokens_user_id ON password_reset_tokens(user_id);
CREATE INDEX idx_password_reset_tokens_token ON password_reset_tokens(token);
CREATE INDEX idx_password_reset_tokens_expires_at ON password_reset_tokens(expires_at);


Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
user_id	UUID	✅	Пользователь → users.id (ON DELETE CASCADE)
token	TEXT	✅	Токен сброса (уникальный)
expires_at	TIMESTAMP	✅	Срок действия
used	BOOLEAN	✅	Использован (по умолчанию false)
created_at	TIMESTAMP	✅	Дата создания

ИТОГОВАЯ СВОДКА ПОЛЬЗОВАТЕЛЬСКИХ ТАБЛИЦ
Таблица	Назначение
departments	Справочник подразделений
users	Хранит логины, пароли, роли, подразделение
sessions	Активные сессии (JWT или токены)
password_reset_tokens	Токены для восстановления пароля

4. ОСНОВНЫЕ ТАБЛИЦЫ
4.1. requests — Запросы
sql
CREATE TABLE requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_type VARCHAR(20) NOT NULL CHECK (request_type IN ('normative', 'one_time')),
    status VARCHAR(30) NOT NULL DEFAULT 'draft' CHECK (status IN (
        'draft',
        'pp_approved',
        'economy_check',
        'active',
        'approved',
        'rejected',
        'expired',
        'executed'
    )),
    client_name TEXT NOT NULL,
    initiator_id UUID NOT NULL REFERENCES users(id),
    department_id UUID REFERENCES departments(id),
    initiator_comment TEXT,
    comment_pp TEXT,
    comment_economy TEXT,
    expiry_date DATE,
    auto_complete_previous BOOLEAN NOT NULL DEFAULT false,
    approved_at TIMESTAMP WITH TIME ZONE,
    executed_at TIMESTAMP WITH TIME ZONE,
    executed_by UUID REFERENCES users(id),
    order_number TEXT,
    executed_comment TEXT,
    pp_approved_at TIMESTAMP WITH TIME ZONE,
    pp_approved_by UUID REFERENCES users(id),
    pp_action VARCHAR(20) CHECK (pp_action IN ('approve', 'reject', 'edit')),
    economy_approved_at TIMESTAMP WITH TIME ZONE,
    economy_approved_by UUID REFERENCES users(id),
    economy_action VARCHAR(20) CHECK (economy_action IN ('approve', 'reject', 'edit')),
    pp_resume_count INTEGER NOT NULL DEFAULT 0,
    economy_resume_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- Индексы
CREATE INDEX idx_requests_status_type ON requests(status, request_type);
CREATE INDEX idx_requests_initiator_id ON requests(initiator_id);
CREATE INDEX idx_requests_department_id ON requests(department_id);
CREATE INDEX idx_requests_client_name ON requests(client_name);
CREATE INDEX idx_requests_created_at ON requests(created_at);
CREATE INDEX idx_requests_expiry_date ON requests(expiry_date) WHERE expiry_date IS NOT NULL;
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
request_type	VARCHAR(20)	✅	normative / one_time
status	VARCHAR(30)	✅	Статус (по умолчанию draft)
client_name	TEXT	✅	Метка авторства
initiator_id	UUID	✅	Инициатор → users.id
department_id	UUID	❌	Подразделение инициатора на момент создания → departments.id
initiator_comment	TEXT	❌	Комментарий инициатора
comment_pp	TEXT	❌	Комментарий ПП
comment_economy	TEXT	❌	Комментарий экономиста
expiry_date	DATE	❌	Срок действия (только нормативные), от created_at + 3 месяца до created_at + 6 месяцев
auto_complete_previous	BOOLEAN	✅	Коммерсант при отправке согласился завершить найденные запросы в день утверждения экономистом. По умолчанию false. Черновик и «Применить» в расчёте флаг не ставят. При утверждении экономистом у каждого действующего коммерческого запроса этого клиента, в котором есть позиция нового запроса, `requests.expiry_date` и `expiry_date` всех его неудалённых нормативов становятся днём утверждения. Нормативы Excel и остальные запросы клиента не меняются
approved_at	TIMESTAMP	❌	Дата утверждения
executed_at	TIMESTAMP	❌	Дата исполнения (разовые)
executed_by	UUID	❌	Кто исполнил → users.id (разовые)
order_number	TEXT	❌	Номер разнарядки (разовые)
executed_comment	TEXT	❌	Комментарий исполнения (разовые)
pp_approved_at	TIMESTAMP	❌	Дата согласования ПП
pp_approved_by	UUID	❌	Кто согласовал от ПП → users.id
pp_action	VARCHAR(20)	❌	approve / reject (`edit` в CHECK БД допустим, API отклоняет)
economy_approved_at	TIMESTAMP	❌	Дата согласования экономиста
economy_approved_by	UUID	❌	Кто согласовал от экономистов → users.id
economy_action	VARCHAR(20)	❌	approve / reject (`edit` в CHECK БД допустим, API отклоняет)
pp_resume_count	INTEGER	✅	Сколько раз запрос уже возвращали на ПП. По умолчанию 0
economy_resume_count	INTEGER	✅	Сколько раз запрос уже возвращали экономисту. По умолчанию 0
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)

Статусы `pp_rework` и `economy_rework` не используются. После отказа нормативного запроса инициатор может один раз вернуть его на этап, который отказал (`pp_resume_count` / `economy_resume_count`). Журнал кругов — `request_decisions`. Снятая при возобновлении позиция помечается `request_items.deleted_at`. `pp_rejected` хранит отказ строки, который оставило ПП, чтобы возврат к экономисту не затирал его.
4.2. request_items — Позиции запроса
sql
CREATE TABLE request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    product_code INTEGER NOT NULL REFERENCES products(code),
    warehouse_code INTEGER NOT NULL REFERENCES objects(code),
    quantity_requested DECIMAL(12,6) NOT NULL CHECK (quantity_requested > 0),
    quantity_approved DECIMAL(12,6),
    rejected BOOLEAN NOT NULL DEFAULT false,
    pp_rejected BOOLEAN NOT NULL DEFAULT false,
    deleted_at TIMESTAMP WITH TIME ZONE,
    unit VARCHAR(10) NOT NULL CHECK (unit IN ('шт', 'т')),
    comment TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    UNIQUE(request_id, product_code, warehouse_code)
);

-- Индексы
CREATE INDEX idx_request_items_request_id ON request_items(request_id);
CREATE INDEX idx_request_items_product_code ON request_items(product_code);
CREATE INDEX idx_request_items_warehouse_code ON request_items(warehouse_code);
CREATE INDEX idx_request_items_product_warehouse ON request_items(product_code, warehouse_code);
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
request_id	UUID	✅	Запрос → requests.id (ON DELETE CASCADE)
product_code	INTEGER	✅	Артикул → products.code
warehouse_code	INTEGER	✅	Склад → objects.code
quantity_requested	DECIMAL(12,6)	✅	Запрошенный объем (>0)
quantity_approved	DECIMAL(12,6)	❌	Утвержденный объем, больше 0
rejected	BOOLEAN	✅	Отказ по строке. По умолчанию false. Строка остаётся в запросе, норматив и задание логисту по ней не создаются
pp_rejected	BOOLEAN	✅	Отказ строки на последнем решении ПП. Возврат к экономисту восстанавливает `rejected` из этого признака
deleted_at	TIMESTAMP	❌	Позиция снята инициатором при возобновлении. В согласовании и в нормативе не участвует
unit	VARCHAR(10)	✅	шт или т
comment	TEXT	❌	Комментарий по позиции
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
4.3. request_item_history — История изменений позиций
sql
CREATE TABLE request_item_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_item_id UUID NOT NULL REFERENCES request_items(id) ON DELETE CASCADE,
    field_name VARCHAR(30) NOT NULL CHECK (field_name IN ('quantity_requested', 'quantity_approved', 'rejected', 'withdrawn')),
    old_value DECIMAL(12,6),
    new_value DECIMAL(12,6),
    changed_by UUID NOT NULL REFERENCES users(id),
    changed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    comment TEXT
);

CREATE INDEX idx_request_item_history_item_id ON request_item_history(request_item_id);
CREATE INDEX idx_request_item_history_changed_by ON request_item_history(changed_by);
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
request_item_id	UUID	✅	Позиция запроса → request_items.id (ON DELETE CASCADE)
field_name	VARCHAR(30)	✅	quantity_requested / quantity_approved / rejected / withdrawn. Для `rejected` и `withdrawn` значения 0 и 1
old_value	DECIMAL(12,6)	❌	Старое значение. Для `field_name = quantity_approved`: если у позиции ещё нет записей в `request_item_history`, это исходное `quantity_requested`; если записи уже есть — предыдущее `quantity_approved`
new_value	DECIMAL(12,6)	❌	Новое значение
changed_by	UUID	✅	Кто изменил → users.id
changed_at	TIMESTAMP	✅	Дата изменения (по умолчанию NOW())
comment	TEXT	❌	Комментарий

Правило `old_value` при изменении `quantity_approved` (ПП или экономист):

- первое изменение позиции — в истории ещё нет строк по этому `request_item_id`, поэтому `old_value` = исходное `quantity_requested`;
- каждое следующее изменение — `old_value` = предыдущее `quantity_approved` (значение до текущей правки);
- если новое количество равно старому, строка не пишется.

Отказ всего запроса (`action = reject`) добавляет на каждую ещё не отказанную живую позицию строку `rejected` со значениями 0 → 1 и комментарием отказа. `request_items.rejected` при этом не меняется. Позиция, уже отказанная в этом же действии, второй строки не получает.

4.4. request_decisions — Журнал решений по запросу

Один ряд на утверждение, отказ или возобновление. Следующий круг не затирает предыдущий. Последние комментарии этапа по-прежнему лежат в `comment_pp` и `comment_economy`. История карточки читает эти ряды.

sql
CREATE TABLE request_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    stage VARCHAR(20) NOT NULL CHECK (stage IN ('pp', 'economy')),
    action VARCHAR(20) NOT NULL CHECK (action IN ('approve', 'reject', 'edit', 'resume')),
    user_id UUID NOT NULL REFERENCES users(id),
    comment TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX idx_request_decisions_request_id ON request_decisions(request_id);
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
request_id	UUID	✅	Запрос → requests.id (ON DELETE CASCADE)
stage	VARCHAR(20)	✅	pp / economy
action	VARCHAR(20)	✅	approve / reject / edit / resume. API пишет approve, reject и resume
user_id	UUID	✅	Кто выполнил действие → users.id
comment	TEXT	❌	Комментарий этого круга
created_at	TIMESTAMP	✅	Момент решения

5. ТАБЛИЦЫ ДЛЯ БИЗНЕС-ЛОГИКИ
5.1. normatives — Активные нормативы
Записывается после утверждения коммерческого запроса или после загрузки Excel-партии. На одном складе и артикуле может быть несколько нормативов под разных клиентов.

Расчёт на дату:
- коммерческий норматив: активен в интервале `valid_from` — `expiry_date`. Для строк, созданных утверждением, `valid_from` — день после утверждения экономистом. Уже существовавшие строки получают `valid_from` = календарная дата `created_at` (UTC);
- Excel-норматив: активен в интервале `production_requests.valid_from` — `normatives.expiry_date`. Собственный `normatives.valid_from` это условие не подменяет.

Норматив создаётся одним из двух путей:
- согласование коммерческого запроса (`request_id` заполнен, `production_request_item_id` = NULL);
- загрузка Excel-партии (`production_request_item_id` заполнен, `request_id` = NULL).

Для Excel-нормативов начало действия — `production_requests.valid_from`, окончание — `normatives.expiry_date` (= `valid_to` партии).

sql
CREATE TABLE normatives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID REFERENCES requests(id),
    production_request_item_id UUID UNIQUE REFERENCES production_request_items(id) ON DELETE CASCADE,
    product_code INTEGER NOT NULL REFERENCES products(code),
    warehouse_code INTEGER NOT NULL REFERENCES objects(code),
    quantity DECIMAL(16,6) NOT NULL,
    unit VARCHAR(10) NOT NULL CHECK (unit IN ('шт', 'кг', 'т')),
    client_name TEXT NOT NULL,
    valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
    expiry_date DATE NOT NULL,
    category CHAR(1) NOT NULL CHECK (category IN ('A', 'B', 'C')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- Индексы
CREATE INDEX idx_normatives_product_warehouse ON normatives(product_code, warehouse_code);
CREATE INDEX idx_normatives_product_code ON normatives(product_code);
CREATE INDEX idx_normatives_warehouse_code ON normatives(warehouse_code);
CREATE INDEX idx_normatives_expiry_date ON normatives(expiry_date);
CREATE INDEX idx_normatives_valid_from ON normatives(valid_from);
CREATE INDEX idx_normatives_deleted_at ON normatives(deleted_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_normatives_created_at ON normatives(created_at);
CREATE UNIQUE INDEX uq_normatives_production_request_item_id
    ON normatives(production_request_item_id);
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
request_id	UUID	❌	Запрос-основание → requests.id (NULL для Excel-партий)
production_request_item_id	UUID	❌	Позиция Excel-партии → production_request_items.id (UNIQUE, ON DELETE CASCADE; NULL для коммерческих запросов)
product_code	INTEGER	✅	Артикул → products.code
warehouse_code	INTEGER	✅	Склад → objects.code
quantity	DECIMAL(16,6)	✅	Утвержденный объем
unit	VARCHAR(10)	✅	шт / кг / т
client_name	TEXT	✅	Метка авторства
valid_from	DATE	✅	Начало действия коммерческой строки. Для новых строк — день после утверждения экономистом. Для уже существующих — календарная дата `created_at`. У строки Excel активность по-прежнему задаёт `production_requests.valid_from`
expiry_date	DATE	✅	Срок действия, включительно
category	CHAR(1)	✅	A/B/C
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)

Список согласования читает действующие строки этой таблицы пакетом, не по одной позиции. Действующая строка: `deleted_at IS NULL`, `expiry_date >= CURRENT_DATE`, коммерческая `valid_from <= CURRENT_DATE` либо партия Excel с `production_requests.valid_from <= CURRENT_DATE` (`status = active`, партия не удалена). В `existing_nz` входит сумма по клиенту, запрошенному артикулу и складу. Связанные артикулы в эту сумму не входят. Формула — в API, раздел 4.1.

5.2. available_balances — Остатки ERP
Загружается из двух Excel ERP: «Доступные остатки» и «Перемещения». Все количества пишутся в килограммах, `unit` = `кг`.

`available` — «Доступно из запаса». `full_stock` — «Запас». `on_way` — «Всего поступлений». `no_ready`, `ready`, `collected` суммируются из «Перемещений». `plan` = `available + no_ready + ready + collected + on_way`. Дефицит на дашборде по-прежнему потребность − plan. На `/logistics/dashboard` между «Доступно» и «Доступно + Запланировано» показываются `no_ready`, `ready`, `collected` и `on_way` (в кг, на экране в шт или т). `full_stock` на этой таблице не показывается.

sql
CREATE TABLE available_balances (
    warehouse_code INTEGER NOT NULL REFERENCES objects(code),
    product_code INTEGER NOT NULL REFERENCES products(code),
    available DECIMAL(12,2) NOT NULL DEFAULT 0,
    plan DECIMAL(12,2) NOT NULL DEFAULT 0,
    full_stock DECIMAL(12,2) NOT NULL DEFAULT 0,
    on_way DECIMAL(12,2) NOT NULL DEFAULT 0,
    no_ready DECIMAL(12,2) NOT NULL DEFAULT 0,
    ready DECIMAL(12,2) NOT NULL DEFAULT 0,
    collected DECIMAL(12,2) NOT NULL DEFAULT 0,
    unit VARCHAR(10) NOT NULL DEFAULT 'шт' CHECK (unit IN ('шт', 'т', 'ШТ', 'КГ', 'кг')),
    last_sync_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    source VARCHAR(50) DEFAULT 'manual',

    PRIMARY KEY (warehouse_code, product_code)
);

-- Индексы
CREATE INDEX idx_available_balances_warehouse ON available_balances(warehouse_code);
CREATE INDEX idx_available_balances_product ON available_balances(product_code);
CREATE INDEX idx_available_balances_available ON available_balances(available) WHERE available > 0;
Поля:

Поле	Тип	Обязательное	Описание
warehouse_code	INTEGER	✅	Склад → objects.code (PK)
product_code	INTEGER	✅	Артикул → products.code (PK)
available	DECIMAL(12,2)	✅	«Доступно из запаса», кг. Может быть отрицательным (по умолчанию 0)
plan	DECIMAL(12,2)	✅	available + no_ready + ready + collected + on_way
full_stock	DECIMAL(12,2)	✅	«Запас», физический остаток, кг. Попадает в слепок
on_way	DECIMAL(12,2)	✅	«Всего поступлений», в пути, кг. В слепок не пишется
no_ready	DECIMAL(12,2)	✅	«Открыто (не включено в ИП)» при пустом «Стат. движ.мат.», в кг. В слепок не пишется
ready	DECIMAL(12,2)	✅	«Вес нетто», если статус A и «Транспортный заказ» пуст. В слепок не пишется
collected	DECIMAL(12,2)	✅	«Вес нетто», если статус A и «Транспортный заказ» заполнен. В слепок не пишется
unit	VARCHAR(10)	✅	шт / т / ШТ / КГ / кг. Новая загрузка Excel пишет `кг`
last_sync_at	TIMESTAMP	✅	Дата последней синхронизации
source	VARCHAR(50)	❌	manual или excel_upload (по умолчанию manual)

5.2.1. available_balances_history — Снимки остатков

Один снимок на календарный день (дата в UTC). Пишется в той же транзакции, что и `POST /logistics/normative/upload`.

Для складов из файла «Доступные остатки» за `snapshot_date` старые строки снимка удаляются и вставляются строки этой загрузки (`full_stock`, `available`, `plan`). Позиция, которой больше нет в файле, исчезает из снимка этого склада. Склады, которых нет в файле, не меняются. Повторная загрузка в тот же день заменяет снимок этих складов.

`unit` копируется как в `available_balances`. Новая загрузка пишет `кг`. В слепке также допустимы исторические `шт`, `т`, `ШТ`, `КГ`. Поля `on_way`, `no_ready`, `ready`, `collected` в слепок не входят.

sql
CREATE TABLE available_balances_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_date DATE NOT NULL,
    snapshot_at TIMESTAMP WITH TIME ZONE NOT NULL,
    warehouse_code INTEGER NOT NULL REFERENCES objects(code),
    product_code INTEGER NOT NULL REFERENCES products(code),
    available DECIMAL(12,2) NOT NULL,
    plan DECIMAL(12,2) NOT NULL,
    full_stock DECIMAL(12,2) NOT NULL DEFAULT 0,
    unit VARCHAR(10) NOT NULL CHECK (unit IN ('шт', 'кг', 'т', 'ШТ', 'КГ')),
    source VARCHAR(50) NOT NULL DEFAULT 'excel_upload',
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_available_history_daily
    ON available_balances_history (snapshot_date, warehouse_code, product_code);
CREATE INDEX idx_available_history_date ON available_balances_history (snapshot_date);
CREATE INDEX idx_available_history_product ON available_balances_history (product_code, snapshot_date);
CREATE INDEX idx_available_history_warehouse ON available_balances_history (warehouse_code, snapshot_date);

Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
snapshot_date	DATE	✅	Дата снимка, UTC
snapshot_at	TIMESTAMP	✅	Момент загрузки
warehouse_code	INTEGER	✅	Склад → objects.code
product_code	INTEGER	✅	Артикул → products.code
available	DECIMAL(12,2)	✅	То же значение, что ушло в available_balances
plan	DECIMAL(12,2)	✅	То же значение, что ушло в available_balances
full_stock	DECIMAL(12,2)	✅	Физический запас, то же значение, что ушло в available_balances
unit	VARCHAR(10)	✅	кг у новой загрузки; исторически также шт / т / ШТ / КГ
source	VARCHAR(50)	✅	excel_upload
uploaded_by	UUID	❌	Кто загрузил → users.id, ON DELETE SET NULL
created_at	TIMESTAMP	✅	Дата записи снимка

Уникальность: одна строка на дату, склад и артикул.

5.3. sync_metadata — Метаданные синхронизации
Singleton-таблица (ровно одна строка, `id = 1`). Хранит дату и автора последней загрузки остатков Excel (`POST /logistics/normative/upload`).

sql
CREATE TABLE sync_metadata (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    last_balances_sync_at TIMESTAMP WITH TIME ZONE,
    last_balances_sync_by UUID REFERENCES users(id),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_sync_metadata_last_balances_sync_by ON sync_metadata(last_balances_sync_by);

INSERT INTO sync_metadata (id) VALUES (1);
Поля:

Поле	Тип	Обязательное	Описание
id	INTEGER	✅	Всегда 1 (PK, CHECK id = 1)
last_balances_sync_at	TIMESTAMP	❌	Дата и время последней загрузки остатков
last_balances_sync_by	UUID	❌	Кто загрузил → users.id
updated_at	TIMESTAMP	✅	Дата обновления записи (по умолчанию NOW())
При загрузке двух Excel: для складов из файла «Доступные остатки» старые строки `available_balances` удаляются, затем вставляются строки файла, к ним суммируются «Перемещения», `plan` пересчитывается. Пара из «Перемещений», которой нет в файле остатков, создаётся с нулевыми `full_stock`, `available` и `on_way`. Параллельно за текущую дату UTC перезаписывается снимок `available_balances_history` по складам из файла остатков (`full_stock`, `available`, `plan`). Склад, которого нет в файле остатков, целиком не заменяется: обновляются только позиции из файла перемещений. В той же транзакции `movement_lines` заменяется целиком: старые строки удаляются, пишутся живые строки последней выгрузки. После этого обновляются `last_balances_sync_at` и `last_balances_sync_by`. Если проверка файлов не пройдена, запись не начинается.

5.3.1. params — Глобальные коэффициенты и настройки
Singleton-таблица (ровно одна строка, `id = 1`). Хранит коэффициенты потребности, флаг паллетной кратности и границы покрытия запаса. Потребность на дашборде считается на лету: `количество × коэф. категории × коэф. удалённости` (для неудалённого склада множитель удалённости = 1). Покрытие в окне согласования считается отдельно и коэффициенты не использует.

sql
CREATE TABLE params (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    category_a DECIMAL(3,1) NOT NULL DEFAULT 1.0 CHECK (category_a >= 1 AND category_a <= 3),
    category_b DECIMAL(3,1) NOT NULL DEFAULT 1.5 CHECK (category_b >= 1 AND category_b <= 3),
    category_c DECIMAL(3,1) NOT NULL DEFAULT 2.0 CHECK (category_c >= 1 AND category_c <= 3),
    remote_warehouse DECIMAL(3,1) NOT NULL DEFAULT 1.5 CHECK (remote_warehouse >= 1 AND remote_warehouse <= 3),
    pallet_multiple BOOLEAN NOT NULL DEFAULT false,
    coverage_high_months DECIMAL(4,1) NOT NULL DEFAULT 2.0 CHECK (coverage_high_months > 0 AND coverage_high_months <= 36),
    coverage_low_months DECIMAL(4,1) NOT NULL DEFAULT 4.0 CHECK (coverage_low_months > coverage_high_months AND coverage_low_months <= 36),
    production_days_a INTEGER NOT NULL DEFAULT 10 CHECK (production_days_a BETWEEN 1 AND 365),
    production_days_b INTEGER NOT NULL DEFAULT 20 CHECK (production_days_b BETWEEN 1 AND 365),
    production_days_c INTEGER NOT NULL DEFAULT 60 CHECK (production_days_c BETWEEN 1 AND 365),
    shipment_ideal_days INTEGER NOT NULL DEFAULT 3 CHECK (shipment_ideal_days BETWEEN 1 AND 365),
    shipment_normal_days INTEGER NOT NULL DEFAULT 7 CHECK (shipment_normal_days > shipment_ideal_days AND shipment_normal_days <= 365),
    shipment_breach_days INTEGER NOT NULL DEFAULT 14 CHECK (shipment_breach_days > shipment_normal_days AND shipment_breach_days <= 365),
    collection_ideal_days INTEGER NOT NULL DEFAULT 1 CHECK (collection_ideal_days BETWEEN 1 AND 365),
    collection_normal_days INTEGER NOT NULL DEFAULT 3 CHECK (collection_normal_days > collection_ideal_days AND collection_normal_days <= 365),
    collection_breach_days INTEGER NOT NULL DEFAULT 7 CHECK (collection_breach_days > collection_normal_days AND collection_breach_days <= 365),
    last_modified_by UUID REFERENCES users(id),
    last_modified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_params_last_modified_by ON params(last_modified_by);
INSERT INTO params (id) VALUES (1);

Значения коэффициентов — от 1 до 3 с шагом 0,1. Если `pallet_multiple = true`, при создании и правке черновика запроса коммерсантом/логистом `quantity_requested` округляется вверх до кратного поддонной норме: для `шт` шаг = `pallet_qty` (или 1 шт, если норма не задана); для `т` количество переводится в штуки через `weight_kg` (1 т = 1000 кг), округляется вверх до целых поддонов и переводится обратно в тонны. Согласующие могут менять количество свободно. `coverage_high_months` и `coverage_low_months` задают границы покрытия в месяцах: от 0,1 до 36, шаг 0,1, вторая строго больше первой. По умолчанию 2 и 4. Дневные нормы — целые от 1 до 365. Внутри «произведено» и «собрано» три порога строго растут: идеально, затем нормально, затем нарушение. День порога входит в более мягкий цвет, следующий день — в следующий. Меняет их логист на странице параметров. Смена дневных норм не требует подтверждения коэффициентов и не пересчитывает потребность.

5.3.2. movement_lines — Живые строки перемещений

Одна строка файла «Перемещения» с ненулевым количеством и статусом пусто или A. Статус C и прочие статусы не хранятся. При каждой успешной загрузке остатков таблица очищается и заполняется заново. История строк не ведётся. Возраст считается при чтении, в таблицу не пишется.

`stage`: `no_ready` — пустой «Стат. движ.мат.», количество из «Открыто (не включено в ИП)»; `ready` — статус A без транспортного заказа, количество «Вес нетто»; `collected` — статус A с транспортным заказом, количество «Вес нетто». Колонка «В пути» по-прежнему берётся из «Всего поступлений» файла остатков и в эту таблицу не входит.

Необязательные колонки файла: «ТоргДокумент», «Поз. разнарядки», «Пункт отгрузки», «Треб. дата поставки», «Дата создания ИП», «Дата создания ТЗ», «Исх. поставка». Нет колонки — поле `null`.

sql
CREATE TABLE movement_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    warehouse_code INTEGER NOT NULL REFERENCES objects(code) ON DELETE CASCADE,
    product_code INTEGER NOT NULL REFERENCES products(code) ON DELETE CASCADE,
    stage VARCHAR(20) NOT NULL CHECK (stage IN ('no_ready', 'ready', 'collected')),
    trade_document VARCHAR(40),
    outbound_delivery VARCHAR(40),
    line_no VARCHAR(20),
    loading_point VARCHAR(20),
    required_date DATE,
    production_date DATE,
    collection_date DATE,
    quantity_kg NUMERIC(14,2) NOT NULL CHECK (quantity_kg > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_movement_lines_warehouse_product ON movement_lines(warehouse_code, product_code);
CREATE INDEX idx_movement_lines_stage ON movement_lines(stage);

5.4. production_requests — Партии загрузки нормативов (Excel)

Метаданные одной загрузки нормативов из Excel. Обходит коммерческий цикл запросов: роли `pp`, `economist`, `logistics` создают активные нормативы напрямую.

Правила:
- `source` в MVP только `excel_upload`;
- `status` ∈ `active` / `archived` / `cancelled` (при создании всегда `active`);
- `valid_to >= valid_from`; исторический `valid_from` разрешён;
- `client_name` — общий клиент партии, необязателен;
- API `DELETE /production-requests/{id}` удаляет партию **физически**; позиции и связанные нормативы удаляются каскадом (`ON DELETE CASCADE` на items и на `normatives.production_request_item_id`);
- колонка `deleted_at` есть в схеме, но HTTP-удаление её не использует.

sql
CREATE TABLE production_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL DEFAULT gen_random_uuid(),
    source VARCHAR(50) NOT NULL DEFAULT 'excel_upload',
    uploaded_by UUID NOT NULL REFERENCES users(id),
    client_name TEXT,
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE,

    CONSTRAINT ck_production_requests_source CHECK (source IN ('excel_upload')),
    CONSTRAINT ck_production_requests_status CHECK (status IN ('active', 'archived', 'cancelled')),
    CONSTRAINT ck_production_requests_dates CHECK (valid_to >= valid_from)
);

CREATE UNIQUE INDEX uq_production_requests_batch_id ON production_requests(batch_id);
CREATE INDEX idx_production_requests_uploaded_by ON production_requests(uploaded_by);
CREATE INDEX idx_production_requests_status ON production_requests(status);
CREATE INDEX idx_production_requests_deleted_at ON production_requests(deleted_at)
    WHERE deleted_at IS NULL;
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
batch_id	UUID	✅	Уникальный идентификатор партии
source	VARCHAR(50)	✅	`excel_upload`
uploaded_by	UUID	✅	Кто загрузил → users.id
client_name	TEXT	❌	Общий клиент партии (если в строке Excel клиент пуст)
valid_from	DATE	✅	Начало действия нормативов партии
valid_to	DATE	✅	Окончание действия (≥ valid_from)
status	VARCHAR(30)	✅	active / archived / cancelled (по умолчанию active)
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete; HTTP API использует физическое удаление)

5.5. production_request_items — Строки Excel-партии

Каждая валидная строка файла. Внутренний склад ищется по паре `objects.erp_plant_code` + `objects.erp_warehouse_code`; ERP-коды в позиции не сохраняются. Итоговый `client_name`: значение строки, иначе общий клиент партии.

sql
CREATE TABLE production_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_request_id UUID NOT NULL REFERENCES production_requests(id) ON DELETE CASCADE,
    product_code INTEGER NOT NULL REFERENCES products(code),
    warehouse_code INTEGER NOT NULL REFERENCES objects(code),
    quantity DECIMAL(16,6) NOT NULL,
    unit VARCHAR(10) NOT NULL,
    client_name TEXT NOT NULL,
    category CHAR(1) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE,

    CONSTRAINT ck_production_request_items_unit CHECK (unit IN ('шт', 'кг', 'т')),
    CONSTRAINT ck_production_request_items_category CHECK (category IN ('A', 'B', 'C')),
    CONSTRAINT ck_production_request_items_quantity CHECK (quantity > 0)
);

CREATE INDEX idx_production_request_items_request
    ON production_request_items(production_request_id);
CREATE INDEX idx_production_request_items_product_warehouse
    ON production_request_items(product_code, warehouse_code);
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
production_request_id	UUID	✅	Партия → production_requests.id (ON DELETE CASCADE)
product_code	INTEGER	✅	Артикул → products.code
warehouse_code	INTEGER	✅	Склад → objects.code
quantity	DECIMAL(16,6)	✅	Объём (> 0); для т до 6 знаков
unit	VARCHAR(10)	✅	шт / кг / т
client_name	TEXT	✅	Итоговый клиент (строка или общий клиент партии)
category	CHAR(1)	✅	Снимок категории продукта на момент загрузки
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Дата удаления (soft delete)

При частично успешном импорте в таблицы попадают только валидные строки. Если валидных строк нет, партия не создаётся.

5.6. actual_shipments — Фактическая реализация

Строка отгрузки клиенту. Загружается из Excel (`POST /logistics/actual-shipments/upload`) ролями `pp`, `economist`, `logistics`, `admin`. Без `confirm=true` файл только проверяется. Подтверждение вставляет новые транспортные заказы. Если у номера изменился набор «артикул + вес нетто», прежние живые строки получают `deleted_at`, а строки файла пишутся вместо них. Совпавший набор повторно не пишется. Строка без номера транспортного заказа не сохраняется. Заказы, которых нет в файле, не меняются. Список строки с `deleted_at` не показывает. Отдельного HTTP-удаления нет.

sql
CREATE TABLE actual_shipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id),
    product_code INTEGER NOT NULL REFERENCES products(code),
    quantity DECIMAL(12,2) NOT NULL CHECK (quantity > 0),
    unit VARCHAR(10) NOT NULL CHECK (unit IN ('шт', 'кг', 'т')),
    shipment_date DATE NOT NULL,
    loading_point VARCHAR(10) NOT NULL,
    invoice_number VARCHAR(25),
    route VARCHAR(50),
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_actual_shipments_client ON actual_shipments (client_id);
CREATE INDEX idx_actual_shipments_product ON actual_shipments (product_code);
CREATE INDEX idx_actual_shipments_date ON actual_shipments (shipment_date);
CREATE INDEX idx_actual_shipments_client_date ON actual_shipments (client_id, shipment_date);
CREATE INDEX idx_actual_shipments_loading_point ON actual_shipments (loading_point);
CREATE INDEX idx_actual_shipments_invoice ON actual_shipments (invoice_number);

Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
client_id	UUID	✅	Клиент → clients.id (КССС из файла)
product_code	INTEGER	✅	Артикул → products.code
quantity	DECIMAL(12,2)	✅	Вес нетто в килограммах, больше 0
unit	VARCHAR(10)	✅	Для новых строк всегда кг. Старые строки могут хранить шт / т
shipment_date	DATE	✅	Дата фактического ОМ
loading_point	VARCHAR(10)	✅	Код пункта отгрузки из ERP. По нему позже определяется склад
invoice_number	VARCHAR(25)	❌	Транспортный заказ. Ключ сверки при загрузке. Пустое значение допустимо у старых строк; новая загрузка такие строки не создаёт
route	VARCHAR(50)	❌	Описание маршрута
uploaded_by	UUID	❌	Кто подтвердил загрузку → users.id
created_at	TIMESTAMP	✅	Дата создания
updated_at	TIMESTAMP	✅	Дата обновления
deleted_at	TIMESTAMP	❌	Soft delete. Проставляется, когда загрузка заменяет транспортный заказ. В списке и в расчётах строка скрыта

Окно согласования считает по этой таблице среднемесячную реализацию за предыдущие 6 календарных месяцев (текущий месяц не входит), тем же правилом, что расчёт оптимального запаса. Паллетный порог не применяется. Склад берётся из активного неудалённого `objects.loading_point`. Поля `coverage` остаются тремя срезами запрошенного артикула: клиент + артикул + склад, артикул + склад по всем клиентам, артикул по всем таким складам. Делитель покрытия в интерфейсе — сумма клиента по запрошенному артикулу и связанным с этого склада. Формулы и перевод в единицу позиции — в API, раздел 4.1.

5.7. Аналитика запасов — чтение без новой таблицы

Страница `/analytics` и `GET /analytics/stock-dynamics` не добавляют таблиц. Ряды графика считаются из уже существующих:

- нормативный запас — `normatives.quantity` на дату. Коммерческая строка действует с `normatives.valid_from` по `expiry_date`. Строка Excel-партии действует с `production_requests.valid_from` по `expiry_date` при `status = active`. Подразделение — `clients.department_id` через `normatives.client_id`;
- доступный остаток — `available_balances_history.available` на `snapshot_date`. Снимок не привязан к клиенту;
- фактический остаток — `available_balances_history.full_stock` на `snapshot_date`, с теми же полосами, что у доступного остатка: на неделе минимум и максимум, на месяце ещё медиана, на дне итог дня. День без слепка в минимум и максимум не входит. Дата, где `full_stock` во всех строках равен нулю, тоже пропускается. По умолчанию линии скрыты;
- фактическая реализация — сумма `actual_shipments.quantity` за месяц, неделю или день, без накопления. Склад отгрузки определяется по `objects.loading_point`. Доступный остаток на графике: на месяце — минимум, медиана и максимум дневных остатков, на неделе — только минимум и максимум, на дне — запас этого дня. Отрицательный остаток снимка перед этим считается как ноль. Под графиком — сводка шести последних месяцев: медианный остаток, сумма реализации и средний дневной норматив. На неделе норматив делится на 4, на дне — на 28.

Чекбоксы страницы (LOG-061) не добавляют таблиц. `GET /analytics/filters` читает `actual_shipments` за шесть календарных месяцев, включая текущий, и соединяет их с `clients` (неудалённые) и `objects` (активный неудалённый склад с тем же `loading_point`). Сумма строки — килограммы. `client_ids` в динамике ограничивает только `actual_shipments`. `warehouse_codes` ограничивает `normatives.warehouse_code`, `available_balances_history.warehouse_code` и отгрузки по `loading_point` выбранных складов. Нет параметра — фильтр не применяется. `stock_product_codes` ограничивает `available_balances_history.product_code` и `actual_shipments.product_code` отмеченной цепочкой родственников (`parent_code` / `children_code`). Норматив остаётся на одном `product_code`.

`GET /analytics/clients/{id}` тоже не добавляет таблиц и не читает остатки. Для обычного клиента норматив — `normatives` этого `client_id`, реализация — `actual_shipments` этого клиента. Для группы и участника оба ряда читаются по корзине группы. Параметр `member_ids` оставляет в корзине карточку группы и отмеченных участников. Склад отгрузки — активный неудалённый `objects.loading_point`. Пункт без такого склада в склад не склеивается. Среднемесячная — предыдущие 6 календарных месяцев без текущего. Родственники (`parent_code` / `children_code`) в норматив не склеиваются; в среднемесячную артикула и среза входят только при `include_related`. Формулы — в API, раздел 6.11.5.

`GET /dashboard/summary` дополнительно отдаёт `total_full_stock` и `total_available`: суммы `full_stock` и `available` в тоннах. Без `warehouse_code` / `department_id` / дат — все текущие `available_balances`. Склад режет по `warehouse_code`. Подразделение оставляет только пары склад + артикул из действующих НЗ (`normatives` → `clients.department_id`). `date_from` / `date_to` читают последний `available_balances_history.snapshot_date` в диапазоне; без дат история не используется. `unit` на эти два поля не действует.

Единица графика — тонны (`products.weight_kg`). Подробности агрегации по дню, неделе и месяцу — в API, раздел 6.11.

6. ТАБЛИЦА ДЛЯ БУДУЩЕГО АГЕНТА
6.1. events — События агента и журнал действий
Та же таблица обслуживает будущего агента логиста и `GET /admin/audit`. Чтения (GET) и выход не пишутся. Успешный вход пишется как `user_logged_in`. Неудачный вход и обновление токена не пишутся. Смена срока активного норматива (`PATCH /requests/{id}/expiry-date`, все роли кроме `guest`) пишется как `request_expiry_changed`: в `details` лежат `old_expiry_date` и `expiry_date`. Подпись объекта (`entity_label`) собирается на бэкенде в момент действия и кладётся в `details.label`, чтобы карточка оставалась читаемой после удаления. У запросов нет порядкового номера: подпись имеет вид `Запрос (ООО Ромашка)`. Возобновление пишет `request_resumed`. Перевод норматива из `active` в `expired` при чтении списка, карточки или выгрузки пишет `normative_expired` один раз: `user_id` пустой, в `details` есть `expiry_date`. У продукта и объекта первичный ключ — целочисленный `code`, поэтому `entity_id` для них пустой, а код лежит в `details.code`.

sql
CREATE TABLE events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN (
        'request_created',
        'request_submitted',
        'request_approved',
        'request_rejected',
        'request_deleted',
        'request_expiry_changed',
        'request_resumed',
        'normative_active',
        'normative_expired',
        'deficit_detected',
        'deficit_resolved',
        'normative_replaced_by_name',
        'user_logged_in',
        'user_registered',
        'user_updated',
        'user_deleted',
        'password_changed',
        'product_created',
        'product_updated',
        'product_deleted',
        'client_created',
        'client_updated',
        'client_deleted',
        'object_created',
        'object_updated',
        'object_deleted',
        'balances_uploaded',
        'actual_shipments_uploaded',
        'production_request_uploaded',
        'export_generated'
    )),
    request_id UUID REFERENCES requests(id),
    payload JSONB NOT NULL,
    processed BOOLEAN DEFAULT false,
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    entity_type VARCHAR(50),
    entity_id UUID,
    details JSONB
);

CREATE INDEX idx_events_processed ON events(processed) WHERE processed = false;
CREATE INDEX idx_events_request_id ON events(request_id);
CREATE INDEX idx_events_created_at ON events(created_at);
CREATE INDEX idx_events_user_id ON events(user_id);
CREATE INDEX idx_events_entity ON events(entity_type, entity_id);
Поля:

Поле	Тип	Обязательное	Описание
id	UUID	✅	Идентификатор (PK)
event_type	VARCHAR(50)	✅	Тип события
request_id	UUID	❌	Запрос → requests.id
payload	JSONB	✅	Данные события (гибкая структура)
processed	BOOLEAN	✅	Обработано (по умолчанию false)
processed_at	TIMESTAMP	❌	Дата обработки
created_at	TIMESTAMP	✅	Дата создания
user_id	UUID	❌	Автор действия → users.id
entity_type	VARCHAR(50)	❌	request / product / client / object / user / normative / upload
entity_id	UUID	❌	Идентификатор сущности, если он UUID
details	JSONB	❌	Подпись `label` и дополнительные поля журнала
7. ФУНКЦИИ
7.1. Пересчет единиц (шт ↔ т)
sql
-- Пересчет количества в тонны
CREATE OR REPLACE FUNCTION convert_to_tons(
    p_product_code INTEGER,
    p_quantity_units DECIMAL(12,2)
) RETURNS DECIMAL(12,2) AS $$
DECLARE
    v_weight DECIMAL(12,4);
BEGIN
    SELECT weight_kg INTO v_weight
    FROM products
    WHERE code = p_product_code;

    RETURN (p_quantity_units * v_weight) / 1000;
END;
$$ LANGUAGE plpgsql;

-- Пересчет количества в штуки
CREATE OR REPLACE FUNCTION convert_to_units(
    p_product_code INTEGER,
    p_quantity_tons DECIMAL(12,2)
) RETURNS DECIMAL(12,2) AS $$
DECLARE
    v_weight DECIMAL(12,4);
BEGIN
    SELECT weight_kg INTO v_weight
    FROM products
    WHERE code = p_product_code;

    RETURN (p_quantity_tons * 1000) / v_weight;
END;
$$ LANGUAGE plpgsql;
7.2. Поиск по цепочке родственных артикулов
Для расчета норматива и остатка по всем родственным артикулам:

sql
CREATE OR REPLACE FUNCTION get_related_products(
    p_product_code INTEGER
) RETURNS TABLE(product_code INTEGER) AS $$
BEGIN
    RETURN QUERY
    WITH RECURSIVE product_tree AS (
        -- Базовый уровень: искомый код
        SELECT code, parent_code, children_code, 1 AS level
        FROM products
        WHERE code = p_product_code
          AND deleted_at IS NULL

        UNION ALL

        -- Вверх по цепочке (parent_code)
        SELECT p.code, p.parent_code, p.children_code, pt.level + 1
        FROM products p
        JOIN product_tree pt ON p.code = pt.parent_code
        WHERE p.deleted_at IS NULL

        UNION ALL

        -- Вниз по цепочке (children_code)
        SELECT p.code, p.parent_code, p.children_code, pt.level + 1
        FROM products p
        JOIN product_tree pt ON p.code = pt.children_code
        WHERE p.deleted_at IS NULL
    )
    SELECT DISTINCT code
    FROM product_tree
    WHERE code != p_product_code;
END;
$$ LANGUAGE plpgsql;
7.3. Расчет норматива для продукта
sql
CREATE OR REPLACE FUNCTION calculate_normative(
    p_product_code INTEGER,
    p_warehouse_code INTEGER
) RETURNS DECIMAL(12,2) AS $$
DECLARE
    v_monthly_consumption DECIMAL(12,2);
    v_category CHAR(1);
    v_long_distance BOOLEAN;
    v_result DECIMAL(12,2);
BEGIN
    SELECT monthly_consumption, category
    INTO v_monthly_consumption, v_category
    FROM products
    WHERE code = p_product_code
      AND deleted_at IS NULL;

    IF v_monthly_consumption IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(long_distance, false) INTO v_long_distance
    FROM objects
    WHERE code = p_warehouse_code
      AND deleted_at IS NULL;

    -- Коэффициент удаленности: false → 1, true → 1.5
    -- Коэффициент категории: A=1, B=1.5, C=2
    v_result := v_monthly_consumption *
        CASE WHEN v_long_distance THEN 1.5 ELSE 1 END *
        CASE v_category
            WHEN 'A' THEN 1
            WHEN 'B' THEN 1.5
            WHEN 'C' THEN 2
        END;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql;
7.4. Автоматическое истечение нормативов

День `expiry_date` ещё действует. Со следующего календарного дня (`expiry_date` раньше сегодня, та же дата, что у чтения нормативов) чтение списка запросов, карточки и выгрузки переводит нормативный запрос из `active` в `expired` и один раз пишет событие `normative_expired`. Повторное чтение событие не дублирует. Разовые запросы не меняются. Строки `normatives` остаются: срез на дату по-прежнему находит их внутри `valid_from`…`expiry_date`.

Функция `expire_normatives()` из ранней миграции в этот переход не входит: она ещё помечала нормативы удалёнными. Её не вызывают.

8. ВЬЮ ДЛЯ ЛОГИСТА

Дашборд API (`GET /logistics/normative/dashboard`) **не** читает `deficit_view`. Расчёт выполняется в `app.services.logistics_normative.collect_deficit_rows`: для Excel-нормативов дополнительно проверяются `production_requests.status = 'active'` и `valid_from <= CURRENT_DATE`. Представление ниже — SQL-задел из ранних миграций (без `valid_from`).

8.1. Дефицит по складу
sql
CREATE OR REPLACE VIEW deficit_view AS
SELECT
    n.warehouse_code,
    o.name AS warehouse_name,
    n.product_code,
    p.name AS product_name,
    p.category,
            n.quantity AS normative_quantity,
            n.quantity
                * CASE p.category WHEN 'A' THEN 1 WHEN 'B' THEN 1.5 WHEN 'C' THEN 2 ELSE 1 END
                * CASE WHEN o.long_distance THEN 1.5 ELSE 1 END
                AS requirement,
            n.unit AS normative_unit,
            COALESCE(ab.available, 0) AS available,
            COALESCE(ab.plan, 0) AS plan,
            COALESCE(ab.unit, 'шт') AS fact_unit,
            (
                n.quantity
                * CASE p.category WHEN 'A' THEN 1 WHEN 'B' THEN 1.5 WHEN 'C' THEN 2 ELSE 1 END
                * CASE WHEN o.long_distance THEN 1.5 ELSE 1 END
                - COALESCE(ab.plan, 0)
            ) AS deficit,
            n.expiry_date,
            n.client_name,
            CASE
                WHEN (
                    n.quantity
                    * CASE p.category WHEN 'A' THEN 1 WHEN 'B' THEN 1.5 WHEN 'C' THEN 2 ELSE 1 END
                    * CASE WHEN o.long_distance THEN 1.5 ELSE 1 END
                    - COALESCE(ab.plan, 0)
                ) > 0 THEN 'warning'
                ELSE 'ok'
            END AS status
FROM normatives n
JOIN objects o ON n.warehouse_code = o.code
JOIN products p ON n.product_code = p.code
LEFT JOIN available_balances ab ON n.warehouse_code = ab.warehouse_code AND n.product_code = ab.product_code
WHERE n.deleted_at IS NULL
  AND n.expiry_date >= CURRENT_DATE
  AND (
        n.quantity
        * CASE p.category WHEN 'A' THEN 1 WHEN 'B' THEN 1.5 WHEN 'C' THEN 2 ELSE 1 END
        * CASE WHEN o.long_distance THEN 1.5 ELSE 1 END
        - COALESCE(ab.plan, 0)
      ) > 0;
8.2. Нормативы на дату
sql
CREATE OR REPLACE VIEW normatives_on_date AS
SELECT
    n.warehouse_code,
    o.name AS warehouse_name,
    n.product_code,
    p.name AS product_name,
    n.quantity,
    n.unit,
    n.client_name,
    n.expiry_date,
    n.category,
    n.created_at,
    (SELECT SUM(n2.quantity)
     FROM normatives n2
     WHERE n2.warehouse_code = n.warehouse_code
       AND n2.product_code = n.product_code
       AND n2.created_at <= :target_date
       AND n2.expiry_date >= :target_date
       AND n2.deleted_at IS NULL
    ) AS total_normative_on_date
FROM normatives n
JOIN objects o ON n.warehouse_code = o.code
JOIN products p ON n.product_code = p.code
WHERE n.deleted_at IS NULL;

8.3. Ежедневная агрегация нормативов (`mv_normative_daily`)

Материализованное представление для дашборда (LOG-024). Группирует **действующие** нормативы (`deleted_at IS NULL`, `expiry_date >= CURRENT_DATE`) по дате создания записи.

sql
CREATE MATERIALIZED VIEW mv_normative_daily AS
SELECT
    n.created_at::date AS snapshot_date,
    n.warehouse_code,
    o.name AS warehouse_name,
    n.product_code,
    p.name AS product_name,
    p.category,
    SUM(n.quantity) AS total_normative,
    COUNT(DISTINCT n.id) AS count_active
FROM normatives n
JOIN objects o ON n.warehouse_code = o.code
JOIN products p ON n.product_code = p.code
WHERE n.deleted_at IS NULL
  AND n.expiry_date >= CURRENT_DATE
GROUP BY
    n.created_at::date,
    n.warehouse_code,
    o.name,
    n.product_code,
    p.name,
    p.category;

CREATE INDEX idx_mv_normative_daily
    ON mv_normative_daily(snapshot_date, warehouse_code, product_code);

CREATE OR REPLACE FUNCTION refresh_mv_normative_daily_job()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW mv_normative_daily;
END;
$$ LANGUAGE plpgsql;
Обновление:
- после `POST /logistics/normative/upload` (Python вызывает `refresh_mv_normative_daily_job()`);
- statement-level триггер `trg_refresh_mv_normative_daily_on_balances` на `available_balances`;
- ежедневный cron: `SELECT refresh_mv_normative_daily_job();`

Эндпоинты `/dashboard/*` считают агрегаты по живым таблицам. Сводка и исключения — те же фильтры активных НЗ, что у логиста (включая партии `production_requests`). График динамики растягивает НЗ на весь срок действия (коммерческий: `normatives.valid_from`…`expiry_date`; Excel: `production_requests.valid_from`…`expiry_date`) и переводит количество в кг/т через `weight_kg`. MV — кэш для аналитики и быстрых срезов по `snapshot_date`.

9. ТРИГГЕРЫ
9.1. Автоматическое создание события при создании запроса
sql
CREATE OR REPLACE FUNCTION trigger_request_created_event()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO events (event_type, request_id, payload)
    VALUES (
        'request_created',
        NEW.id,
        jsonb_build_object(
            'request_type', NEW.request_type,
            'client_name', NEW.client_name,
            'initiator_id', NEW.initiator_id
        )
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER request_created_event
AFTER INSERT ON requests
FOR EACH ROW
EXECUTE FUNCTION trigger_request_created_event();
9.2. Автоматическое создание норматива при утверждении
sql
CREATE OR REPLACE FUNCTION trigger_create_normative()
RETURNS TRIGGER AS $$
DECLARE
    item RECORD;
    v_category CHAR(1);
BEGIN
    -- Только для нормативных запросов
    IF NEW.request_type != 'normative' THEN
        RETURN NEW;
    END IF;

    -- Только при утверждении
    IF NEW.status = 'active' AND OLD.status = 'economy_check' THEN
        FOR item IN
            SELECT
                ri.product_code,
                ri.warehouse_code,
                COALESCE(ri.quantity_approved, ri.quantity_requested) AS quantity,
                ri.unit,
                NEW.client_name,
                NEW.expiry_date
            FROM request_items ri
            WHERE ri.request_id = NEW.id
        LOOP
            -- Получаем категорию продукта
            SELECT category INTO v_category
            FROM products
            WHERE code = item.product_code;

            INSERT INTO normatives (
                request_id,
                product_code,
                warehouse_code,
                quantity,
                unit,
                client_name,
                expiry_date,
                category
            ) VALUES (
                NEW.id,
                item.product_code,
                item.warehouse_code,
                item.quantity,
                item.unit,
                item.client_name,
                item.expiry_date,
                v_category
            );
        END LOOP;

        -- Создаем событие
        INSERT INTO events (event_type, request_id, payload)
        VALUES (
            'normative_active',
            NEW.id,
            jsonb_build_object(
                'expiry_date', NEW.expiry_date,
                'client_name', NEW.client_name
            )
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER create_normative_on_approve
AFTER UPDATE OF status ON requests
FOR EACH ROW
WHEN (NEW.status = 'active' AND OLD.status = 'economy_check')
EXECUTE FUNCTION trigger_create_normative();
10. МИГРАЦИИ (ПОРЯДОК СОЗДАНИЯ)

Фактические файлы Alembic (`backend/migrations/versions/`):

| № | Файл | Содержание |
|---|------|------------|
| 1 | `0001_create_tables.py` | Все таблицы |
| 2 | `0002_create_indexes.py` | Индексы |
| 3 | `0003_functions_views_triggers.py` | Функции, представления, триггеры |
| 4 | `0004_one_time_execute_fields.py` | `requests.executed_by`, `order_number`, `executed_comment` |
| 5 | `0005_product_admin_fields.py` | `products`: gtin, mark_control, last_modified_*; `audit_log` |
| 6 | `0006_object_admin_fields.py` | `objects.last_modified_by`, `last_modified_at` |
| 7 | `0007_object_erp_fields.py` | `objects`: erp_plant_code, erp_warehouse_code, loading_point |
| 8 | `0008_balances_available_plan.py` | `available_balances`: quantity → available, +plan |
| 9 | `0009_balance_unit_kg.py` | `available_balances.unit`: шт, т, ШТ, КГ |
| 10 | `0010_product_gtin_parent_relax.py` | products: снять UNIQUE с gtin, снять FK parent/children |
| 11 | `0011_sync_metadata.py` | `sync_metadata` |
| 12 | `0012_drop_unused_request_statuses.py` / `0012_object_uniqueness.py` | CHECK статусов; уникальность ERP-полей |
| 13 | `0013_seed_users_objects.py` | Начальные пользователи и объекты |
| 14 | `0014_drop_rework_statuses.py` | Повторная очистка статусов `pp_rework` / `economy_rework` |
| 15 | `0015_object_long_distance.py` | `objects.long_distance`; формула потребности в `calculate_normative` и `deficit_view` |
| 16 | `0016_departments.py` | Таблица `departments`; `users.department_id`; `requests.department_id` |
| 17 | `0017_production_requests.py` | `production_requests`, `production_request_items`; `normatives.request_id` nullable; `production_request_item_id`; unit `шт`/`кг`/`т` |
| 18 | `0018_drop_normative_trigger.py` | Удаление триггера `create_normative_on_approve` |
| 19 | `0019_params.py` | Таблица `params`; формулы `calculate_normative` / `deficit_view` читают коэффициенты |
| 20 | `0020_pallet_qty.py` | `products.pallet_qty` — опциональная поддонная норма |
| 21 | `0021_request_qty_scale.py` | `request_items` / `request_item_history` quantity: DECIMAL(12,5) |
| 22 | `0022_request_qty_6dp.py` | количества запроса в тоннах: DECIMAL(12,6) |
| 23 | `0023_prod_qty_scale.py` | `production_request_items` / `normatives.quantity`: DECIMAL(16,6) |
| 24 | `0024_mv_normative_daily.py` | `mv_normative_daily`, индекс, refresh-функция, триггер на `available_balances` |
| 25 | `0025_clients.py` | Справочник `clients`, `client_id` у запросов и нормативов |
| 26 | `0026_available_balances_history.py` | Дневные снимки `available_balances_history` |
| 27 | `0027_actual_shipments.py` | Фактическая реализация `actual_shipments` |
| 28 | `0028_actual_shipments_loading_point.py` | `actual_shipments.loading_point` |
| 29 | `0029_balance_extended_fields.py` | `available_balances`: full_stock, on_way, no_ready, ready, collected, unit `кг`; `available_balances_history.full_stock` |
| 30 | `0030_auto_complete_previous.py` | `requests.auto_complete_previous` |
| 31 | `0031_normative_valid_from.py` | `normatives.valid_from` |
| 32 | `0032_coverage_months.py` | `params.coverage_high_months`, `params.coverage_low_months` |
| 33 | `0033_item_rejected.py` | `request_items.rejected`; история позиции принимает поле `rejected` |
| 34 | `0034_admin_role_and_activity.py` | Роль `admin`, пользователь `admin` / `password`. Если `admin@company.ru` занят, почта `standart-reserve-admin@company.ru`. Колонки журнала в `events` |
| 35 | `0035_request_expiry_changed.py` | Тип события `request_expiry_changed` в журнале |
| 36 | `0036_user_logged_in.py` | Тип события `user_logged_in` в журнале |
| 37 | `0037_client_groups.py` | `clients.is_group`, `clients.group_id`. Группа — карточка, у которой ИНН равен КССС |
| 38 | `0038_production_lead_time.py` | `params.production_days_a/b/c`; таблица `movement_lines` |
| 39 | `0039_shipment_lead_time.py` | `params.shipment_ideal_days`, `shipment_normal_days`, `shipment_breach_days`; `movement_lines.production_date` |
| 40 | `0040_outbound_delivery.py` | `movement_lines.outbound_delivery` — «Исх. поставка» |
| 41 | `0041_collection_lead_time.py` | `params.collection_ideal_days`, `collection_normal_days`, `collection_breach_days`; `movement_lines.collection_date` |
| 42 | `0042_request_resume.py` | Возврат отклонённого норматива: счётчики этапов, `request_items.deleted_at` и `pp_rejected`, журнал `request_decisions`, событие `request_resumed` |
| 43 | `0043_actual_shipments_invoice_idx.py` | Индекс `actual_shipments.invoice_number` |

Таблица `clients` в ER-диаграмме выше не повторяется. Поля, связи и правило группы — `docs/CLIENTS_SPEC.MD` §2. Слово «группа» там — несколько юрлиц на одной карточке. «Группа артикулов» на дашборде логиста — это `parent_code` / `children_code`, другая сущность.

Начальные пользователи и объекты заполняются скриптом `backend/scripts/seed_data.py`, а не миграцией.

11. НАЧАЛЬНЫЕ ДАННЫЕ
После `alembic upgrade head` и `python scripts/seed_data.py` в БД есть пользователи и объекты. Продукты, запросы, нормативы, остатки пустые (`sync_metadata` — служебная строка `id=1`).

Пароль всех пользователей: `password`.

sql
-- Подразделения
INSERT INTO departments (id, name) VALUES
('66111111-1111-1111-1111-111111111111', 'Коммерческий отдел'),
('66222222-2222-2222-2222-222222222222', 'Планирование производства'),
('66333333-3333-3333-3333-333333333333', 'Экономический отдел'),
('66444444-4444-4444-4444-444444444444', 'Логистика');

-- Пользователи
INSERT INTO users (id, username, email, full_name, role, department, department_id) VALUES
('11111111-1111-1111-1111-111111111111', 'commercial', 'commercial@company.ru', 'Иванов Иван', 'commercial', 'Коммерческий отдел', '66111111-1111-1111-1111-111111111111'),
('22222222-2222-2222-2222-222222222222', 'pp', 'pp@company.ru', 'Петров Петр', 'pp', 'Планирование производства', '66222222-2222-2222-2222-222222222222'),
('33333333-3333-3333-3333-333333333333', 'economist', 'economist@company.ru', 'Сидоров Сидор', 'economist', 'Экономический отдел', '66333333-3333-3333-3333-333333333333'),
('44444444-4444-4444-4444-444444444444', 'logistics', 'logistics@company.ru', 'Кузнецов Кузьма', 'logistics', 'Логистика', '66444444-4444-4444-4444-444444444444'),
('55555555-5555-5555-5555-555555555555', 'guest', 'guest@company.ru', 'Смирнов Гость', 'guest', NULL, NULL),
('66666666-6666-6666-6666-666666666666', 'admin', 'admin@company.ru', 'Администратор', 'admin', 'Логистика', '66444444-4444-4444-4444-444444444444');

-- Заводы
INSERT INTO objects (code, name, city, region, type, erp_plant_code, erp_warehouse_code, loading_point) VALUES
(2420, 'ТПП Волгоград', 'Волгоград', 'Волгоградская область', 'plant', 2420, 'F001', '2420'),
(2421, 'ТПП Пермь', 'Пермь', 'Пермский край', 'plant', 2421, 'F001', '2421'),
(2422, 'ТПП Торжок', 'Торжок', 'Тверская область', 'plant', 2422, 'F001', '2422'),
(2423, 'Тюменский филиал', 'Богандинский', 'Тюменская область', 'plant', 2423, 'F001', '2423');

-- Склады
INSERT INTO objects (code, name, city, region, type, erp_plant_code, erp_warehouse_code, loading_point) VALUES
(2401002, 'ЛогЛаб Санкт-Петербург', 'Санкт-Петербург', 'Ленинградская область', 'warehouse', 2401, 'F002', '2R02'),
(2401004, 'ЛогЛаб Нижний Новгород', 'Дзержинск', 'Нижегородская область', 'warehouse', 2401, 'F004', '2R04'),
(2401005, 'ЛогЛаб Солнечногорск', 'Солнечногорск', 'Московская область', 'warehouse', 2401, 'F005', '2R05'),
(2401006, 'ЛогЛаб Краснодар', 'Краснодар', 'Краснодарский край', 'warehouse', 2401, 'F006', '2R06'),
(2401010, 'ЛогЛаб Екатеринбург', 'Екатеринбург', 'Свердловская область', 'warehouse', 2401, 'F010', '2R10'),
(2401011, 'ЛогЛаб Новосибирск', 'Новосибирск', 'Новосибирская область', 'warehouse', 2401, 'F011', '2R11'),
(2401015, 'ЛогЛаб Калининград', 'Калининград', 'Калининградская область', 'warehouse', 2401, 'F015', '2R15'),
(2401016, 'ЛогЛаб Ростов-на-Дону', 'Ростов-на-Дону', 'Ростовская область', 'warehouse', 2401, 'F016', '2R16'),
(2401017, 'ЛогЛаб Тюмень', 'Тюмень', 'Тюменская область', 'warehouse', 2401, 'F017', '2R17'),
(2401018, 'ЛогЛаб Иркутск', 'Иркутск', 'Иркутская область', 'warehouse', 2401, 'F018', '2R18'),
(2401025, 'ЛогЛаб Хабаровск', 'Хабаровск', 'Хабаровский край', 'warehouse', 2401, 'F025', '2R25');

12. КЛЮЧЕВЫЕ ЗАПРОСЫ
12.1. Расчет норматива для продукта
sql
SELECT calculate_normative(10001, 2001);
12.2. Дефицит по складу
sql
SELECT *
FROM deficit_view
WHERE warehouse_code = 2001;
12.3. Нормативы на дату
sql
SELECT *
FROM normatives_on_date(:target_date)
WHERE warehouse_code = 2001;
12.4. Все родственные артикулы
sql
SELECT * FROM get_related_products(10001);
12.5. Суммарный норматив по складу и артикулу на дату
sql
SELECT
    warehouse_code,
    product_code,
    SUM(quantity) AS total_normative
FROM normatives
WHERE warehouse_code = 2001
  AND product_code = 10001
  AND created_at <= :target_date
  AND expiry_date >= :target_date
  AND deleted_at IS NULL
GROUP BY warehouse_code, product_code;
13. ПРИМЕЧАНИЯ ПО MVP
Элемент	Статус в MVP
Таблица tariffs	❌ Удалена. Будет замена через API (не MVP)
Таблица available_balances	✅ Два Excel: доступные остатки и перемещения (`full_stock`, `on_way`, `no_ready`, `ready`, `collected`, `plan`)
Таблица movement_lines	✅ Живые строки последней загрузки «Перемещений»; возраст читается из `params`
Таблица available_balances_history	✅ Дневной снимок при каждой загрузке остатков
Таблица actual_shipments	✅ Фактическая реализация, Excel с предпросмотром
Аналитика запасов	✅ Чтение normatives, available_balances_history и actual_shipments, без новой таблицы (LOG-054, чекбоксы LOG-061). Срез клиента — `GET /analytics/clients/{id}`, без остатков (LOG-071)
Покрытие в согласовании	✅ Три чтения: связанные артикулы, нормативы запрошенных кодов, отгрузки группы; месяцы считаются в интерфейсе, границы — в `params` (LOG-055)
Таблица events	✅ Агент логиста и журнал действий `GET /admin/audit` (роль `admin`)
Таблица request_item_history	✅ История изменений
Истечение запроса (`active` → `expired`)	✅ При чтении списка, карточки и выгрузки. Строки `normatives` не удаляются
Функция get_related_products()	✅ Для расчета по цепочке артикулов
Коэффициент удаленности	✅ `objects.long_distance`: false → ×1, true → ×1,5
Таблицы production_requests / production_request_items	✅ Excel-загрузка нормативов (роли pp, economist, logistics, admin)
mv_normative_daily	✅ Ежедневная агрегация действующих НЗ для дашборда

14. ПРОИЗВОДСТВЕННЫЕ ЗАПРОСЫ — СМ. §5.4–5.5

Полные DDL — в разделах 5.4 и 5.5. Кратко: партия Excel создаёт `production_requests` + `production_request_items` и активные `normatives` с `request_id IS NULL`. Удаление партии каскадно снимает позиции и нормативы. Миграция: `0017_production_requests.py`.

Версия: 2.18
Дата: 24.11.2026
Статус: Утверждена