# CIB-24 · Regresión en Render Dev

- Candidato `41cb698ebe4c6022fd93ca225406dae753dc7ffa`.
- [Render Dev](https://miapp-dev-0pav.onrender.com/) · [workflow #411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238) · [verificación exitosa del último intento](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238/job/144406514337).
- Lima, 3 de diciembre de 2026. [Inicio 11:24](health-antes.json) → [fin 11:31](health-despues.json). El SHA permaneció igual, MongoDB conectado y catálogo publicado. Se volvió a ejecutar el [smoke del candidato](smoke-dev.txt).

## Regresión

Las **69 comprobaciones HTTP** de esta ejecución pasaron. Se crearon dos Guardianes y tres perfiles ficticios por API y un perfil adicional por la interfaz móvil. El flujo incluyó registro, inicio de sesión, código familiar, listado y alta, PIN temporal, sesión restringida, cambio obligatorio, confirmación, recarga y salida. Se comprobó que el Guardián B recibiera `404 PROFILE_NOT_FOUND` al intentar editar un perfil ficticio de A y que el perfil de A conservara sus datos. El PIN incorrecto y el temporal anterior fueron rechazados. Los permisos de Guardián y CiberHéroe y la revocación después del cambio y de la salida se comprobaron con las sesiones de prueba. [API principal](api-resultados.json) · [API complementaria](api-complemento.json)

El mapa devolvió `200` después del cambio y cuatro módulos de cinco niveles de `us05-v2`. En Chrome se verificó su carga completa después de recargar. La navegación por Tab, Mayús+Tab y Enter se comprobó a **1440×900** y **390×844**. En ambos tamaños se pudo avanzar desde el acceso, ver el cambio obligatorio después de recargar, enviar y corregir la confirmación de PIN, llegar a «Acceso confirmado» y cerrar sesión por teclado. Se observó `role="alert"` para el error de PIN y se confirmó por HTTP que la sesión pasó de `200` a `401` después del cierre. Los intentos iniciales del arnés requirieron esperar la navegación de salida y seleccionar el control de escritorio por su nombre accesible. [Teclado](ui-teclado.json) · [Cierre](ui-cierre.json) · [Capturas](capturas)

## Hallazgos

| ID | Observación | Estado |
| --- | --- | --- |
| A11Y-01 | El panel autenticado del Guardián en móvil tuvo `scrollWidth: 394` con área de contenido de `390` px. Se completó el recorrido por teclado. Los formularios públicos y los pasos infantiles medidos conservaron su ancho. | Abierto · desbordamiento de 4 px en el panel móvil. |
| HTTP-01 | La portada por HTTPS incluyó CSP, `X-Frame-Options: DENY` y `X-Content-Type-Options: nosniff`. No se observó HSTS en esa respuesta. La cookie de Guardián presentó Secure, HttpOnly y SameSite=Lax, y el inicio de sesión respondió con no-store. | Observación de cabecera · confirmar política de HSTS en el borde si se exige para promoción. |
| HTTP-02 | La portada no incluyó `Referrer-Policy` ni `Permissions-Policy` explícitas en la respuesta observada. | Informativa. |

## Pendientes

- Incorporar un informe pasivo de OWASP ZAP vinculado a este mismo SHA. No se encontró en el workflow, la discusión del PR, Linear ni en las evidencias consultadas. La inspección de cabeceras se ejecutó por separado.
- Corregir y repetir la medición del panel móvil. El muestreo de accesibilidad registra foco y semántica de errores. Zoom nativo y lector de pantalla quedan fuera de esta ejecución.
- Confirmar con el equipo la configuración de aislamiento de la base Dev si ese dato se requiere para el cierre. `/health` acredita conectividad. El despliegue ya está validado en el workflow y en Dev.

La evidencia histórica de `dac2c6a` y sus nueve capturas se conserva en la carpeta separada. El estado de aceptación global de CIB-24 permanece pendiente.
