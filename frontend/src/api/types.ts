export type UserRole =
  | 'commercial'
  | 'pp'
  | 'economist'
  | 'logistics'
  | 'admin'
  | 'guest'

export type RequestType = 'normative' | 'one_time'
export type RequestStatus =
  | 'draft'
  | 'pp_approved'
  | 'economy_check'
  | 'active'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'executed'
export type Unit = 'шт' | 'кг' | 'т'
export type ObjectType = 'plant' | 'warehouse'

export interface User {
  id: string
  username: string
  full_name: string
  role: UserRole
  department?: string | null
  department_id?: string | null
  email?: string
  last_login_at?: string | null
  is_active?: boolean
}

export interface PaginationMeta {
  page: number
  limit: number
  total: number
}

export interface ApiSuccess<T> {
  status: 'success'
  data: T
  meta?: PaginationMeta
}

export interface ApiErrorBody {
  status: 'error'
  error: {
    code: string
    message: string
    details?: Array<{ field?: string; row?: number; message: string }>
  }
}

export interface LoginData {
  access_token: string
  refresh_token: string
  expires_in: number
  user: User
}

export interface RefreshData {
  access_token: string
  expires_in: number
}

export interface ProductListItem {
  code: number
  name: string
  category: string
  plant_id: number
  plant_name: string
  weight_kg: number
  pallet_qty?: number | null
  monthly_consumption: number | null
  is_active: boolean
  is_analog?: boolean
  description?: string | null
  gtin?: string | null
  mark_control?: boolean
  last_modified_at?: string | null
}

export interface ObjectListItem {
  code: number
  name: string
  city: string
  region?: string | null
  address?: string | null
  type: ObjectType
  erp_plant_code?: number | null
  erp_warehouse_code?: string | null
  loading_point?: string | null
  is_active: boolean
  long_distance?: boolean
  last_modified_at?: string | null
}

export interface ObjectDetail extends ObjectListItem {
  last_modified_by?: {
    id: string
    full_name: string
  } | null
}

export interface ObjectCreatePayload {
  code: number
  name: string
  city: string
  region?: string | null
  address?: string | null
  type: ObjectType
  erp_plant_code?: number | null
  erp_warehouse_code?: string | null
  loading_point?: string | null
  is_active: boolean
  long_distance?: boolean
}

export interface ObjectUpdatePayload {
  name?: string
  city?: string
  region?: string | null
  address?: string | null
  type?: ObjectType
  erp_plant_code?: number | null
  erp_warehouse_code?: string | null
  loading_point?: string | null
  is_active?: boolean
  long_distance?: boolean
}

export interface RequestItemPayload {
  product_code: number
  warehouse_code: number
  quantity_requested: number
  unit: Unit
  comment?: string
}

export interface RequestCreatePayload {
  request_type: RequestType
  client_id: string
  expiry_date?: string | null
  items: RequestItemPayload[]
  comment?: string
  auto_complete_previous?: boolean
}

export interface DraftItemExportInput {
  product_code: number
  warehouse_code?: number | null
  quantity_requested?: number | null
  unit?: 'шт' | 'т' | null
}

export interface DraftItemImportRow {
  product_code: number
  product_name: string
  category: string
  weight_kg: number
  pallet_qty: number | null
  warehouse_code: number
  warehouse_name: string
  long_distance: boolean
  quantity_requested: number
  unit: 'шт' | 'т'
}

export interface DraftItemRowMessage {
  row: number
  message: string
}

export interface DraftItemsImportResult {
  items: DraftItemImportRow[]
  warnings: DraftItemRowMessage[]
}

export interface OptimalCalculateItem {
  product_code: number
  warehouse_code: number
}

export interface OptimalCalculatedItem {
  product_code: number
  warehouse_code: number
  product_name: string
  warehouse_name: string
  category: string
  weight_kg: number
  pallet_qty: number | null
  calculated_quantity: number
  unit: 'кг'
  months_used: number
}

