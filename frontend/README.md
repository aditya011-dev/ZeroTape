# Frontend — v2.0.0, Pranjay's track

The frontend is built by **Pranjay** as a parallel track against the finished
backend API. The backend is complete (v1.5.0 + v1.6.x brain) — build against
the frozen contract in `docs/api-contract.md`, not against mocks.

```bash
npm create vite@latest . -- --template react-ts
npm i && npm i -D tailwindcss @tailwindcss/vite
```

- Build order: System Controller → Dean → Student → Teacher → Dean Assistant → Developer Telemetry
- Every panel calls the real backend at `http://localhost:8000`; the role
  switcher sends the `X-ZT-Role` header on every call; live events come from
  `WS /ws/telemetry`. If the backend is down, show an error state — never fake data.
- Any API change needed = update `docs/api-contract.md` + `docs/decisions.md` first.
