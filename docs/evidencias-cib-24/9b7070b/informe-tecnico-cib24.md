# CIB-24 · Informe de verificación del parche del Guardián

Lima, 3 de diciembre de 2026. El [workflow #430](https://github.com/ChicasArqui/ciberheroes/actions/runs/47168169775) completó CI, despliegue y [verificación de Dev](https://github.com/ChicasArqui/ciberheroes/actions/runs/47168169775/job/144475614151). El [SHA 9b7070b6ffe90f1a3b57eb44d865e169825320d0](https://github.com/ChicasArqui/ciberheroes/commit/9b7070b6ffe90f1a3b57eb44d865e169825320d0) corresponde al [PR #35](https://github.com/ChicasArqui/ciberheroes/pull/35). /health respondió 200 con el mismo SHA, MongoDB conectado y catálogo publicado antes y después de Chrome y en la comprobación final. El CSS servido incluyó el ajuste móvil. [Registro de salud y CSS](guardian-dev.json) · [Smoke oficial](smoke-dev.txt)

## Panel del Guardián

| Escenario | Ancho útil / ancho de contenido, en px CSS | Controles recortados | Captura sanitizada |
| --- | ---: | ---: | --- |
| 320 × 844 | 320 / 320 | 0 | [320 px](capturas/guardian-320.png) |
| 360 × 844 | 360 / 360 | 0 | [360 px](capturas/guardian-360.png) |
| 390 × 844 | 390 / 390 | 0 | [390 px](capturas/guardian-390.png) |
| 760 × 844 | 745 / 745 | 0 | [760 px](capturas/guardian-760.png) |
| 1440 × 900 | 1425 / 1425 | 0 | [Escritorio](capturas/guardian-1440.png) |
| 1440 × 900 con zoom nativo al 200 % | 712 / 712 | 0 | [Zoom](capturas/guardian-zoom-200.png) |

Se usó una familia ficticia con dos perfiles de prueba. En cada escenario se comprobó el foco visible y que el centro del control enfocado siguiera disponible. Se probaron copiar, abrir y cerrar los formularios de alta, edición y renovación, y cancelar el diálogo de eliminación. La comprobación de copia usó un portapapeles simulado. Al 200 % se activó Cerrar sesión con Enter. El campo logoutHttp del registro del navegador corresponde al GET posterior a /api/guardian/family. La prueba complementaria en el mismo SHA confirmó POST /api/auth/logout con HTTP 200. El GET familiar con la sesión anterior pasó de HTTP 200 a 401. [Respuestas por ruta](logout-y-hsts.json). Las capturas ocultan el código familiar. [Mediciones](guardian-dev.json)

## Prueba manual de NVDA

En la prueba anterior, NVDA inició y produjo salida de voz, pero no se confirmaron anuncios vinculados a los cinco controles. En esta revisión, el control interactivo de Windows volvió a fallar al iniciar (error 3). La comprobación manual de los nombres y roles anunciados sigue pendiente. [Registro histórico de NVDA](../41cb698/lector-nvda.json)

1. Entrar a Dev con una familia ficticia que tenga un perfil. Abrir el panel en Chrome a 1440 × 900 y luego **NVDA → Herramientas → Visualizador de voz**. Volver a Chrome.
2. Pulsar Tab hasta **Copiar código familiar**, **Crear perfil**, **Editar perfil**, **Renovar PIN** y **Cerrar sesión**. Para cada control, registrar el nombre anunciado y el rol «botón». En Editar y Renovar, comprobar que se anuncia el nombre del perfil ficticio.
3. Repetir a 390 × 844 con la emulación móvil. Anotar SHA de /health, versión de NVDA, resolución y resultado de los cinco controles. Ocultar cualquier código, correo o credencial antes de adjuntar el registro.

## Estado de cierre

- **DEV-02 confirmado.** En la revisión del 3 de diciembre de 2026 se recibió la confirmación de Fátima de que los servicios de Render Dev y Prod utilizan bases de datos MongoDB distintas. La fuente es la confirmación de Fátima comunicada en la revisión del ticket. Se registra el resultado sin incluir credenciales ni cadenas de conexión.
- **SEG-02 parcial.** El código familiar visible de la maqueta se rechazó con HTTP 400 INVALID_INPUT en Dev sobre 41cb698. La contraseña del Guardián aparece enmascarada. No hay confirmación de la autora en las fuentes revisadas de que existiera un par fijo de inicio de sesión. Si la autora confirma que existía, falta comprobar su rechazo en Dev y guardar el resultado sanitizado. [Maqueta de CIB-19](https://linear.app/ciberheroes/issue/CIB-19/cuenta-real-del-guardian-y-creacion-de-familia) · [Resultado del código](../41cb698/zap-pasivo-41cb698.json)
- **HSTS documentado.** El 3 de diciembre de 2026 a las 13:41:27 (Lima), la portada HTTPS de Dev respondió 200 sin Strict-Transport-Security. /health devolvió 6b44a4e8cb7adf0987189cff0bf0344e60e44878 antes y después de la consulta. Se conserva la propuesta de activar HSTS sobre HTTPS con max-age=300 en Dev y aumentar la duración tras validar su cobertura. La decisión de aplicar o aplazar la propuesta aún no está registrada en el PR #34 ni en las fuentes de Linear consultadas. [Cabecera en 9b7070b](guardian-dev.json) · [Regla 10035 de ZAP en 41cb698](../41cb698/zap-pasivo-41cb698.json)
- **A11Y-05 pendiente.** Las comprobaciones de foco por teclado siguen aprobadas. Falta la evidencia de los anuncios reales de NVDA. [Prueba manual](#prueba-manual-de-nvda)

La regresión completa de 69 comprobaciones HTTP y el informe pasivo de ZAP corresponden al SHA 41cb698. El alcance de 9b7070b fue el smoke, el panel afectado por el CSS y la cabecera de la portada. [Informe de 41cb698](../41cb698/informe-tecnico-cib24.md)
