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
3. Para móvil, abrir la emulación de Chrome, elegir 390 × 844, devolver el foco al panel y repetir con Tab y Mayús+Tab. Si el botón Cerrar sesión solo muestra el icono, debe conservar su nombre anunciado.
4. Guardar diez resultados (cinco controles por tamaño), con SHA de /health, versión de NVDA y Chrome, fecha, resolución, nombre y rol exactos que se oyeron. Marcar como aprobado solo el control que anuncie correctamente ambos. Si hay un fallo, incluir el anuncio observado y cómo reproducirlo. Ocultar el código, el correo y las credenciales.

| Control | Nombre accesible esperado según el código | Rol esperado |
| --- | --- | --- |
| Copiar código | Copiar código familiar | botón |
| Crear | Crear perfil | botón |
| Editar | Editar perfil de [apodo ficticio] | botón |
| Renovar | Renovar PIN de [apodo ficticio] | botón |
| Salir | Cerrar sesión | botón |

## Estado de cierre

- **DEV-02 confirmado.** En la revisión del 3 de diciembre de 2026 se recibió la confirmación de Fátima de que los servicios de Render Dev y Prod utilizan bases de datos MongoDB distintas. La fuente es la confirmación de Fátima comunicada en la revisión del ticket. Se registra el resultado sin incluir credenciales ni cadenas de conexión.
- **SEG-02 cerrado.** El código familiar visible se rechazó con HTTP 400 INVALID_INPUT en Dev sobre 41cb698. La autora de CIB-19 confirmó que usó una cuenta de prueba registrada para la demo y que la maqueta carecía de un correo y una contraseña fijos del Guardián. La prueba de rechazo de un par fijo no aplica. [Confirmación](#inicio-de-sesión-de-la-maqueta) · [Evidencia HTTP del código](../41cb698/zap-pasivo-41cb698.json)
- **HSTS documentado.** El 3 de diciembre de 2026 a las 13:41:27 (Lima), la portada HTTPS de Dev respondió 200 sin Strict-Transport-Security. /health devolvió 6b44a4e8cb7adf0987189cff0bf0344e60e44878 antes y después de la consulta. Se conserva la propuesta de activar HSTS sobre HTTPS con max-age=300 en Dev y aumentar la duración tras validar su cobertura. La decisión de aplicar o aplazar la propuesta aún no está registrada en el PR #34 ni en las fuentes de Linear consultadas. [Cabecera en 9b7070b](guardian-dev.json) · [Regla 10035 de ZAP en 41cb698](../41cb698/zap-pasivo-41cb698.json)
- **A11Y-05 pendiente.** Las comprobaciones de foco por teclado siguen aprobadas. Falta la evidencia de los anuncios reales de NVDA. [Prueba manual](#prueba-manual-de-nvda)

## Comprobaciones restantes

### Inicio de sesión de la maqueta

La autora de CIB-19 confirmó, según lo comunicado en esta revisión de CIB-24: «En el video usé una cuenta de prueba registrada para la demo. La maqueta no tenía correo ni contraseña fijo para el guardián». El subcaso de rechazo de un acceso fijo se cierra como no aplicable. El resultado comprobado del código familiar de muestra sigue asociado a 41cb698. [Referencia de CIB-19](https://linear.app/ciberheroes/issue/CIB-19/cuenta-real-del-guardian-y-creacion-de-familia)

### Activación de HSTS

Emitir Strict-Transport-Security: max-age=300 en un único punto de la cadena HTTPS. Preferir el borde que termina TLS si permite configurar la cabecera. Si se aplica en Express, colocarla antes de recursos, rutas y errores, condicionada a req.secure, y comprobar que el proxy confiable reemplaza X-Forwarded-Proto. Mantener la configuración actual de trust proxy salvo que la topología validada exija modificarla. Empezar sin includeSubDomains ni preload y aumentar max-age solo tras aprobar la validación. [Express detrás de proxies](https://expressjs.com/en/guide/behind-proxies/) · [Guía HSTS de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Strict_Transport_Security_Cheat_Sheet.html)

Tras un cambio autorizado en Dev, guardar SHA antes y después y comprobar una sola cabecera HSTS con max-age=300 en la portada, /health, un recurso de React y una respuesta 401 de la API. Por HTTP debe seguir funcionando la redirección a HTTPS, sin bucles. Con un perfil nuevo de navegador, comprobar la portada, los recursos y una entrada y salida del Guardián. El smoke debe mantener los estados esperados de la API. Si devuelve fallos, conservar la salida y no aumentar max-age. Si se retira la política, servir max-age=0 sobre HTTPS para que los navegadores que reciban esa respuesta la borren. No se aplicaron cambios de configuración ni se repitieron las pruebas aprobadas en esta revisión.

La regresión completa de 69 comprobaciones HTTP y el informe pasivo de ZAP corresponden al SHA 41cb698. El alcance de 9b7070b fue el smoke, el panel afectado por el CSS y la cabecera de la portada. [Informe de 41cb698](../41cb698/informe-tecnico-cib24.md)