export interface OptimalExistingNormative {
  id: string
  request_id: string | null
  created_at: string
  client_name: string
  quantity: number
  unit: string
  expiry_date: string
  product_code: number
  product_name: string
}

export interface OptimalSkippedItem {
  product_code: number
  warehouse_code: number | null
  product_name: string
  warehouse_name: string
  reason: string
}

export interface OptimalCalculateData {
  client_name: string
  items: OptimalCalculatedItem[]
  existing_normatives: OptimalExistingNormative[]
  skipped_items: OptimalSkippedItem[]
}

export interface RequestListItem {
  id: string
  request_type: RequestType
  status: RequestStatus
  client_name: string
  initiator: User
  department_id?: string | null
  department_name?: string | null
  items_count: number
  total_quantity: number
  expiry_date: string | null
  can_resume?: boolean
  created_at: string
}

export interface RequestItemDetail {
  id: string
  product: {
    code: number
    name: string
    category: string
    weight_kg: number
    pallet_qty?: number | null
  }
  warehouse: {
    code: number
    name: string
    long_distance?: boolean
  }
  quantity_requested: number
  quantity_approved: number | null
  rejected?: boolean
  unit: Unit
  comment: string | null
  category_factor?: number
  long_distance?: boolean
  distance_factor?: number
  requirement?: number
}

export interface RequestHistoryEntry {
  timestamp: string
  action: string
  user_name: string | null
  comment: string | null
}

export interface RequestDetail {
  id: string
  request_type: RequestType
  status: RequestStatus
  client_id?: string
  client_name: string
  initiator: User
  department_id?: string | null
  department_name?: string | null
  initiator_comment: string | null
  comment_pp: string | null
  comment_economy: string | null
  expiry_date: string | null
  auto_complete_previous?: boolean
  order_number?: string | null
  executed_at?: string | null
  executed_comment?: string | null
  executed_by?: User | null
  items: RequestItemDetail[]
  history: RequestHistoryEntry[]
  can_resume?: boolean
  created_at: string
  updated_at: string
}

export interface RequestStatusData {
  id: string
  status: RequestStatus
  updated_at: string
}

export type ApprovalAction = 'approve' | 'reject'

export interface ApprovalItemCoverage {
  existing_nz: number | null
  monthly_sales: number | null
  warehouse_monthly_sales: number | null
  product_monthly_sales: number | null
}

export interface ApprovalRelatedProduct {
  code: number
  name: string
  avg_sales: number
  avg_sales_warehouse: number
  avg_sales_all_warehouses: number
  available?: number
}

export interface ApprovalPendingItem {
  product_code: number
  product_name: string
  warehouse_code: number
  warehouse_name: string
  quantity_requested: number
  quantity_approved: number | null
  rejected?: boolean
  unit: Unit
  pallet_qty?: number | null
  weight_kg?: number | null
  category?: string
  category_factor?: number
  long_distance?: boolean
  distance_factor?: number
  requirement?: number
  coverage?: ApprovalItemCoverage
  avg_sales_client_total?: number | null
  avg_sales_client_related?: number | null
  avg_sales_product_warehouse_total?: number | null
  avg_sales_product_warehouse_related?: number | null
  avg_sales_product_all_warehouses_total?: number | null
  avg_sales_product_all_warehouses_related?: number | null
  related_products?: ApprovalRelatedProduct[]
  sibling_nz?: number | null
  available_total?: number | null
  available_related?: number | null
}

export interface OverlappingRequestRef {
  id: string
  created_at: string
  expiry_date?: string | null
}

export interface ApprovalPendingRequest {
  id: string
  request_type: RequestType
  client_id?: string
  client_name: string
  auto_complete_previous?: boolean
  initiator: User
  items: ApprovalPendingItem[]
  expiry_date?: string | null
  created_at: string
  resumed?: boolean
  rejection_comment?: string | null
  resume_comment?: string | null
}

export interface ApprovalActionPayload {
  action: ApprovalAction
  items?: Array<{
    product_code: number
    warehouse_code: number
    quantity_approved: number
    rejected: boolean
  }>
  comment?: string
  expiry_date?: string
}

