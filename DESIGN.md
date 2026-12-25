# Stereon — Design Philosophy (`DESIGN.md`)

## Philosophy: Quiet Physical Instrument (*Less, but better*)
Synthesizes the best lessons from **Dieter Rams / Braun**, **Bartosz Ciechanowski**, **PhET**, **MolView**, **Alchemie**, and **Judao**:
- **One unified 52px top rail.** Never stack multiple horizontal chrome bars above the 3D scene.
- **Canvas-first daylight studio.** The 3D molecule occupies maximum unobstructed height on warm archival paper (`#f4f2ec`) grounded by soft physical contact shadows (`PCFSoftShadowMap`).
- **Floating instrument controls.** View toggles and reaction selectors sit quietly at the corners of the studio without slicing the canvas with horizontal borders.
- **Direct tactile manipulation over prose.** Add/remove VSEPR domains live (`+ / −`), click 2D curved arrows to push electrons, click 2–3 atoms in 3D to measure distances and angles, and keep deep explanations folded until requested.

### Material & Color Discipline
- **Studio Paper:** `#f4f2ec` / `#faf9f5` / `#ece8df`
- **Graphite Ink:** `#171614` / `#4c4943` / `#78736a`
- **Single Interactive Signal (Braun Vermilion):** `#c84324`
- **Chemical Semantics Only:** Cobalt `#2563eb` & Ochre `#d97706` (orbital phases), Emerald `#0f766e` (forming bond), Crimson `#b91c1c` (breaking bond), physical CPK lacquer spheres.

### Explicit Anti-Slop Bans
- No dark charcoal + neon teal palettes or blurred glassmorphism cards.
- No stacked header chrome, card-inside-card nesting, or pill walls.
- No external font CDN dependencies that break offline or in restricted networks.
