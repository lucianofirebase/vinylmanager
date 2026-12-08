# Regla Permanente de Arquitectura y Calidad de Código

Aplicar siempre estas reglas en cualquier cambio o nueva funcionalidad del proyecto:

- **Límite de tamaño**: Ningún archivo nuevo debe superar las 300 líneas sin justificación.
- **Reutilizar antes de crear**: Antes de agregar funcionalidades, revisar si ya existe un módulo responsable de esa tarea (`js/domain/`, `js/services/`, `js/infrastructure/`, `js/ui/`, `scripts/`).
- **Cero duplicación**: No duplicar lógica entre archivos; consolidar o delegar en la fuente única de verdad.
- **Modularidad pragmática**: No crear archivos innecesarios solamente para cumplir un límite de líneas.
- **Refactorización segura**: Refactorizar progresivamente, sin modificar comportamientos existentes ni romper contratos públicos.
