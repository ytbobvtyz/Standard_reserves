from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import DecimalNumber

COEFF_STEP = Decimal("0.1")
COEFF_MIN = Decimal("1")
COEFF_MAX = Decimal("3")
COVERAGE_STEP = Decimal("0.1")
COVERAGE_MIN = Decimal("0.1")
COVERAGE_MAX = Decimal("36")
DEFAULT_COVERAGE_HIGH_MONTHS = Decimal("2.0")
DEFAULT_COVERAGE_LOW_MONTHS = Decimal("4.0")
DEFAULT_PRODUCTION_DAYS_A = 10
DEFAULT_PRODUCTION_DAYS_B = 20
DEFAULT_PRODUCTION_DAYS_C = 60
DEFAULT_SHIPMENT_IDEAL_DAYS = 3
DEFAULT_SHIPMENT_NORMAL_DAYS = 7
DEFAULT_SHIPMENT_BREACH_DAYS = 14
DEFAULT_COLLECTION_IDEAL_DAYS = 1
DEFAULT_COLLECTION_NORMAL_DAYS = 3
DEFAULT_COLLECTION_BREACH_DAYS = 7
PRODUCTION_DAYS_MIN = 1
PRODUCTION_DAYS_MAX = 365


def validate_coefficient(value: Decimal) -> Decimal:
    quantized = Decimal(str(value)).quantize(COEFF_STEP)
    scaled = Decimal(str(value)) * 10
    if abs(scaled - scaled.to_integral_value()) > Decimal("0.0000001"):
        raise ValueError("Коэффициент должен быть от 1 до 3 с шагом 0,1")
    if quantized < COEFF_MIN or quantized > COEFF_MAX:
        raise ValueError("Коэффициент должен быть от 1 до 3 с шагом 0,1")
    return quantized


def validate_coverage_months(value: Decimal) -> Decimal:
    quantized = Decimal(str(value)).quantize(COVERAGE_STEP)
    scaled = Decimal(str(value)) * 10
    if abs(scaled - scaled.to_integral_value()) > Decimal("0.0000001"):
        raise ValueError("Покрытие задаётся с шагом 0,1 месяца")
    if quantized < COVERAGE_MIN or quantized > COVERAGE_MAX:
        raise ValueError("Покрытие должно быть от 0,1 до 36 месяцев")
    return quantized


class ParamsLastModifiedBy(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    full_name: str


class ParamsResponse(BaseModel):
    category_a: DecimalNumber
    category_b: DecimalNumber
    category_c: DecimalNumber
    remote_warehouse: DecimalNumber
    pallet_multiple: bool
    coverage_high_months: DecimalNumber
    coverage_low_months: DecimalNumber
    production_days_a: int
    production_days_b: int
    production_days_c: int
    shipment_ideal_days: int
    shipment_normal_days: int
    shipment_breach_days: int
    collection_ideal_days: int
    collection_normal_days: int
    collection_breach_days: int
    last_modified_by: ParamsLastModifiedBy | None = None
    last_modified_at: datetime | None = None


class ParamsUpdate(BaseModel):
    category_a: Decimal = Field(...)
    category_b: Decimal = Field(...)
    category_c: Decimal = Field(...)
    remote_warehouse: Decimal = Field(...)
    pallet_multiple: bool
    coverage_high_months: Decimal = Field(...)
    coverage_low_months: Decimal = Field(...)
    production_days_a: int = Field(..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX)
    production_days_b: int = Field(..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX)
    production_days_c: int = Field(..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX)
    shipment_ideal_days: int = Field(
        ..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX
    )
    shipment_normal_days: int = Field(
        ..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX
    )
    shipment_breach_days: int = Field(
        ..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX
    )
    collection_ideal_days: int = Field(
        ..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX
    )
    collection_normal_days: int = Field(
        ..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX
    )
    collection_breach_days: int = Field(
        ..., ge=PRODUCTION_DAYS_MIN, le=PRODUCTION_DAYS_MAX
    )

    @field_validator("category_a", "category_b", "category_c", "remote_warehouse")
    @classmethod
    def check_coefficient(cls, value: Decimal) -> Decimal:
        return validate_coefficient(value)

    @field_validator("coverage_high_months", "coverage_low_months")
    @classmethod
    def check_coverage(cls, value: Decimal) -> Decimal:
        return validate_coverage_months(value)

    @field_validator("production_days_a", "production_days_b", "production_days_c")
    @classmethod
    def check_production_days(cls, value: int) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("Срок производства — целое число дней от 1 до 365")
        return value

    @field_validator(
        "shipment_ideal_days",
        "shipment_normal_days",
        "shipment_breach_days",
    )
    @classmethod
    def check_shipment_days(cls, value: int) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("Срок отгрузки — целое число дней от 1 до 365")
        return value

    @field_validator(
        "collection_ideal_days",
        "collection_normal_days",
        "collection_breach_days",
    )
    @classmethod
    def check_collection_days(cls, value: int) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("Срок сбора — целое число дней от 1 до 365")
        return value

    @model_validator(mode="after")
    def coverage_bounds(self) -> "ParamsUpdate":
        if self.coverage_high_months >= self.coverage_low_months:
            raise ValueError(
                "Граница высокой оборачиваемости должна быть меньше границы разбора"
            )
        if not (
            self.shipment_ideal_days
            < self.shipment_normal_days
            < self.shipment_breach_days
        ):
            raise ValueError(
                "Сроки отгрузки должны расти: идеально, затем нормально, "
                "затем некритичное нарушение"
            )
        if not (
            self.collection_ideal_days
            < self.collection_normal_days
            < self.collection_breach_days
        ):
            raise ValueError(
                "Сроки сбора должны расти: хорошо, затем нормально, затем плохо"
            )
        return self
