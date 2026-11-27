import { createContext, useContext } from 'react'

// Console navigation for the app shell (beta.24). The route is one
// object: { name: 'home' } for a role's calm home composition
// (beta.36: the thread moved OUT of the home into { name: 'talk' },
// the conversation view inside the same shell), or a sheet —
// { name: 'decisions' | 'courses' | 'course' | 'more' | 'tasks' |
// 'does' | 'rules' | 'challenges' | 'evidence' | 'receipt-check' |
// 'setup' | 'controller' | 'stream', id? }. 'more' is the grouped
// drawer; 'tasks' is the one tasks page every role shares and
// 'does' is "What ZeroTape does for you" (the old role desks
// dissolved into those two in beta.29). Sheets always lead back to
// the conversation. The context also carries the shell's shared
// state: the needs count for the Decisions tab badge (reported by
// the homes), the status-row cells (reported by the homes,
// rendered by the shell), the composer dock element the thread
// portals its composer into, and the talk seed — startTalk(text)
// moves to the conversation view, and when text is given it is
// sent as the person's first message there (the home composer's
// job). talkSeed carries { text, nonce } once, then clears.
export const NavContext = createContext({
  route: { name: 'home' },
  go: () => {},
  needs: 0,
  reportNeeds: () => {},
  setStatusCells: () => {},
  dockEl: null,
  talkSeed: null,
  startTalk: () => {},
  clearTalkSeed: () => {},
})
export const useNav = () => useContext(NavContext)
