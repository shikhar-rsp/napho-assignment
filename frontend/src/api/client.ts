import type { Claim, ClaimDetail, ClaimEvent, ClaimInput, ClaimStatus, Page, User } from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'
export class ApiError extends Error {
  constructor(public status: number, message: string, public currentVersion?: number) { super(message); this.name = 'ApiError' }
}

async function request<T>(path: string, userId?: number, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const selectedId = userId ?? (typeof localStorage === 'undefined' ? null : localStorage.getItem('napho-demo-user'))
  if (selectedId !== undefined && selectedId !== null) headers.set('X-Demo-User-Id', String(selectedId))
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'Cannot reach the Napho API. Start the backend at http://127.0.0.1:8000 and retry.')
  }
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((issue) => {
            if (typeof issue !== 'object' || issue === null) return String(issue)
            const item = issue as { loc?: unknown[]; msg?: unknown }
            const field = item.loc?.at(-1)
            return `${typeof field === 'string' ? `${field}: ` : ''}${String(item.msg ?? 'Invalid value')}`
          }).join('; ')
        : typeof detail === 'object' && detail && 'message' in detail ? String(detail.message) : `Request failed (${response.status})`
    const version = typeof detail === 'object' && detail && 'current_version' in detail ? Number(detail.current_version) : undefined
    throw new ApiError(response.status, message, version)
  }
  return data as T
}

async function allPages<T>(path: string, userId: number): Promise<Page<T>> {
  const items: T[] = []
  let cursor: number | null = null
  do {
    const page: Page<T> = await request<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}limit=100${cursor ? `&cursor=${cursor}` : ''}`, userId)
    items.push(...page.items)
    cursor = page.next_cursor
  } while (cursor !== null)
  return { items, next_cursor: null }
}

export const api = {
  demoUsers: () => request<User[]>('/demo-users'),
  me: (id: number) => request<User>('/me', id),
  mine: (id: number, status?: ClaimStatus) => allPages<Claim>(`/claims/mine${status ? `?status=${status}` : ''}`, id),
  approvals: (id: number, status: ClaimStatus = 'SUBMITTED') => allPages<Claim>(`/approvals?status=${status}`, id),
  approvalHistory: (id: number) => allPages<Claim>('/approvals/history', id),
  detail: (id: number, claimId: number) => request<ClaimDetail>(`/claims/${claimId}`, id),
  events: (id: number, claimId: number) => request<ClaimEvent[]>(`/claims/${claimId}/events`, id),
  create: (id: number, input: ClaimInput) => request<Claim>('/claims', id, { method: 'POST', body: JSON.stringify(input) }),
  update: (id: number, claimId: number, version: number, input: Partial<ClaimInput>) => request<Claim>(`/claims/${claimId}`, id, { method: 'PATCH', body: JSON.stringify({ ...input, expected_version: version }) }),
  remove: (id: number, claimId: number, version: number) => request(`/claims/${claimId}`, id, { method: 'DELETE', body: JSON.stringify({ expected_version: version }) }),
  submit: (id: number, claimId: number, version: number) => request<Claim>(`/claims/${claimId}/submit`, id, { method: 'POST', body: JSON.stringify({ expected_version: version }) }),
  approve: (id: number, claimId: number, version: number, amount: string, comment: string) => request<Claim>(`/claims/${claimId}/approve`, id, { method: 'POST', body: JSON.stringify({ expected_version: version, approved_amount: amount, comment: comment || null }) }),
  reject: (id: number, claimId: number, version: number, comment: string) => request<Claim>(`/claims/${claimId}/reject`, id, { method: 'POST', body: JSON.stringify({ expected_version: version, comment }) }),
  markPaid: (id: number, claimId: number, version: number) => request<Claim>(`/claims/${claimId}/mark-paid`, id, { method: 'POST', body: JSON.stringify({ expected_version: version }) }),
}
