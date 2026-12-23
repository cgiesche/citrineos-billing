# PROTOTYPE, never merge

Question: how should the Customer page, the Assignment page and Settings look so that reading and
editing are separate, tables stand on their own and large volumes stay usable?

Run: `pnpm prototype` (no server, no login; sample data in memory, a reload resets it).

Three structurally different variants, `?variant=A|B|C|D`, and three palettes,
`?palette=petrol|blue|graphite`; both are switched in the bar at the bottom.

- **A Page**: light sidebar, everything on one page, master data edited in place, Settings with a sub-navigation.
- **B Tabs**: dark sidebar, Customer header with key figures and tabs, Settings with tabs.
- **C Workspace**: narrow rail, Customer list stays beside the Customer, editing on its own page,
  Settings as an overview with the current values.

**Chosen on 2026-12-23: D, palette petrol** (the default): B with its dark sidebar, and the Settings
of A with the sub-navigation on the left.

Basis: `docs/findings/professional-ui-patterns.md`.
