# CIB-24 · Matriz de casos

Dev: https://miapp-dev-0pav.onrender.com · SHA: dac2c6a37995b0168e7d7ce399023b85bc9c4daf · [workflow #406](https://github.com/ChicasArqui/ciberheroes/actions/runs/47099805703)

| ID | Caso y esperado | Observado | Evidencia | Estado |
| --- | --- | --- | --- | --- |
| DEV-01 | /health 200 antes y después, MongoDB conectado, SHA de #406 y recursos React disponibles. | El mismo SHA respondió healthy/connected; smoke correcto. | [API](api-resultados.json), [salida final](health-despues.json), [smoke](smoke-dev.txt) | PASS |
| DEV-02 | Confirmar con el responsable la configuración y separación de la base. | Conectividad observada; configuración de la base pendiente de confirmar. | [Salud final](health-despues.json) | PENDING |
| GUA-01 | Registrar, volver a entrar y crear perfiles en dos familias. | Dos altas 201, tres perfiles 201, login y listados 200. Chrome mostró el panel de A. | [API](api-resultados.json), [panel sanitizado](capturas/escritorio-guardian-panel-sanitizado.png) | PASS |
| GUA-02 | Capturar por UI el alta y listado de la segunda familia. | Alta y listado de B acreditados por API; faltan esas capturas de pantalla. | [API](api-resultados.json), [guía](guia-recorrido-y-zap.md) | PENDING |
| CIB-01 | Buscar el código, seleccionar y verificar PIN temporal y definitivo. | Dos familias completaron el cambio y el reingreso. El PIN erróneo y el PIN temporal anterior fueron rechazados con 401 para Cometa. | [API](api-resultados.json) | PASS |
| CIB-02 | Aplicar cambio obligatorio, validar entradas y bloquear lecciones. | 200 PIN_CHANGE_REQUIRED, 403 en lecciones, tres 400 de validación de PIN y estado restringido conservado. | [API](api-resultados.json), [PIN de Nube](api-complemento.json) | PASS |
| CIB-03 | Confirmación visible, persistencia al recargar y salida del CiberHéroe. | Cometa y Faro confirmaron, recargaron lecciones y cerraron sesión en dos tamaños. | [UI](ui-autenticada.json), [escritorio](capturas/escritorio-ciberheroe-confirmacion.png), [móvil](capturas/movil-ciberheroe-confirmacion.png) | PASS |
| CIB-04 | Atestiguar la UI de cambio obligatorio y del error antes de enviar. | La API acreditó ambos controles. Faltan capturas de este estado UI. | [Guía para Nube](guia-recorrido-y-zap.md) | PENDING |
| SEG-01 | Aislar familia y rol y revocar la sesión anterior tras cambio de PIN o logout. | El Guardián B recibió 404 al editar el perfil A; A conservó su perfil. Sesiones de Guardián, infantil y restringida quedaron revocadas en los casos ejecutados. | [API](api-resultados.json), [aislamiento](api-complemento.json) | PASS |
| SEG-02 | Contrastar credenciales de maqueta y cobertura de cuotas de CIB-23. | Sin credenciales de maqueta verificadas ni prueba de agotamiento contra Dev. Los casos de cuota quedan limitados al entorno de pruebas de CIB-23. | [Guía](guia-recorrido-y-zap.md) | PENDING |
| A11Y-01 | Formularios públicos con etiquetas, foco inicial y sin desbordamiento. | Los dos formularios pasaron el muestreo en móvil y escritorio. | [Mediciones](accesibilidad-publica.json), [móvil](capturas/movil-ciberheroe-familia.png), [escritorio](capturas/escritorio-guardian-login.png) | PASS |
| A11Y-02 | Recorrido completo con teclado, zoom, lector de pantalla, errores y estado vacío. | Pendiente recorrido manual y capturas. | [Guía](guia-recorrido-y-zap.md) | PENDING |
| HTTP-01 | Inspección puntual de cabeceras y atributos de sesión. | Controles principales observados; faltan tres cabeceras explícitas en Inicio. | [Resultados](api-complemento.json), [hallazgos](informe-tecnico-cib24.md#hallazgos-observados) | PASS |
| DAST-01 | Análisis pasivo ZAP sobre Dev y clasificación de alertas. | Pendiente exportar informe de ZAP Desktop. | [Configuración](guia-recorrido-y-zap.md#owasp-zap-pasivo) | PENDING |

