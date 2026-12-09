import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/client'
import type { User } from '../../api/types'

const DEMO_USER_STORAGE_KEY = 'napho-demo-user'

export function useDemoSession() {
  const [users, setUsers] = useState<User[]>([])
  const [user, setUser] = useState<User | null>(null)
  const [loginError, setLoginError] = useState('')
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [switchingUser, setSwitchingUser] = useState(false)

  useEffect(() => {
    let active = true

    const loadSession = async () => {
      try {
        const demoUsers = await api.demoUsers()
        if (!active) return
        setUsers(demoUsers)

        const savedId = Number(localStorage.getItem(DEMO_USER_STORAGE_KEY))
        const savedUser = demoUsers.find((candidate) => candidate.id === savedId)
        if (savedUser) {
          const currentUser = await api.me(savedUser.id)
          if (active) setUser(currentUser)
        }
      } catch (error) {
        if (active) {
          setLoginError(error instanceof Error ? error.message : 'Could not load demo accounts.')
        }
      } finally {
        if (active) setLoadingUsers(false)
      }
    }

    void loadSession()
    return () => {
      active = false
    }
  }, [])

  const selectUser = useCallback(async (selected: User) => {
    if (switchingUser) return null

    setSwitchingUser(true)
    setLoginError('')
    try {
      const currentUser = await api.me(selected.id)
      localStorage.setItem(DEMO_USER_STORAGE_KEY, String(currentUser.id))
      setUser(currentUser)
      return currentUser
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Could not select this account.')
      return null
    } finally {
      setSwitchingUser(false)
    }
  }, [switchingUser])

  const signOut = useCallback(() => {
    localStorage.removeItem(DEMO_USER_STORAGE_KEY)
    setUser(null)
  }, [])

  return {
    users,
    user,
    loginError,
    loadingUsers,
    switchingUser,
    selectUser,
    signOut,
  }
}
