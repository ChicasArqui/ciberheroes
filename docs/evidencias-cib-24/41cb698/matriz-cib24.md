# CIB-24 · Matriz de regresión de 41cb698

Render Dev · `41cb698ebe4c6022fd93ca225406dae753dc7ffa` · [workflow #411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238)

| Caso | Esperado | Observado | Evidencia | Estado |
| --- | --- | --- | --- | --- |
| DEV-01 | SHA exacto, MongoDB conectado y catálogo publicado antes y después. | HTTP 200 y los tres valores en ambas consultas. Smoke aprobado. | [Inicio](health-antes.json) · [Fin](health-despues.json) · [Smoke](smoke-dev.txt) | PASS |
| GUA-01 | Registrar ambas familias ficticias e iniciar sesión. Obtener código familiar y crear perfiles. | Registro y altas 201, login y código 200. Listados persistieron. Se creó un perfil en UI móvil. | [API](api-resultados.json) · [Panel móvil](capturas/movil-guardian-panel.png) | PASS |
| CIB-01 | Seleccionar familia y verificar PIN. Rechazar PIN incorrecto. | Selección 200, PIN incorrecto 401, temporal 200 con PIN_CHANGE_REQUIRED. | [API](api-resultados.json) | PASS |
| CIB-02 | Exigir cambio al recargar, bloquear mapa, rechazar PIN inválido y otorgar sesión plena tras cambio. | Restricción restaurada en ambos tamaños, mapa 403 durante la restricción, entradas inválidas 400 y PIN_CHANGED 200. | [Complemento](api-complemento.json) · [Escritorio](capturas/escritorio-pin-obligatorio.png) · [Móvil](capturas/movil-pin-obligatorio.png) | PASS |
| CIB-03 | Confirmación, catálogo y recarga de una sesión plena. | Confirmación visible, cuatro módulos y catálogo cargado tras recargar. | [Escritorio](capturas/escritorio-catalogo-cargado.png) · [Móvil](capturas/movil-catalogo-cargado.png) | PASS |
| SEG-01 | Aislamiento de perfil y familia. Revocación tras el cambio y el cierre. | Accesos anónimos y roles incorrectos rechazados, intento sobre perfil ajeno 404, sesiones revocadas. Cierre infantil por teclado verificado de 200 a 401. | [Complemento](api-complemento.json) · [Cierre](ui-cierre.json) | PASS |
| A11Y-01 | Recorrer los pasos con teclado y observar etiquetas, foco y mensaje accesible de PIN. | Tab, Mayús+Tab y Enter usados en ambas resoluciones. Etiquetas en los formularios públicos y alerta de PIN observable. | [Pantallas públicas](accesibilidad-publica.json) · [Teclado](ui-teclado.json) | PASS |
| A11Y-02 | Sin desbordamiento horizontal en las vistas medidas. | Panel de Guardián móvil: 394 px de contenido frente a 390 px disponibles. | [Medición](ui-teclado.json) · [Panel móvil](capturas/movil-guardian-panel.png) | FAIL |
| A11Y-03 | Revisar zoom nativo y lector de pantalla. | Pendiente la comprobación manual. | [Informe](informe-tecnico-cib24.md) | PENDING |
| DAST-01 | Informe de observación pasiva de ZAP para el mismo SHA y el host Dev. | No se encontró informe del candidato. | [Workflow #411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238) | PENDING |
