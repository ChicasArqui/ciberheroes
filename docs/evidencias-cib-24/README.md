# CIB-24 · Validación del flujo de acceso y seguridad dinámica en Dev

[Ticket CIB-24](https://linear.app/ciberheroes/issue/CIB-24/validar-el-flujo-completo-y-la-seguridad-dinamica-en-dev) · [Render Dev](https://miapp-dev-0pav.onrender.com/)

| Candidato | Workflow | Evidencia |
| --- | --- | --- |
| `dac2c6a37995b0168e7d7ce399023b85bc9c4daf` | [#406](https://github.com/ChicasArqui/ciberheroes/actions/runs/47099805703) | Histórica. 69 comprobaciones HTTP aprobadas, nueve capturas sanitizadas, matriz e informe técnico. |
| `41cb698ebe4c6022fd93ca225406dae753dc7ffa` | [#411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238) | Verificación de Dev aprobada en el reintento. 69 comprobaciones HTTP aprobadas, 12 capturas sanitizadas y hallazgos de accesibilidad. |
| `9b7070b6ffe90f1a3b57eb44d865e169825320d0` | [#430](https://github.com/ChicasArqui/ciberheroes/actions/runs/47168169775) | Smoke y validación del panel del Guardián después del PR #35. |

## Ejecución histórica · dac2c6a

- [Matriz](dac2c6a/matriz-cib24.md) y [reporte técnico](dac2c6a/informe-tecnico-cib24.md).
- [69 comprobaciones HTTP](dac2c6a/api-resultados.json) y [comprobaciones complementarias](dac2c6a/api-complemento.json). El total de 69 reúne ambos archivos.
- [Nueve capturas](dac2c6a/capturas), [observaciones de navegador](dac2c6a/ui-autenticada.json) y [muestra de accesibilidad pública](dac2c6a/accesibilidad-publica.json).
- [Control de SHA posterior](dac2c6a/health-despues.json) y [smoke](dac2c6a/smoke-dev.txt).

Las capturas de recarga muestran la sesión restaurada mientras se cargaban las aventuras. La disponibilidad de lecciones consta por separado en las comprobaciones HTTP. Quedaron pendientes las comprobaciones manuales que identifica la matriz histórica.

## Regresión en Dev · 41cb698

[Informe](41cb698/informe-tecnico-cib24.md) · [Matriz](41cb698/matriz-cib24.md) · [Capturas](41cb698/capturas) · [Historial del despliegue](41cb698/estado-candidato.md)

La regresión pasó. La revisión del 3 de diciembre confirmó el mismo SHA y verificó los estados vacío, de carga y de error del panel. En ese candidato, A11Y-02 quedó corregido en el build local. La validación en Dev se completó en 9b7070b. La observación pasiva de ZAP quedó registrada. Siguen pendientes los anuncios del lector de pantalla. La autora de CIB-19 confirmó que la maqueta usó una cuenta de prueba registrada y carecía de acceso fijo del Guardián. [Resolución de SEG-02](9b7070b/informe-tecnico-cib24.md#inicio-de-sesión-de-la-maqueta). [Informe pasivo](41cb698/zap-pasivo-41cb698.json). [Estados UI y comprobaciones de SHA](41cb698/estados-ui-cib24.json) · [Validación del parche local](parche-local-guardian/validacion-local.json).

[Seguimiento de accesibilidad del Guardián](41cb698/seguimiento-accesibilidad.md). Incluye el origen del desbordamiento, medidas al 200 %, la comprobación de lector de pantalla y los casos para el nuevo SHA.

## Verificación del parche CSS en Dev · 9b7070b

A11Y-02 y el zoom nativo al 200 % pasaron con el CSS desplegado. Dev mantuvo el mismo SHA durante la prueba. [Matriz](9b7070b/matriz-cib24.md) · [Informe](9b7070b/informe-tecnico-cib24.md) · [Datos y capturas](9b7070b/guardian-dev.json) · [Smoke](9b7070b/smoke-dev.txt)
