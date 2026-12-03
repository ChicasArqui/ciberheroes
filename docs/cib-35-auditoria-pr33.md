# Auditoría de integración del PR #33 · CIB-35

Evaluación local del 3 de diciembre de 2026 en `feature/cib35-mapa`. SHA base `ffaffcd0380ad64d642fca78c47bc26421495392` y cambios locales del diff adjunto. El SHA de Git identifica la base. La evidencia local incluye cambios sin commit y queda pendiente repetirla sobre el SHA integrado. Las referencias de PR se consultaron en solo lectura.

## Hallazgos y plan de integración

### CIB-35 y CIB-36

- El [PR #33](https://github.com/ChicasArqui/ciberheroes/pull/33) monta `GET /api/child/me/progress` en `profiles/child-auth.routes.js`, con `requireCompletedChildSetup` y `getChildProgress` de `learning/learning-progress.js`. El [PR #32](https://github.com/ChicasArqui/ciberheroes/pull/32), SHA `67a1bd1847ee7f0a7d1d62f1e8f17111efacf033`, agrega el mismo método y ruta mediante `progress/child-progress.routes.js` montado bajo `/api/child`. Ambos usan `req.childProfile._id`, leen `child_progress` y devuelven `{ progress: { xp, gems, completedLevelIds } }` sin crear documentos al consultar. El montaje de ambos haría que Express atendiera la primera ruta y ocultara la segunda.
- Mantener la ruta actual del #33 al integrar el #32 y trasladar sus pruebas de contrato, sesión plena y aislamiento a la implementación conservada. El modelo `ChildProgress` del #32 puede quedar como único modelo canónico, utilizado desde un solo servicio de progreso cuando se integren sus demás consumidores. Sustituir las llamadas nativas del #33 de forma coordinada, manteniendo la misma colección, las mismas claves, `ownedAccessoryIds`, la misma sesión MongoDB del escritor y las pruebas de rollback. Quitar el montaje y handler duplicados solo después de comprobar el caso combinado. Preservar el saldo disponible de gemas para la futura tienda.
- El #32 deja pendiente `GET /api/child/learning/levels/:levelId/attempt`. Al agregarlo, reutilizar `toAttemptDto`, resolver por `profileId` autenticado, recuperar el catálogo del intento y permitir consultar el último estado, incluido el terminal. Preservar el `POST /attempts` del #33 que reanuda un intento activo o inicia uno nuevo. Mantener un único escritor de transición, premios y recibos, y el índice único de intento activo. Actualizar los ejemplos compartidos con `revision`, `expectedRevision` y el DTO autorizado del 409. [Criterios CIB-36](https://linear.app/ciberheroes/issue/CIB-36/us04-persistir-intentos-y-acreditar-xp-y-gemas-una-sola-vez)
- Se comprobó localmente el bug de revisión desactualizada y el orden de búsqueda de recibos con las pruebas del diff. La corrección mantiene la respuesta histórica del recibo, incluso si el saldo vigente cambió. El cliente consulta `GET /api/child/me/progress` para recuperar el saldo actual. Las claves de recibos anteriores que carecen de revisión permanecen reservadas. [Criterios CIB-35](https://linear.app/ciberheroes/issue/CIB-35/us03-conectar-mapa-y-motor-de-misiones-al-catalogo-de-mongodbc)

### CIB-37

- El #33 ya incorpora `learning-catalog.us05-v2.json`, con cuatro módulos, cinco niveles por módulo y tres preguntas por nivel. Reutilizar ese archivo y el publicador al integrar los lotes de CIB-37. Una corrección posterior de contenido requiere un `us05-vN` mayor y conservar los IDs de los niveles para que sigan enlazando el progreso y el premio previo. Mantener los catálogos históricos que referencien intentos.
- El selector elige el máximo numérico publicado y válido. El publicador serializa escrituras mediante un documento compartido de MongoDB, rechaza nuevas publicaciones inferiores y preserva fecha y contenido en repeticiones idénticas. Está pendiente la revisión pedagógica cruzada y la matriz ejecutada en Dev. [Criterios CIB-37](https://linear.app/ciberheroes/issue/CIB-37/us05-publicar-cuatro-modulos-de-cinco-niveles-con-progresion)

### CIB-42

Comparación con el [PR #30](https://github.com/ChicasArqui/ciberheroes/pull/30), SHA `02bc07a04c486cac983ceccb740671b42e6f0e33`.

| Archivo | Coincidencia o conflicto | Integración pendiente |
| --- | --- | --- |
| `.github/workflows/ci.yml` | Ambos conservan replica set, tests, lint, build y smoke. El #33 comprueba catálogo publicado en el smoke Docker y Dev. El #30 usa CodeQL y ZAP reutilizables, auditoría de ejecución y desarrollo, evidencias sanitizadas, smoke autenticado y compuertas de despliegue por SHA. | Conservar un solo workflow y las compuertas del #30. En su job Docker añadir al contenedor los valores de simulación Render que usa el #33 y exigir catálogo además de SHA y MongoDB. Conservar la prueba autenticada. Dejar ZAP pasivo sobre su contenedor aislado y sus fixtures. DAST autenticado sigue como evidencia aparte. |
| `backend/src/app.js` y `backend/src/server.js` | Comparten cabeceras, control de origen, no-store y sesión. El #30 agrega `routeRateLimiters` a los parámetros de los routers y `sendRouteRateLimitError`. El #33 monta learning y expone la publicación en `/health`. | Conservar ambos cambios y el orden del middleware. Pasar `routeRateLimiters` en el orden que espera `createChildAuthRoutes` del #30, mantener el control de PIN y resolver la ruta de progreso duplicada. En el arranque conservar el orden índices → publicación comprobada → escucha. Repetir pruebas de seguridad, sesión restringida, Turnstile, orígenes y revocación. |
| `scripts/verify-deployment.cjs` y `scripts/deploy-development.cjs` | Ambos verifican `/health` y rutas protegidas. El #33 exige `learningCatalog: published` y comprueba los dos endpoints nuevos. El #30 exporta `verify` y `verifyHealth`, acepta transporte inyectado y usa `deploy-development.cjs` con comprobación del SHA. Su opción `checks` todavía carece de `requireLearningCatalog`. | Integrar `requireLearningCatalog` en el `verifyHealth` exportado y transmitirlo desde `verify`, CLI y el `checks` de `deploy-development.cjs`. Unir la lista de rutas protegidas y conservar los códigos exactos y el rechazo de redirecciones. Mantener las pruebas de transporte y añadir casos de catálogo ausente/presente para el smoke integrado. |

La validación que informa el #30 corresponde a sus propios candidatos. En el SHA integrado quedan pendientes CodeQL, ZAP, evidencias sanitizadas y smoke autenticado. Mantener la CSP y los orígenes explícitos de Turnstile, las cuotas compartidas para rutas equivalentes y el umbral Jest de 85 % en las cuatro métricas. [Criterios CIB-42](https://linear.app/ciberheroes/issue/CIB-42/ts02-integrar-sast-dast-y-cabeceras-conservando-la-ci-actual)

## Validación posterior al merge

1. Confirmar el SHA integrado de `main` y el run que lo probó. Conservar el reporte de pruebas/cobertura, ESLint, auditoría, CodeQL y ZAP aislado con el mismo SHA.
2. Confirmar con la persona a cargo de Dev que el servicio Render de desarrollo usa `RENDER=true`, la URL externa Dev, `RENDER_GIT_BRANCH=main`, `APP_ORIGIN` igual a esa URL y `LEARNING_DEV_DATABASE` exactamente igual a la base de destino en `MONGODB_URI`. Son necesarios replica set y permisos limitados sobre la base asignada, incluida `learning_catalog_publication`. Usar el hook y las credenciales configurados en CI según el procedimiento del #30.
3. Tras el despliegue autorizado, comprobar con el smoke el SHA exacto, MongoDB conectado, catálogo publicado, recursos React y códigos 401 de rutas protegidas. En una terminal PowerShell con el SHA proporcionado por CI, la comprobación de solo lectura es:

   ```powershell
   $env:EXPECTED_COMMIT = '<SHA integrado completo>'
   node scripts/verify-deployment.cjs https://miapp-dev-0pav.onrender.com --require-database --require-learning-catalog
   Remove-Item Env:EXPECTED_COMMIT
   ```

4. Con dos familias ficticias autorizadas, abrir el mapa, reanudar una misión, comprobar premio y saldo en una sesión nueva y verificar el aislamiento. Completar en Dev la matriz de los 20 niveles y registrar versión, capturas sanitizadas, SHA y URL del run. CIB-43 además requiere recorrido completo con tienda, trofeos, personalización y Guardián, controles HTTP, accesibilidad, tiempos y revisión del equipo. [Criterios CIB-43](https://linear.app/ciberheroes/issue/CIB-43/ts03-aceptar-el-recorrido-completo-con-dos-familias-y-un-mismo-sha)

El indicador `learningCatalog` de `/health` registra el resultado de publicación al arrancar. La consulta autenticada del mapa verifica además que el catálogo sigue disponible al ejecutar el caso en Dev.

## Matriz de evidencia

Para las filas locales se usó Node `24.22.3`, Windows y los cambios de esta auditoría sobre el SHA base indicado arriba. `API` refiere a [`backend/tests/child-auth.integration.test.js`](../backend/tests/child-auth.integration.test.js) con MongoDB local `rs0`. `UI` refiere a [`frontend/src/pages/ChildLearningSpace.test.jsx`](../frontend/src/pages/ChildLearningSpace.test.jsx) con Vitest y respuestas simuladas. Los estados de GitHub Actions y Render se refieren al futuro SHA integrado.

| Criterio | Caso y evidencia | Esperado | Observado | Entorno y estado | Dependencia pendiente |
| --- | --- | --- | --- | --- | --- |
| CIB-35 · conflicto de pestañas | API `reanuda una mision y acredita el primer premio una sola vez` y UI | Ambas pestañas parten de revisión 0 y dos escudos. Un fallo se confirma y una respuesta antigua obtiene 409. | El intento vigente quedó en revisión 1 y un escudo. La interfaz aplicó el DTO sin reenviar. MongoDB conservó un recibo y ningún premio por el conflicto. | Local API y UI · PASS | Grabación del flujo en el SHA integrado. |
| CIB-35/CIB-36 · recibo y carreras | API `reanuda una mision…`, prueba de rollback y UI de reintento | Mismo `requestId` y cuerpo recuperan el resultado. Dos claves distintas en la misma revisión aplican un único avance/premio. | Repetición exacta devuelve el resultado previo, cambiar el cuerpo devuelve 409 y las dos respuestas correctas concurrentes devuelven 200/409 con un único premio. | Local API y UI · PASS | Ejecución combinada con #32 y clientes del saldo. |
| CIB-36 · rollback e integridad | API `revierte el premio, el intento y el recibo…` | Al fallar después de escribir dentro de la transacción y antes del commit, intento, saldo y recibo se revierten. | HTTP 500, intento anterior intacto, saldo inicial y cero recibos. Reintentar el mismo cuerpo acredita una sola vez. | Local MongoDB `rs0` · PASS | Integrar y repetir con el modelo canónico de progreso. |
| CIB-35/CIB-36 · aislamiento y sesión | API de intento, progreso y rollback | Solo sesión infantil plena. Un perfil ajeno recibe 404 del intento y consulta únicamente su propio progreso. | Restricción 403 por PIN, ausencia de sesión 401, intento ajeno 404 y segunda familia con saldo propio incluso al enviar otro `profileId`. | Local MongoDB `rs0` · PASS | Pruebas adicionales de ambos PR sobre el mismo SHA. |
| CIB-35/CIB-36 · reanudación y saldo | API de versión histórica y 20 niveles, UI de recuperación | Reabrir conserva intento, pregunta, escudos, feedback y catálogo. Agotar escudos permite otro intento. Al iniciar sesión de nuevo se conserva el saldo. | Reanudación profunda igual al DTO anterior, `EXHAUSTED` persistido con 0 escudos y nuevo intento en revisión 0. El saldo vuelve desde MongoDB. | Local API y UI · PASS | GET del último intento de CIB-36, canje real y recorrido en Dev. |
| CIB-37 · versión publicada | API `el catálogo activo usa la versión numérica válida…` y pruebas de publicación | v3 gana aunque v2 tenga fecha posterior, v10 gana a v9, borradores se excluyen y publicaciones concurrentes no retroceden. | Todos los casos pasaron; se preservaron fecha, contenido, catálogos ya publicados e intentos históricos. | Local MongoDB `rs0` · PASS | Verificación de Dev con el SHA integrado. |
| CIB-37 · cantidad, orden y economía | API `publica el catálogo completo y verifica…` | 4 módulos, 20 niveles, 60 preguntas, bloqueo secuencial y premios según el catálogo. | Los 20 niveles completaron las aserciones de la matriz inferior. El seed idéntico conservó el catálogo y el saldo. | Local MongoDB `rs0` · PASS | Revisión pedagógica cruzada y matriz ejecutada en Dev. |
| Render Dev · publicación automática | Arranque de `backend/src/server.js` con variables Render simuladas y `scripts/verify-deployment.cjs` sobre loopback | Base errónea impide arrancar. Base correcta publica antes de servir y conserva la fecha al reiniciar. | Base de prueba inicialmente vacía. Se rechazó la configuración incorrecta. Dos arranques correctos aprobaron el smoke y dejaron un documento idéntico. | Local, Render simulado y MongoDB `rs0` · PASS | Ejecución Docker/CI y Render real. |
| CIB-37 · seed local | Dos ejecuciones de `backend/scripts/seed-learning-map.cjs` contra otra base de pruebas local | La primera publica `us05-v2`; la segunda reconoce la publicación. | Código de salida cero en ambas. Resultados `publicado` y `ya publicado`. | Local MongoDB `rs0` · PASS | Publicación real en Render con el SHA integrado. |
| CIB-42 · regresión | `npm run test:mongo`, Vitest, ESLint y Vite | Suite completa, cobertura ≥85 % y build correcto. | 441/441 Jest en 39 suites, 92/92 Vitest en 4 archivos, lint y build correctos. Cobertura 93,74 % sentencias, 86,73 % ramas, 98,87 % funciones y 94,53 % líneas. | Local · PASS | Repetir en candidato integrado. |
| CIB-42 · dependencias | `npm audit --audit-level=high`, con y sin `--omit=dev`, en raíz, backend y frontend | Registrar resultados por alcance y bloquear altos/críticos. | Producción: 0 en los tres paquetes. Auditoría completa: 18 moderados en raíz y 0 en backend/frontend. Raíz usa `glob@13.0.7` y `minimatch@10.2.6` transitivos de Jest. Cero altos o críticos. | Local, registro oficial npm · PASS para umbral `high` | CIB-42 debe evaluar actualización de la cadena Jest, repetir auditoría y registrar su decisión. |
| CIB-42 · evidencia por SHA | CI, Docker smoke, CodeQL, ZAP y artefactos del candidato integrado | Resultados y reportes enlazados al mismo SHA. | Sin ejecución de este candidato en GitHub Actions. Docker no estuvo disponible en esta sesión. | CI · PENDING | Integración con PR #30. |
| CIB-43 · aceptación | Recorrido integral, dos familias, matriz, accesibilidad, métricas y revisión cruzada | Evidencia real de Dev para el SHA integrado. | Pendiente recorrido en Dev y comprobaciones de producto. | Dev · PENDING | CIB-36/37/38/40/41/42 y revisión del equipo. |

Advisories de desarrollo observados en raíz. [Glob GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) · [Glob GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) · [Minimatch GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Minimatch GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## CIB-37 · matriz local de los veinte niveles

Versión `us05-v2`, con el SHA base y el diff indicado al inicio. El bucle de la prueba API comprueba el prerrequisito, la respuesta incorrecta y su feedback, el escudo consumido, la reanudación del mismo DTO, los aciertos y el premio confirmado para cada fila. «Premio observado» recoge la igualdad comprobada por la aserción, en orden XP/gemas. La estabilidad del primer premio al repetir un nivel se prueba por separado. La ejecución de esta matriz en Dev queda pendiente para todas las filas.

| Módulo | Nivel | Prerrequisito | XP/gemas esperados | Premio observado | Recarga y estado local |
| --- | --- | --- | --- | --- | --- |
| Contacto seguro | `desconocidos` | Inicial | 50/20 | 50/20 | DTO conservado (PASS) |
| Contacto seguro | `regalos` | `desconocidos` | 75/35 | 75/35 | DTO conservado (PASS) |
| Contacto seguro | `chats-seguros` | `regalos` | 50/20 | 50/20 | DTO conservado (PASS) |
| Contacto seguro | `solicitudes-amistad` | `chats-seguros` | 50/20 | 50/20 | DTO conservado (PASS) |
| Contacto seguro | `pedir-ayuda` | `solicitudes-amistad` | 50/20 | 50/20 | DTO conservado (PASS) |
| Contraseñas | `contrasenas` | `pedir-ayuda` | 100/45 | 100/45 | DTO conservado (PASS) |
| Contraseñas | `contrasenas-fuertes` | `contrasenas` | 50/20 | 50/20 | DTO conservado (PASS) |
| Contraseñas | `contrasenas-unicas` | `contrasenas-fuertes` | 50/20 | 50/20 | DTO conservado (PASS) |
| Contraseñas | `verificacion-dos-pasos` | `contrasenas-unicas` | 50/20 | 50/20 | DTO conservado (PASS) |
| Contraseñas | `proteccion-credenciales` | `verificacion-dos-pasos` | 50/20 | 50/20 | DTO conservado (PASS) |
| Privacidad | `datos-personales` | `proteccion-credenciales` | 50/20 | 50/20 | DTO conservado (PASS) |
| Privacidad | `ubicacion-privada` | `datos-personales` | 50/20 | 50/20 | DTO conservado (PASS) |
| Privacidad | `fotos-seguras` | `ubicacion-privada` | 50/20 | 50/20 | DTO conservado (PASS) |
| Privacidad | `permisos-aplicaciones` | `fotos-seguras` | 50/20 | 50/20 | DTO conservado (PASS) |
| Privacidad | `huella-digital` | `permisos-aplicaciones` | 50/20 | 50/20 | DTO conservado (PASS) |
| Phishing | `mensajes-sospechosos` | `huella-digital` | 50/20 | 50/20 | DTO conservado (PASS) |
| Phishing | `enlaces-falsos` | `mensajes-sospechosos` | 50/20 | 50/20 | DTO conservado (PASS) |
| Phishing | `sitios-falsos` | `enlaces-falsos` | 50/20 | 50/20 | DTO conservado (PASS) |
| Phishing | `suplantacion-identidad` | `sitios-falsos` | 50/20 | 50/20 | DTO conservado (PASS) |
| Phishing | `detectar-reportar-phishing` | `suplantacion-identidad` | 50/20 | 50/20 | DTO conservado (PASS) |