export interface ApprovalActionResult {
  id: string
  status: RequestStatus
  pp_approved_at?: string | null
  pp_approved_by?: { id: string; full_name: string } | null
  pp_action?: ApprovalAction | null
  comment_pp?: string | null
  economy_approved_at?: string | null
  economy_approved_by?: { id: string; full_name: string } | null
  economy_action?: ApprovalAction | null
  comment_economy?: string | null
}

export interface ApprovalListParams {
  type?: RequestType
  client_name?: string
  page?: number
  limit?: number
}

export interface RequestListParams {
  type?: RequestType
  status?: RequestStatus
  client_name?: string
  page?: number
  limit?: number
}

export interface DepartmentListItem {
  id: string
  name: string
  is_active: boolean
  users_count?: number
}

export interface ClientMember {
  id: string
  client_code: number
  name: string
}

export interface ClientListItem {
  id: string
  client_code: number
  inn: string
  name: string
  kpp?: string | null
  department_id?: string | null
  department_name?: string | null
  is_active: boolean
  is_system: boolean
  is_group?: boolean
  group_id?: string | null
  group_name?: string | null
  members?: ClientMember[]
}

export interface ClientCreatePayload {
  client_code: number
  inn: string
  name: string
  kpp?: string | null
  department_id?: string | null
}

export interface ClientUpdatePayload {
  name: string
  kpp?: string | null
  is_active: boolean
  department_id?: string | null
  group_id?: string | null
}

export interface ClientListParams {
  q?: string
  department_id?: string | string[]
  no_department?: boolean
  is_active?: boolean
  include_inactive?: boolean
  include_deleted?: boolean
  is_group?: boolean
  group_id?: string[]
  sort?: 'group' | '-group' | 'department' | '-department'
  page?: number
  limit?: number
}

export interface ClientUploadError {
  row: number
  message: string
}

export interface ClientUploadResult {
  created: number
  errors: number
  message: string
  error_details: ClientUploadError[]
}

export interface ClientUploadDepartmentPlan {
  department_id?: string | null
  department_name: string
  count: number
}

export interface ClientUploadPreview {
  file_rows: number
  to_create: number
  errors: number
  without_department: number
  departments: ClientUploadDepartmentPlan[]
  message: string
  error_details: ClientUploadError[]
}

export interface ProductListParams {
  search?: string
  gtin?: string
  category?: 'A' | 'B' | 'C'
  is_active?: boolean
  include_analogs?: boolean
  page?: number
  limit?: number
}

export interface ObjectListParams {
  type?: ObjectType
  city?: string
  is_active?: boolean
  page?: number
  limit?: number
}

export type FilterMode = 'all' | 'with_normatives' | 'deficit_only'
export type DeficitStatus = 'warning' | 'ok'

export interface LogisticsDashboardParams {
  warehouse_code?: number
  filter_mode?: FilterMode
  unit?: Unit
  client_id?: string
}

export interface DeficitItem {
  product_code: number
  product_name: string
  category: string
  normative_quantity: number
  requirement: number
  available: number
  no_ready?: number | null
  ready?: number | null
  collected?: number | null
  on_way?: number | null
  plan: number
  unit: Unit
  deficit: number
  client_name: string
  expiry_date: string | null
  status: DeficitStatus
  stock_unit?: string
  weight_kg?: number
  is_active?: boolean
  parent_code?: number | null
  children_code?: number | null
  group_key?: string
  group_index?: number
  is_group_main?: boolean
  hide_group_metrics?: boolean
  default_plant_code?: number | null
  default_plant_name?: string | null
  movements?: MovementHint[]
  production_level?: 'ok' | 'warning' | 'overdue' | null
}

export interface MovementHint {
  stage: 'no_ready' | 'ready' | 'collected'
  trade_document?: string | null
  outbound_delivery?: string | null
  line_no?: string | null
  loading_point?: string | null
  required_date?: string | null
  quantity_kg: number
  age_days?: number | null
  target_days?: number | null
  level?: 'ok' | 'warning' | 'overdue' | 'unknown' | null
  shipment_band?: 'ideal' | 'normal' | 'minor' | 'critical' | null
  collection_band?: 'ideal' | 'normal' | 'minor' | 'critical' | null
}

