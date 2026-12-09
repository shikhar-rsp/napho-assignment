export type Role = 'EMPLOYEE' | 'APPROVER'
export type ClaimStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PAID'
export type Category = 'TRAVEL' | 'MEALS' | 'SUPPLIES' | 'OTHER'

export interface User { id: number; name: string; email: string; role: Role; created_at: string }
export interface Claim {
  id: number; employee_id: number; employee_name: string; title: string; description: string
  category: Category; merchant: string | null; amount_paise: number; approved_amount_paise: number | null
  expense_date: string; status: ClaimStatus; currency: 'INR'; submitted_at: string | null
  reviewed_at: string | null; paid_at: string | null; created_at: string; updated_at: string
  version: number; deleted_at: string | null; amount_rupees: string; approved_amount_rupees: string | null
}
export interface ClaimEvent {
  id: number; claim_id: number; actor_id: number; action: string; from_status: ClaimStatus | null
  to_status: ClaimStatus | null; comment: string | null; amount_paise: number | null
  approved_amount_paise: number | null; metadata: Record<string, unknown> | null
  claim_version: number; created_at: string
}
export interface ClaimDetail extends Claim { events: ClaimEvent[] }
export interface Page<T> { items: T[]; next_cursor: number | null }
export interface ClaimInput { title: string; description: string; category: Category; merchant: string | null; amount: string; expense_date: string }
