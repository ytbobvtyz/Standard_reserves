import api from './client'
import type {
  ApiSuccess,
  DraftItemExportInput,
  DraftItemsImportResult,
  OptimalCalculateData,
  OptimalCalculateItem,
  OverlappingRequestRef,
  RequestCreatePayload,
  RequestDetail,
  RequestItemHistoryEntry,
  RequestListItem,
  RequestListParams,
  RequestStatusData,
  RequestType,
} from './types'

export const requestsApi = {
  list: (params?: RequestListParams) =>
    api.get<ApiSuccess<RequestListItem[]>>('/requests', { params }),

  get: (id: string) => api.get<ApiSuccess<RequestDetail>>(`/requests/${id}`),

  create: (payload: RequestCreatePayload) =>
    api.post<ApiSuccess<RequestDetail>>('/requests', payload),

  calculateOptimal: (payload: {
    client_id: string
    items: OptimalCalculateItem[]
  }) =>
    api.post<ApiSuccess<OptimalCalculateData>>(
      '/requests/calculate-optimal',
      payload,
    ),

  update: (id: string, payload: Partial<RequestCreatePayload>) =>
    api.put<ApiSuccess<RequestStatusData>>(`/requests/${id}`, payload),

  remove: (id: string) =>
    api.delete<{ status: string; message: string }>(`/requests/${id}`),

  resume: (
    id: string,
    payload: {
      comment: string
      items: Array<{
        product_code: number
        warehouse_code: number
        quantity: number
      }>
    },
  ) => api.post<ApiSuccess<RequestStatusData>>(`/requests/${id}/resume`, payload),

  submit: (id: string, autoCompletePrevious = false) =>
    api.post<ApiSuccess<RequestStatusData>>(`/requests/${id}/submit`, {
      auto_complete_previous: autoCompletePrevious,
    }),

  overlapping: (payload: {
    client_id: string
    items: OptimalCalculateItem[]
    exclude_request_id?: string
  }) =>
    api.post<ApiSuccess<{ requests: OverlappingRequestRef[] }>>(
      '/requests/overlapping-normatives',
      payload,
    ),

  getHistory: (id: string) =>
    api.get<ApiSuccess<RequestItemHistoryEntry[]>>(`/requests/${id}/history`),

  exportExcel: (requestIds: string[]) =>
    api.post<Blob>(
      '/requests/export',
      { request_ids: requestIds },
      { responseType: 'blob' },
    ),

  exportDraftItems: (payload: {
    request_type: RequestType
    items: DraftItemExportInput[]
  }) =>
    api.post<Blob>('/requests/draft-items/export', payload, { responseType: 'blob' }),

  importDraftItems: (file: File, requestType: RequestType) => {
    const form = new FormData()
    form.append('file', file)
    form.append('request_type', requestType)
    return api.post<ApiSuccess<DraftItemsImportResult>>(
      '/requests/draft-items/import',
      form,
    )
  },

  updateExpiry: (id: string, expiry_date: string) =>
    api.patch<
      ApiSuccess<{
        id: string
        status: RequestStatusData['status']
        expiry_date: string | null
        updated_at: string
      }>
    >(`/requests/${id}/expiry-date`, { expiry_date }),
}