export interface WarehouseDeficit {
  warehouse_code: number
  warehouse_name: string
  long_distance?: boolean
  long_distance_message?: string | null
  deficit_items: DeficitItem[]
  total_deficit: number
  deficit_count: number
}

export interface LogisticsDashboardSummary {
  total_deficit: number
  deficit_warehouses: number
  deficit_products: number
}

export interface LogisticsDashboardData {
  status: 'success'
  data: WarehouseDeficit[]
  summary: LogisticsDashboardSummary
}

export interface GeneratedOrderItem {
  product_code: number
  product_name: string
  deficit: number
  unit: Unit
  weight_kg?: number
}

export interface GeneratedOrder {
  plant_code: number
  plant_name: string
  warehouse_code: number
  warehouse_name: string
  items: GeneratedOrderItem[]
  estimated_delivery_days: number
}

export interface GenerateOrdersData {
  orders: GeneratedOrder[]
  total_orders: number
  total_products: number
  total_quantity: number
}

export interface GenerateOrdersPayload {
  product_codes?: number[]
}

export interface GenerateOrdersBulkPayload {
  warehouse_codes: number[]
  product_codes?: number[]
}

export interface B2BRouteItem {
  product_code: number
  product_name: string
  deficit: number
  unit: Unit
}

export interface B2BRoute {
  plant_code: number
  plant_name: string
  warehouse_code: number
  warehouse_name: string
  items: B2BRouteItem[]
}

export interface B2BExportRequest {
  routes: B2BRoute[]
}

export interface OneTimeListParams {
  warehouse_code?: number
  client_name?: string
  initiator_id?: string
  from_date?: string
  to_date?: string
  status?: RequestStatus
  page?: number
  limit?: number
}

export interface OneTimeItem {
  product_code: number
  product_name: string
  warehouse_code: number
  warehouse_name: string
  quantity: number
  unit: Unit
}

export interface OneTimeListItem {
  id: string
  client_name: string
  status: RequestStatus
  initiator: User
  items: OneTimeItem[]
  created_at: string
  order_number?: string | null
  executed_at?: string | null
  executed_comment?: string | null
}

export interface OneTimeInitiator {
  id: string
  username: string
  full_name: string
}

export interface ExecuteOneTimePayload {
  order_number: string
  comment?: string
}

export interface ExecuteOneTimeData {
  id: string
  status: RequestStatus
  executed_at: string
  executed_by: string
  order_number: string
  executed_comment?: string | null
}

export interface ProductDetail extends ProductListItem {
  description?: string | null
  second_plant_id?: number | null
  third_plant_id?: number | null
  parent_code?: number | null
  children_code?: number | null
  last_modified_by?: {
    id: string
    full_name: string
  } | null
}

export interface ProductUpdatePayload {
  name: string
  description?: string | null
  category: 'A' | 'B' | 'C'
  is_active: boolean
  weight_kg: number
  pallet_qty?: number | null
  monthly_consumption?: number | null
  gtin?: string | null
  mark_control: boolean
  plant_id: number
  second_plant_id?: number | null
  third_plant_id?: number | null
  parent_code?: number | null
  children_code?: number | null
}

export interface ProductUploadError {
  row: number
  message: string
}

export interface ProductUploadResult {
  created: number
  updated: number
  errors: number
  message: string
  error_details: ProductUploadError[]
}

export interface PalletNormsPreview {
  file_rows: number
  matched: number
  unmatched: number
  errors: number
  message: string
  error_details: ProductUploadError[]
}

export interface PalletNormsUploadResult {
  updated: number
  unmatched: number
  errors: number
  message: string
  error_details: ProductUploadError[]
}

export interface BalanceUploadError {
  row: number
  message: string
  file?: 'available' | 'moving' | null
}

