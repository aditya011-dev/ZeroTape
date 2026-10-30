# ZeroTape Operations Console

A responsive frontend redesign for ZeroTape, the autonomous university operations system. The interface focuses on the backend’s real concepts: role-specific agents, contract negotiation, human decisions, student support, fairness guardrails, and tamper-evident audit receipts.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build`, then serve it with `npm run preview`.

## Included views

- Dean / Assistant command center and decision queue
- Teacher / Mentor student-support workspace
- Student collision radar, receipts, appeals, and coursework file selection
- Audit-chain verification and JSON export
- Developer system controls and per-agent toggles
- Role switching, synthetic Ask ZeroTape queries, notifications, and responsive mobile navigation

## Data and integration scope

This deliverable is a frontend-only design prototype. All records are clearly labeled synthetic and are held in React state for the current page session; there is no persistence or live backend connection in this preview. Staff and student role views are scoped separately in the interface, but this is not a substitute for backend authorization.

The next integration step is to replace the local data in `src/data.ts` and the state actions in `src/App.tsx` with the frozen ZeroTape API contract, using `VITE_API_BASE` and the backend-enforced `X-ZT-Role` header. Loading, empty, offline, and denied states should be connected to the real responses at that stage.

## Stack

React, TypeScript, Vite, Tailwind CSS, Lucide icons, and custom CSS visualizations. The interface supports keyboard dismissal, visible focus states, reduced motion, and layouts tested at 375, 768, 1024, and 1440 pixels.
