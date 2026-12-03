# CIB-24 · Validación del flujo de acceso y seguridad dinámica en Dev

[Ticket CIB-24](https://linear.app/ciberheroes/issue/CIB-24/validar-el-flujo-completo-y-la-seguridad-dinamica-en-dev) · [Render Dev](https://miapp-dev-0pav.onrender.com/)

| Candidato | Workflow | Evidencia |
| --- | --- | --- |
| `dac2c6a37995b0168e7d7ce399023b85bc9c4daf` | [#406](https://github.com/ChicasArqui/ciberheroes/actions/runs/47099805703) | Histórica. 69 comprobaciones HTTP aprobadas, nueve capturas sanitizadas, matriz e informe técnico. |
| `41cb698ebe4c6022fd93ca225406dae753dc7ffa` | [#411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238) | Bloqueo de verificación de Dev. Regresión, accesibilidad y DAST pasivo pendientes para ese SHA. |

## Ejecución histórica · dac2c6a

- [Matriz](dac2c6a/matriz-cib24.md) y [reporte técnico](dac2c6a/informe-tecnico-cib24.md).
- [69 comprobaciones HTTP](dac2c6a/api-resultados.json) y [comprobaciones complementarias](dac2c6a/api-complemento.json). El total de 69 reúne ambos archivos.
- [Nueve capturas](dac2c6a/capturas), [observaciones de navegador](dac2c6a/ui-autenticada.json) y [muestra de accesibilidad pública](dac2c6a/accesibilidad-publica.json).
- [Control de SHA posterior](dac2c6a/health-despues.json) y [smoke](dac2c6a/smoke-dev.txt).

Las capturas de recarga muestran la sesión restaurada mientras se cargaban las aventuras. La disponibilidad de lecciones consta por separado en las comprobaciones HTTP. Quedaron pendientes las comprobaciones manuales que identifica la matriz histórica.

## Bloqueo de despliegue · 41cb698

[Estado del candidato](41cb698/estado-candidato.md) · [Consulta a /health](41cb698/health-comprobacion.json)

El workflow #411 disparó el despliegue. Su verificación recibió el SHA anterior y falló. La consulta posterior volvió a mostrar `dac2c6a`. El candidato debe pasar el smoke y exponer en `/health` el SHA exacto, MongoDB conectado y `learningCatalog: published`.

Con el candidato validado, quedan pendientes la regresión de acceso con las dos familias ficticias, la accesibilidad completa en móvil y escritorio, y el DAST pasivo de ZAP en el host de Dev. Los resultados de esa ejecución tienen su propia carpeta. El estado de aceptación de CIB-24 permanece pendiente.