export interface AvailableBalancePreviewRow {
  row: number
  product_code: string | null
  plant: string | null
  warehouse: string | null
  full_stock: string | null
  available: string | null
  on_way: string | null
}

export interface MovingBalancePreviewRow {
  row: number
  product_code: string | null
  warehouse: string | null
  status: string | null
  net_weight: string | null
  opened: string | null
  sales_unit: string | null
  transport_order: string | null
}

export interface BalancePreviewResult {
  available_preview: AvailableBalancePreviewRow[]
  moving_preview: MovingBalancePreviewRow[]
  available_rows: number
  moving_rows: number
  errors: number
  warnings?: number
  message: string
  can_upload: boolean
  error_details: BalanceUploadError[]
  warning_details?: BalanceUploadError[]
}

export interface BalanceUploadResult {
  uploaded: number
  created: number
  updated: number
  errors: number
  warnings?: number
  message: string
  error_details: BalanceUploadError[]
  warning_details?: BalanceUploadError[]
}

export interface BalanceSyncUser {
  id: string
  username: string
  full_name: string
  role: UserRole
}

export interface BalanceSyncInfo {
  last_balances_sync_at: string | null
  last_balances_sync_by: BalanceSyncUser | null
}

export interface RelatedProduct {
  code: number
  name: string
  relation: 'parent' | 'child'
  is_active: boolean
}

export interface RelatedProductsData {
  product_code: number
  product_name: string
  related_products: RelatedProduct[]
}

export type NormativeSource = 'all' | 'requests'

export interface NormativeListParams {
  warehouse_code?: number
  product_code?: number
  client_name?: string
  category?: 'A' | 'B' | 'C'
  department_id?: string
  search?: string
  source?: NormativeSource
  page?: number
  limit?: number
}

export interface NormativeListItem {
  id: string
  request_id?: string | null
  author_name?: string | null
  product_code: number
  product_name: string
  category: string
  warehouse_code: number
  warehouse_name: string
  quantity: number
  unit: Unit
  client_name: string
  department_id?: string | null
  department_name?: string | null
  expiry_date: string
  created_at: string
}

export interface NormativeOnDateParams {
  date: string
  warehouse_code?: number
  product_code?: number
  department_id?: string
  search?: string
  category?: 'A' | 'B' | 'C'
  client_name?: string
  source?: NormativeSource
}

export interface NormativeOnDateDetail {
  client_name: string
  quantity: number
  expiry_date: string
  department_id?: string | null
  department_name?: string | null
  request_id?: string | null
  author_name?: string | null
}

export interface NormativeOnDateItem {
  product_code: number
  product_name: string
  warehouse_code: number
  warehouse_name: string
  total_quantity: number
  unit: Unit
  category?: string
  details: NormativeOnDateDetail[]
}

export interface ProductionRequestListItem {
  id: string
  batch_id: string
  source: 'excel_upload'
  uploaded_by: User
  client_id?: string
  client_code?: number | null
  client_is_group?: boolean
  client_name?: string | null
  client_directory_name?: string | null
  valid_from: string
  valid_to: string
  status: 'active' | 'archived' | 'cancelled'
  items_count: number
  created_at: string
}

export interface ProductionRequestItem {
  id: string
  product_code: number
  warehouse_code: number
  quantity: number
  unit: Unit
  client_name: string
  category: string
}

export interface ProductionRequestDetail extends ProductionRequestListItem {
  items: ProductionRequestItem[]
}

export interface ProductionRequestUploadResult {
  production_request?: ProductionRequestDetail | null
  total_rows: number
  imported_count: number
  error_count: number
  message: string
  error_details: Array<{
    row: number
    message: string
  }>
}

export interface ProductionRequestPreview {
  total_rows: number
  parse_error_count: number
  inactive_products: Array<{
    code: number
    name: string
  }>
  message: string
}

export interface ProductionRequestDatesPayload {
  valid_from: string
  valid_to: string
}

