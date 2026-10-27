import { createContext, useContext, useState } from 'react'
import { getRole, setStoredRole } from '../api'

const RoleCtx = createContext({ role: 'dean', setRole: () => {} })

export function RoleProvider({ children }) {
  const [role, setRoleState] = useState(getRole)
  const setRole = (r) => { setStoredRole(r); setRoleState(r) }
  return <RoleCtx.Provider value={{ role, setRole }}>{children}</RoleCtx.Provider>
}

export function useRole() { return useContext(RoleCtx) }
