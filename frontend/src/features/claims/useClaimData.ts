import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import type { Claim, User } from '../../api/types'

export function useClaimData(user: User | null, refreshToken: number) {
  const [claims, setClaims] = useState<Claim[]>([])
  const [history, setHistory] = useState<Claim[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    if (!user) {
      setClaims([])
      setHistory([])
      setLoading(false)
      setError('')
      return () => {
        active = false
      }
    }

    setClaims([])
    setHistory([])
    setLoading(true)
    setError('')

    const loadClaims = async () => {
      try {
        if (user.role === 'EMPLOYEE') {
          const response = await api.mine(user.id)
          if (active) setClaims(response.items)
          return
        }

        const [queue, reviewed] = await Promise.all([
          api.approvals(user.id),
          api.approvalHistory(user.id),
        ])
        if (active) {
          setClaims(queue.items)
          setHistory(reviewed.items)
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load claims.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadClaims()
    return () => {
      active = false
    }
  }, [user, refreshToken])

  return { claims, history, loading, error, setError }
}