export interface RequestItemHistoryEntry {
  item_id: string
  product_code: number
  product_name: string
  warehouse_code: number
  warehouse_name: string
  field_name: string
  old_value: number | null
  new_value: number | null
  changed_by: {
    id: string
    full_name: string
    role: string
  }
  changed_at: string
  comment: string | null
}

export interface AdminUser {
  id: string
  username: string
  email: string
  full_name: string
  role: UserRole
  department_id?: string | null
  department_name?: string | null
  is_active: boolean
  created_at: string
  deleted_at?: string | null
}

export interface AdminUserListParams {
  search?: string
  role?: UserRole
  department_id?: string
  is_active?: boolean
  deleted?: boolean
  page?: number
  limit?: number
}

export interface AdminUserCreatePayload {
  username: string
  email: string
  full_name: string
  role: UserRole
  department_id?: string | null
  password: string
}

export interface AdminUserUpdatePayload {
  email: string
  full_name: string
  role: UserRole
  department_id?: string | null
  is_active: boolean
}

export interface PasswordResetData {
  new_password: string
}

export interface AuditEventUser {
  id: string
  full_name: string
  role: UserRole
}

export interface AuditEvent {
  id: string
  created_at: string
  user: AuditEventUser | null
  event_type: string
  entity_type: string | null
  entity_id: string | null
  entity_label: string | null
  details: Record<string, unknown>
}

export interface AuditQuery {
  date_from: string
  date_to: string
  user_id?: string
  event_type?: string
  entity_type?: string
  request_number?: string
  page?: number
  limit?: number
}

export interface SystemParams {
  category_a: number
  category_b: number
  category_c: number
  remote_warehouse: number
  pallet_multiple: boolean
  coverage_high_months: number
  coverage_low_months: number
  production_days_a: number
  production_days_b: number
  production_days_c: number
  shipment_ideal_days: number
  shipment_normal_days: number
  shipment_breach_days: number
  collection_ideal_days: number
  collection_normal_days: number
  collection_breach_days: number
  last_modified_by?: {
    id: string
    username: string
    full_name: string
  } | null
  last_modified_at?: string | null
}

export interface SystemParamsUpdate {
  category_a: number
  category_b: number
  category_c: number
  remote_warehouse: number
  pallet_multiple: boolean
  coverage_high_months: number
  coverage_low_months: number
  production_days_a: number
  production_days_b: number
  production_days_c: number
  shipment_ideal_days: number
  shipment_normal_days: number
  shipment_breach_days: number
  collection_ideal_days: number
  collection_normal_days: number
  collection_breach_days: number
}

export type DashboardGroupBy = 'day' | 'week' | 'month'
export type DashboardMassUnit = 'кг' | 'т'
export type DashboardExceptionStatus = 'critical' | 'attention'

export interface DashboardSummary {
  active_count: number
  active_quantity: number
  deficit_quantity: number
  coverage_pct: number
  coverage_with_transfers: number
  coverage_available_only: number
  expiring_30d: number
  expiring_30d_quantity: number
  avg_remaining_days: number | null
  total_full_stock: number
  total_available: number
  production_overdue_lines: number
  production_overdue_tons: number
  production_warning_lines: number
  production_warning_tons: number
  unit: DashboardMassUnit
}

export type ProductionAgingLevel = 'ok' | 'warning' | 'overdue' | 'unknown'
export type ProductionAgingFilter = 'all' | 'overdue' | 'warning' | 'attention'

export interface ProductionAgingItem {
  trade_document: string | null
  line_no: string | null
  loading_point: string | null
  warehouse_code: number
  warehouse_name: string
  product_code: number
  product_name: string
  category: string
  required_date: string | null
  age_days: number | null
  target_days: number
  level: ProductionAgingLevel
  quantity_kg: number
}

export interface ProductionAgingSummary {
  overdue_lines: number
  overdue_tons: number
  warning_lines: number
  warning_tons: number
}

export interface ProductionAgingData {
  summary: ProductionAgingSummary
  loading_points: string[]
  items: ProductionAgingItem[]
}

