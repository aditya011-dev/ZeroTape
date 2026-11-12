import { createContext, useContext } from 'react'

// Console navigation for the app shell (beta.24). The route is one
// object: { name: 'home' } for a role's conversation (the ZeroTape
// tab), or a sheet — { name: 'decisions' | 'courses' | 'course' |
// 'more' | 'tasks' | 'does' | 'rules' | 'challenges' | 'evidence' |
// 'receipt-check' | 'setup' | 'controller' | 'stream', id? }.
// 'more' is the grouped drawer; 'tasks' is the one tasks page every
// role shares and 'does' is "What ZeroTape does for you" (the old
// role desks dissolved into those two in beta.29). Sheets always
// lead back to the conversation. The context
// also carries the shell's shared state: the needs count for the
// Decisions tab badge (reported by the homes), the status-row cells
// (reported by the homes, rendered by the shell), and the composer
// dock element the thread portals its composer into on the home.
export const NavContext = createContext({
  route: { name: 'home' },
  go: () => {},
  needs: 0,
  reportNeeds: () => {},
  setStatusCells: () => {},
  dockEl: null,
})
export const useNav = () => useContext(NavContext)
