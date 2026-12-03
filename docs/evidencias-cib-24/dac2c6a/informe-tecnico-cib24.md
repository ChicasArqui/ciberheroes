# CIB-24 · Informe técnico de ejecución

- Dev: https://miapp-dev-0pav.onrender.com
- SHA evaluado: dac2c6a37995b0168e7d7ce399023b85bc9c4daf
- Workflow: [#406 · CI/CD CiberHeroes](https://github.com/ChicasArqui/ciberheroes/actions/runs/47099805703)
- Comprobación API inicial: 2026-12-03T13:58:42.888Z (UTC). Comprobación final: 2026-12-03T09:03:15.4629968-05:00 (Lima).
- Estado global: PENDING. Falta el informe de ZAP pasivo y la revisión manual completa de accesibilidad.

## Resultado reproducible

Se verificó /health antes y después de las pruebas, con HTTP 200, estado healthy, MongoDB connected y el mismo SHA. Pasó el [smoke del SHA](smoke-dev.txt), con el HTML y los recursos de React y el 401 esperado de lecciones anónimas. El estado connected prueba conectividad del servicio; el equipo de Dev debe confirmar la separación de la base mediante la configuración autorizada.

Pasaron 69 de 69 comprobaciones HTTP, incluidos los dos controles de salud del flujo principal y el control complementario. Se crearon dos Guardianes ficticios en example.com y tres perfiles de prueba. El historial con HTTP y códigos, sin cuerpos sensibles, está en [API principal](api-resultados.json) y [API complementaria](api-complemento.json).

El recorrido de Chrome confirmó el panel del Guardián A y la confirmación, recarga de lecciones y salida del CiberHéroe en escritorio y móvil. La familia A se probó a 1440×900 y la B a 390×844. En las cuatro pantallas públicas se observaron campos etiquetados, foco inicial visible tras Tab y ausencia de desplazamiento horizontal del documento. La comprobación de foco inicial tiene alcance de muestreo.

## Hallazgos observados

| Hallazgo | Severidad preliminar | Evidencia y tratamiento |
|---|---|---|
| HTTP-01 · La respuesta de Inicio por HTTPS no incluyó Strict-Transport-Security. | Baja, pendiente de revisar el alcance en Render. | [Cabeceras observadas](api-complemento.json). Confirmar la política del proxy y del dominio antes de decidir sobre el ajuste y repetir la comprobación. |
| HTTP-02 · La respuesta de Inicio no incluyó Referrer-Policy ni Permissions-Policy explícitas. | Informativa. | [Cabeceras observadas](api-complemento.json). Revisar la política aplicada por el navegador y el alcance previsto. |

Se observaron CSP, X-Frame-Options DENY, X-Content-Type-Options nosniff y, al iniciar sesión de Guardián, cookie Secure/HttpOnly/SameSite=Lax y Cache-Control no-store. El resumen no incluye valores de sesión. Los rechazos HTTP 400, 401, 403 y 404 esperados son resultados de controles y se registran como PASS.

## Pendientes para aceptación

- Ejecutar ZAP pasivo en Safe Mode con el contexto exclusivo de Dev y adjuntar su informe sanitizado. La inspección HTTP registrada aquí se realizó por separado.
- Completar las comprobaciones manuales de teclado, zoom, lector de pantalla, mensajes anunciados, vacío y estado de carga en el recorrido autenticado. Capturar el cambio obligatorio con Nube, que conserva su PIN temporal.
- Revisar que la configuración de Render corresponda a la base Dev autorizada y completar la revisión de los casos de maqueta, límites y tratamiento de hallazgos según CIB-24.
- Repetir /health cuando finalice la sesión manual y ZAP. Si cambia el SHA, registrar evidencia separada y volver a comprobar los casos afectados.

[Matriz](matriz-cib24.md) · [Guía de recorrido y ZAP](guia-recorrido-y-zap.md) · [Salud posterior](health-despues.json)

