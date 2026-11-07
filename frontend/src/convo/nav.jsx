import { createContext, useContext } from 'react'

// Console navigation for the conversation shell (beta.21). The route is
// one object: { name: 'home' } for a role's conversation, or a page —
// { name: 'decisions' | 'courses' | 'course' | 'rules' | 'challenges' |
// 'evidence' | 'more' | 'receipt-check' | 'controller' | 'stream',
// id? } — pages always open FROM the conversation and lead back to it.
export const NavContext = createContext({ route: { name: 'home' }, go: () => {} })
export const useNav = () => useContext(NavContext)
