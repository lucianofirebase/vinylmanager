---
paths:
  - "scripts/**"
---
# Auditor Python (scripts/)
- Herramienta independiente: no comparte código con la extensión; no crear dependencias cruzadas.
- No leer ni editar `scripts/config.json` (configuración local del usuario).
- Entrada: CSV exportado por la extensión. Mantener compatibilidad con ese formato de columnas.