export interface ProductionAgingParams {
  warehouse_code?: number
  category?: 'A' | 'B' | 'C'
  loading_point?: string
  level?: ProductionAgingFilter
}

export interface DashboardTrendPoint {
  period: string
  total_normative: number
  count_active: number
}

export interface DashboardTrendSeries {
  key: string
  warehouse_code: number
  warehouse_name: string
  product_code?: number | null
  product_name?: string | null
  points: DashboardTrendPoint[]
}

export interface DashboardTrendData {
  group_by: DashboardGroupBy
  date_from: string
  date_to: string
  unit: DashboardMassUnit
  periods: string[]
  series: DashboardTrendSeries[]
}

export interface DashboardTrendParams {
  product_code?: number
  warehouse_code?: number
  department_id?: string
  date_from?: string
  date_to?: string
  group_by?: DashboardGroupBy
  period?: DashboardGroupBy
  unit?: DashboardMassUnit
  client_id?: string
}

export type StockGranularity = 'day' | 'week' | 'month'

export interface StockDynamicsData {
  dates: string[]
  normative: Array<number | null>
  available_min: Array<number | null>
  available_median: Array<number | null>
  available_max: Array<number | null>
  full_stock_min: Array<number | null>
  full_stock_median: Array<number | null>
  full_stock_max: Array<number | null>
  actual: Array<number | null>
  unit: 'т'
}

export interface StockDynamicsBounds {
  earliest_date: string | null
}

export interface StockMonthSummary {
  month: string
  available_median: number | null
  actual: number | null
  normative_avg: number | null
}

export interface StockSummaryData {
  months: StockMonthSummary[]
  unit: 'т'
}

export interface ClientAnalyticsChart {
  dates: string[]
  normative: Array<number | null>
  actual: Array<number | null>
  unit: 'т'
}

export interface ClientAnalyticsSlice {
  normative_tons: number
  avg_monthly_tons: number | null
  period_tons: number | null
  coverage_months: number | null
  outside_normative: boolean
}

export interface ClientRelatedSales {
  code: number
  name: string
  avg_monthly_tons: number | null
}

export interface ClientCoverageRow {
  normative_tons: number
  avg_monthly_tons: number | null
  period_tons: number | null
  coverage_months: number | null
  outside_normative: boolean
}

export interface ClientWarehouseRow extends ClientCoverageRow {
  code: number
  name: string
}

export interface ClientProductRow extends ClientCoverageRow {
  code: number
  name: string
  related: ClientRelatedSales[]
}

export interface ClientUnmatchedPoint {
  loading_point: string
  avg_monthly_tons: number | null
  period_tons: number | null
  coverage_months: number | null
  outside_normative: boolean
}

export interface ClientAnalyticsMember {
  id: string
  client_code: number
  name: string
}

export interface ClientAnalyticsData {
  client_id: string
  client_name: string
  department_name: string | null
  is_system: boolean
  group_id?: string | null
  group_name?: string | null
  member_names?: string[]
  members?: ClientAnalyticsMember[]
  chart: ClientAnalyticsChart
  slice: ClientAnalyticsSlice
  warehouses: ClientWarehouseRow[]
  products: ClientProductRow[]
  unmatched: ClientUnmatchedPoint[]
}

export interface ClientAnalyticsParams {
  date_from: string
  date_to: string
  granularity?: StockGranularity
  include_related?: boolean
  member_ids?: string[]
  warehouse_codes?: number[]
  product_codes?: number[]
}

export interface AnalyticsFilterClient {
  id: string
  name: string
  shipment_kg: number
  is_group?: boolean
  group_name?: string | null
}

export interface AnalyticsFilterWarehouse {
  code: number
  name: string
  shipment_kg: number
}

export interface AnalyticsFiltersData {
  clients: AnalyticsFilterClient[]
  warehouses: AnalyticsFilterWarehouse[]
  unit: 'кг'
}

