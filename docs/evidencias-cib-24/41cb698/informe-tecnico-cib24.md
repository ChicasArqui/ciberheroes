# CIB-24 · Regresión en Render Dev

- Candidato `41cb698ebe4c6022fd93ca225406dae753dc7ffa`.
- [Render Dev](https://miapp-dev-0pav.onrender.com/) · [workflow #411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238) · [verificación exitosa del último intento](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238/job/144406514337).
- Lima, 3 de diciembre de 2026. [Inicio 11:24](health-antes.json) → [fin 11:31](health-despues.json). El SHA permaneció igual, MongoDB conectado y catálogo publicado. Se volvió a ejecutar el [smoke del candidato](smoke-dev.txt).

## Regresión

Las **69 comprobaciones HTTP** de esta ejecución pasaron. Se crearon dos Guardianes y tres perfiles ficticios por API y un perfil adicional por la interfaz móvil. El flujo incluyó registro, inicio de sesión, código familiar, listado y alta, PIN temporal, sesión restringida, cambio obligatorio, confirmación, recarga y salida. Se comprobó que el Guardián B recibiera `404 PROFILE_NOT_FOUND` al intentar editar un perfil ficticio de A y que el perfil de A conservara sus datos. El PIN incorrecto y el temporal anterior fueron rechazados. Los permisos de Guardián y CiberHéroe y la revocación después del cambio y de la salida se comprobaron con las sesiones de prueba. [API principal](api-resultados.json) · [API complementaria](api-complemento.json)

El mapa devolvió `200` después del cambio y cuatro módulos de cinco niveles de `us05-v2`. En Chrome se verificó su carga completa después de recargar. La navegación por Tab, Mayús+Tab y Enter se comprobó a **1440×900** y **390×844**. En ambos tamaños se pudo avanzar desde el acceso, ver el cambio obligatorio después de recargar, enviar y corregir la confirmación de PIN, llegar a «Acceso confirmado» y cerrar sesión por teclado. Se observó `role="alert"` para el error de PIN y se confirmó por HTTP que la sesión pasó de `200` a `401` después del cierre. Los intentos iniciales del arnés requirieron esperar la navegación de salida y seleccionar el control de escritorio por su nombre accesible. [Teclado](ui-teclado.json) · [Cierre](ui-cierre.json) · [Capturas](capturas)

## Seguimiento del candidato

El 3 de diciembre de 2026, la consulta inicial de este seguimiento devolvió 41cb698. Durante las comprobaciones nuevas, /health volvió a responder HTTP 200 a las 12:01:58 y a las 12:02:07 (Lima), con el SHA completo sin cambios, MongoDB conectado y catálogo publicado. El workflow #411 figura completado con éxito. El CSS de este SHA precede al parche, que sigue sin commit en la rama fix/cib24-guardian-overflow. [Salud y estados UI](estados-ui-cib24.json) · [Workflow #411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238)

Se verificó el estado vacío real de una familia ficticia nueva a 1440×900 y 390×844, con HTTP 200 y cero perfiles. En Chrome se pausó la petición de perfiles para observar la carga y se simuló un fallo de transporte para comprobar la alerta y la recuperación con Reintentar por teclado. El rechazo de PIN incorrecto y anterior está en el registro HTTP. El ticket CIB-19 identifica el video de referencia CiberHeroes-v9-guardian.mp4. Sigue pendiente contrastar los valores exactos de esa maqueta en Dev. [Estados UI](estados-ui-cib24.json) · [Rechazos HTTP](api-resultados.json)

El build local con el parche CSS pasó a 320, 360, 390 y 760 px, en escritorio y con zoom nativo al 200 %. Los controles comprobados conservaron foco visible y quedaron dentro del área útil. Se ejercitaron formularios por teclado y el cierre de sesión al 200 % dejó la consulta familiar en 401. Frontend: 93 pruebas aprobadas, lint y build correctos. El SHA registrado es la base del parche local. [Resultados del build local](../parche-local-guardian/validacion-local.json)

## Hallazgos

| ID | Observación | Estado |
| --- | --- | --- |
| A11Y-02 | Pie del Guardián: 4 px visuales a 390 y 360 px. A 320 px se recortan bordes de ocho controles. Al 200 % nativo quedan 10 px de exceso y los controles comprobados se mantienen utilizables. | Corregido en local, pendiente en Dev. [Diagnóstico y verificación](seguimiento-accesibilidad.md). |
| HTTP-01 | La portada por HTTPS incluyó CSP, `X-Frame-Options: DENY` y `X-Content-Type-Options: nosniff`. No se observó HSTS en esa respuesta. La cookie de Guardián presentó Secure, HttpOnly y SameSite=Lax, y el inicio de sesión respondió con no-store. | Observación de cabecera · confirmar política de HSTS en el borde si se exige para promoción. |
| HTTP-02 | La portada no incluyó `Referrer-Policy` ni `Permissions-Policy` explícitas en la respuesta observada. | Informativa. |

## Pendientes

- DAST-01 sigue pendiente. El workflow #411 tiene cero artefactos y no apareció un informe en los comentarios y revisiones del PR #34, Linear ni en las carpetas locales de evidencias. Quedan por comprobar la fecha, el SHA, el alcance exclusivo de Dev y el tratamiento de hallazgos cuando exista el informe. Las observaciones de cabeceras provienen de la regresión HTTP.
- Validar el parche CSS en Dev sobre el nuevo SHA y confirmar los anuncios de nombre y rol con un lector de pantalla en una sesión interactiva. [Pasos](seguimiento-accesibilidad.md#lector-de-pantalla).
- Completar SEG-02 en Dev con los valores de la maqueta de CIB-19 y registrar el resultado sanitizado del rechazo. [Maqueta de CIB-19](https://linear.app/ciberheroes/issue/CIB-19/cuenta-real-del-guardian-y-creacion-de-familia)
- Confirmar con el equipo que Render Dev usa una base separada de Prod y dejar evidencia sanitizada de la configuración. `/health` acredita conectividad.

La evidencia histórica de `dac2c6a` y sus nueve capturas se conserva en la carpeta separada. El estado de aceptación global de CIB-24 permanece pendiente.
