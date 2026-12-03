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

El helper de control de Windows no inició. Falta verificar los anuncios reales en una sesión interactiva.

1. Entrar a Dev con una familia ficticia que tenga un perfil. Abrir el panel en Chrome a 1440 × 900 y luego **NVDA → Herramientas → Visualizador de voz**. Volver a Chrome.
2. Pulsar Tab hasta **Copiar código familiar**, **Crear perfil**, **Editar perfil**, **Renovar PIN** y **Cerrar sesión**. Para cada control, registrar el nombre anunciado y el rol «botón». En Editar y Renovar, comprobar que se anuncia el nombre del perfil ficticio.
3. Repetir a 390 × 844 con la emulación móvil. Anotar SHA de /health, versión de NVDA, resolución y resultado de los cinco controles. Ocultar cualquier código, correo o credencial antes de adjuntar el registro.

## Pendientes de aceptación

- **A11Y-05.** Registrar los anuncios de NVDA.
- **SEG-02.** La contraseña del video de CIB-19 está enmascarada. Solicitar a la autora que confirme si había un par fijo de inicio de sesión. Si existía, comprobar su rechazo y guardar el resultado sanitizado. El rechazo del código familiar ya está documentado sobre 41cb698. [Maqueta de CIB-19](https://linear.app/ciberheroes/issue/CIB-19/cuenta-real-del-guardian-y-creacion-de-familia) · [Resultado del código](../41cb698/zap-pasivo-41cb698.json)
- **HSTS.** La portada HTTPS respondió 200 sin Strict-Transport-Security. Propuesta: emitir la cabecera en la capa que termina TLS o en Express para solicitudes HTTPS reconocidas por el proxy de confianza. Validar primero en Dev con max-age=300 y aumentar a 31536000 tras comprobar cobertura HTTPS y ausencia de regresiones. Evaluar includeSubDomains y preload por separado. Falta la decisión del equipo. [Guía de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Strict_Transport_Security_Cheat_Sheet.html). [Cabecera en 9b7070b](guardian-dev.json) · [Regla 10035 de ZAP en 41cb698](../41cb698/zap-pasivo-41cb698.json)

La regresión completa de 69 comprobaciones HTTP y el informe pasivo de ZAP corresponden al SHA 41cb698. El alcance de 9b7070b fue el smoke, el panel afectado por el CSS y la cabecera de la portada. [Informe de 41cb698](../41cb698/informe-tecnico-cib24.md)