export interface StockDynamicsParams {
  product_code: number
  warehouse_code?: number
  warehouse_codes?: number[]
  department_id?: string
  client_id?: string
  client_ids?: string[]
  stock_product_codes?: number[]
  date_from: string
  date_to: string
  granularity?: StockGranularity
}

export interface NzByDepartmentWarehouse {
  warehouse_code: number
  warehouse_name: string
  nz_quantity: number
}

export interface NzByDepartmentItem {
  department_id?: string | null
  department_name: string
  warehouses: NzByDepartmentWarehouse[]
}

export interface NzByDepartmentData {
  unit: DashboardMassUnit
  items: NzByDepartmentItem[]
}

export interface TopClientItem {
  client_id?: string | null
  client_code?: number | null
  client_name: string
  inn?: string | null
  department_name?: string | null
  nz_quantity: number
  is_other?: boolean
  is_group?: boolean
}

export interface TopClientsData {
  unit: DashboardMassUnit
  items: TopClientItem[]
}

export interface DashboardExceptionItem {
  product_code: number
  product_name: string
  warehouse_code: number
  warehouse_name: string
  normative_quantity: number
  requirement: number
  available: number
  plan: number
  deficit: number
  unit: string
  status: DashboardExceptionStatus
  request_id?: string | null
}

export interface DashboardExceptionParams {
  warehouse_code?: number
  department_id?: string
  product_code?: number
  page?: number
  limit?: number
  unit?: DashboardMassUnit
}

export interface ExpiryCalendarDay {
  date: string
  count: number
  quantity: number
}

export interface ExpiryCalendarData {
  date_from: string
  date_to: string
  unit: DashboardMassUnit
  days: ExpiryCalendarDay[]
}

export interface WarehouseCoverageItem {
  warehouse_code: number
  warehouse_name: string
  normative_quantity: number
  available: number
  planned: number
  deficit: number
  requirement: number
  coverage_pct: number
  mismatch: boolean
  unit: DashboardMassUnit
}

export interface WarehouseCoverageData {
  unit: DashboardMassUnit
  warehouses: WarehouseCoverageItem[]
}

export interface BalanceHistoryItem {
  id: string
  snapshot_date: string
  snapshot_at: string
  warehouse_code: number
  warehouse_name: string
  product_code: number
  product_name: string
  available: number
  plan: number
  full_stock: number
  unit: string
  source: string
  uploaded_by?: string | null
  created_at: string
}

export interface BalanceHistoryParams {
  product_code?: number
  warehouse_code?: number
  date_from?: string
  date_to?: string
  page?: number
  limit?: number
}

export type ShipmentUnit = 'шт' | 'кг' | 'т'

export interface ActualShipmentListItem {
  id: string
  client_id: string
  client_code: number
  client_name: string
  product_code: number
  product_name: string
  quantity: number
  unit: ShipmentUnit
  shipment_date: string
  loading_point: string
  invoice_number?: string | null
  route?: string | null
}

export interface ActualShipmentMissingClient {
  client_code: number
  client_name?: string | null
  rows: number
}

export interface ActualShipmentMissingProduct {
  product_code: number
  product_name?: string | null
  rows: number
}

export interface ActualShipmentPreviewRow {
  row: number
  client_id: string
  client_code: number
  client_name: string
  product_code: number
  product_name: string
  quantity: number
  unit: ShipmentUnit
  shipment_date: string
  loading_point: string
  invoice_number?: string | null
  route?: string | null
}

export interface ActualShipmentUploadResult {
  saved: boolean
  total_rows: number
  valid_rows: number
  inserted: number
  skipped_rows: number
  rows_without_order: number
  updated_orders: number
  unchanged_orders: number
  updated_order_numbers: string[]
  errors: number
  message: string
  preview: ActualShipmentPreviewRow[]
  error_details: ProductUploadError[]
  missing_clients: ActualShipmentMissingClient[]
  missing_products: ActualShipmentMissingProduct[]
}

export interface ActualShipmentListParams {
  client_id?: string
  product_code?: number
  warehouse_code?: number
  date_from?: string
  date_to?: string
  page?: number
  limit?: number
}
