# CIB-23 — Plan de pruebas de integración y seguridad

## Criterios originales de Linear

Criterios facilitados por la responsable de CIB-23. El objetivo es probar localmente y de forma automatizada el recorrido integrado del Guardián, familia, perfiles y acceso infantil antes de la aceptación en Dev.

1. Recorrido con datos persistentes ficticios y contrato acordado en CIB-28.
2. Casos negativos para sesión ausente, credenciales incorrectas, perfiles ajenos, datos inválidos e intentos excedidos.
3. La autorización temporal permite cambiar el PIN exclusivamente. El PIN temporal anterior deja de autenticar tras el cambio.
4. PIN y hash ausentes de respuestas no autorizadas, URLs, logs y artefactos. El Guardián no puede consultar el PIN definitivo.
5. Pruebas y controles automáticos aprobados, con evidencias y límites documentados.
6. Las cuatro integrantes aportan pruebas de su funcionalidad y cada una revisa al menos un caso de otra compañera.

Dependencias: CIB-19 a CIB-22, contrato CIB-28 y base de CI de CIB-29. El despliegue completo en Dev, DAST (CIB-24) y la recuperación del PIN definitivo quedan fuera. La personalización infantil es una extensión de CIB-40, cuyo [PR #26](https://github.com/ChicasArqui/ciberheroes/pull/26) sigue abierto y sin integrar.

## Matriz de trazabilidad

| ID | Funcionalidad | Prueba y archivo | Resultado esperado | Estado | Evidencia |
| --- | --- | --- | --- | --- | --- |
| TC-01 | Registro válido | Registro y persistencia en [integración de autenticación][auth-mongo] | 201, Guardián y familia persistidos, cookie y respuesta sin hash | Cubierto | HTTP y MongoDB temporal |
| TC-02 | Correo duplicado | Registro duplicado y concurrente en [integración de autenticación][auth-mongo] | 409, sin duplicar Guardián ni familia | Cubierto | HTTP, conteos e índices únicos en MongoDB |
| TC-03 | Inicio de sesión válido | Inicio de sesión tras cerrar la sesión en [integración de autenticación][auth-mongo] | 200 y acceso a la familia con la sesión creada | Cubierto | Cookie real de Supertest y almacén MongoDB |
| TC-04 | Contraseña incorrecta | Credenciales incorrectas en [integración de autenticación][auth-mongo] y [pruebas de login][login] | 401 y sin acceso a rutas protegidas | Cubierto | Aserciones sobre respuesta y sesión |
| TC-05 | Ruta protegida sin sesión | GET de familia sin cookie en [integración de autenticación][auth-mongo] | 401 con error público | Cubierto | Cliente HTTP sin sesión |
| TC-06 | Consultar información de otra familia | Dos Guardianes y parámetros ajenos en [integración de autenticación][auth-mongo] | Cada cuenta ve su propia familia. Los perfiles ajenos quedan fuera de acceso | Cubierto | Familias y listado verificados en las suites MongoDB del Guardián y de [autenticación infantil][child-mongo] |
| TC-07 | Modificar perfil ajeno | Edición y baja entre familias en [autenticación infantil][child-mongo] | 404 y perfil de la otra familia intacto | Cubierto | Pruebas HTTP con dos Guardianes y MongoDB temporal |
| TC-08 | Cierre de sesión y reutilización de cookie | Reutilización de la cookie tras logout en otra instancia Express en [integración de autenticación][auth-mongo] | 401 con la cookie anterior. La sesión de otra familia sigue vigente | Cubierto | HTTP, dos aplicaciones y conexiones independientes al mismo almacén MongoDB |
| TC-09 | Entradas inválidas | [Validación][validation], [registro][register], [login][login], [errores del parser][errors] y [pruebas HTTP raíz][root-test] | 400 con error público y sin datos sensibles ni detalles del parser | Cubierto en el alcance inicial | Se verificaron entradas inválidas, JSON malformado y Origin. La validación de personalización por HTTP con MongoDB queda en CIB-40. |
| TC-10 | Límite de intentos | [Integración de autenticación][auth-mongo], [rate limiting][rate] y [autenticación infantil][child-mongo] | 429 al agotar la cuota. El límite sobrevive a otra instancia y expira | Cubierto | Guardián, selección familiar y PIN. Prueba histórica por IP y expiración en Render, registrada más abajo. |
| TC-11 | Fallo de MongoDB durante una operación | Rechazo de escritura en [integración de autenticación][auth-mongo] y [desconexión controlada][disconnect] | 500 genérico, sin detalles internos ni documentos parciales | Cubierto | Desconexión durante la transacción, reconexión y verificación de documentos en el candidato. |
| TC-12 | Persistencia tras recargar | [Integración de autenticación][auth-mongo] y [pruebas React][frontend] | Recuperación de sesión y familia persistidas | Cubierto | Recuperación HTTP con MongoDB real y pruebas React. La recarga manual completa en Dev es histórica. |
| PIN-01 | PIN temporal válido | Sesión limitada en [autenticación infantil][child-mongo] | Autoriza el cambio obligatorio | Cubierto | POST /api/child/login y prueba de ruta protegida |
| PIN-02 | PIN incorrecto | Credenciales erróneas en [servicio infantil][child-service] | Rechazo sin autorización | Cubierto | Servicio y ruta protegida con MongoDB temporal |
| PIN-03 | Operaciones con cambio de PIN pendiente | [Integración HTTP con MongoDB][child-mongo] y [aprendizaje][learning] | Solo el cambio de PIN está autorizado como operación funcional | Cubierto | Selección y alias devuelven 403 sin modificar la sesión. Login y verificación devuelven 401. Aprendizaje devuelve 403. Consulta y logout técnico documentados aparte. |
| PIN-04 | PIN nuevo inválido | Validación en [servicio infantil][child-service] | Rechazo sin cambiar el PIN | Cubierto | Prueba de formato y confirmación de PIN |
| PIN-05 | PIN nuevo igual al temporal | Rechazo en [servicio infantil][child-service] | El PIN vigente y el estado restringido se conservan | Cubierto | Caso de coincidencia con el PIN temporal |
| PIN-06 | Cambio válido del PIN | Cambio y regeneración en [autenticación infantil][child-mongo] | Hash nuevo, sesión nueva y acceso protegido | Cubierto | POST /api/child/change-pin con MongoDB temporal |
| PIN-07 | Reutilizar PIN temporal tras cambiarlo | Flujo completo en [autenticación infantil][child-mongo] | Rechazo del PIN anterior y aceptación del definitivo | Cubierto | Aserciones HTTP después del cambio |
| PIN-08 | Privacidad al listar perfiles | DTO público en [gestión de perfiles][profiles] y familias separadas en [autenticación infantil][child-mongo] | Solo perfiles de la familia y sin PIN ni hash | Cubierto | Proyección de campos públicos y aislamiento |

## Resultados del candidato local

Validación local con base `origin/main` en `f5addcd1cac227c719aebe2feeff883c096de7f9` (CIB-34, PR #27) y merge `6f34f4f828eb31526ae3aded9f928c50954a79f7`, más las regresiones registradas en este candidato. El merge conservó las pruebas de CIB-23 y se completó sin conflictos. GitHub Actions ejecuta la validación del SHA publicado en el PR #9.

| Comprobación | Resultado |
| --- | --- |
| Instalación desde los tres lockfiles | npm ci aprobado con Node.js 24.22.3 |
| Jest con MongoDB 7.0.48 en replica set temporal | 40 suites, 435 aprobadas, 0 fallidas, 0 omitidas |
| Vitest | 4 suites, 78 aprobadas, 0 fallidas, 0 omitidas |
| Total | 513 aprobadas, 0 fallidas, 0 omitidas |
| ESLint, build React y git diff --check | Aprobados |

| Métrica global de Jest | Resultado | Umbral |
| --- | ---: | ---: |
| Sentencias | 94,29 % | 85 % |
| Ramas | 86,19 % | 85 % |
| Funciones | 98,59 % | 85 % |
| Líneas | 94,96 % | 85 % |

Vitest aprobó las regresiones de CIB-22 para reintentos de logout y recuperación ante errores de red simulados. TC-09 y PIN-03 quedan cubiertos en el alcance de CIB-23. La validación de entradas, persistencia, permisos y bloqueo para la personalización queda en CIB-40.

La auditoría del candidato encontró 0 vulnerabilidades de producción en los tres lockfiles. La auditoría completa encontró 18 moderadas en la raíz y 0 en backend y frontend. Los hallazgos de raíz corresponden al árbol de desarrollo de Jest, incluidos glob y minimatch. La mitigación documentada es mantener el control de auditoría de producción y tratar la actualización compatible del árbol de Jest por separado. Los 18 hallazgos siguen abiertos y la auditoría completa de raíz sale con código 1. No se identificó un umbral de auditoría de desarrollo en los criterios del plan inicial.

Validaciones HTTP adicionales del PR: 404 web sin trazas en [pruebas de salud][health], 404 JSON con solo el mensaje público y 400 con el código vigente `INVALID_INPUT` en [pruebas raíz][root-test].

Para reproducir con las dependencias declaradas y Node.js 24:

```bash
npm ci
npm ci --prefix backend
npm ci --prefix frontend
npm test --prefix frontend
npm run lint
npm run lint --prefix frontend
npm run build --prefix frontend
npm run mongo:up
npm run test:mongo
npm run mongo:down
git diff --check
```

La suite MongoDB usa la base exclusiva de pruebas `ciberheroes_ci` en loopback, un conjunto de réplicas temporal y un secreto de sesión efímero. La suite verifica el host y el nombre de la base antes de limpiar. El fallo controlado utiliza un validador en esa base y lo retira en `finally`.

## Recorrido manual en Chrome para el PR #9

Ejecución del 2 de diciembre de 2026 sobre el SHA `0bd0deb0bfcb81c05cac48780cf617218a83013d`, en `http://127.0.0.1:3001` con Express, React y MongoDB temporal. Resultados reportados por la persona que ejecutó el recorrido. Las diez capturas ya están incorporadas al árbol de trabajo del repositorio CIB-23 en `docs/evidencias-cib-23/` y se enlazan desde este plan.

| Paso | Solicitud | Resultado observado | Evidencia y alcance de la captura |
| --- | --- | --- | --- |
| Estado del entorno | GET /health | 200, SHA esperado y MongoDB conectado | [CIB23-00-health.png](evidencias-cib-23/CIB23-00-health.png) muestra el cuerpo con el SHA completo y database: connected. El código 200 fue reportado. |
| Registro del Guardián (TC-01) | POST /api/auth/register | 201 | [CIB23-01-registro-guardian.png](evidencias-cib-23/CIB23-01-registro-guardian.png) muestra 201 Created en Network. |
| Cierre de sesión del Guardián | POST /api/auth/logout | 200 | [CIB23-02-login.png](evidencias-cib-23/CIB23-02-login.png) muestra 200 OK para logout. |
| Inicio de sesión del Guardián (TC-03) | POST /api/auth/login | 200 | [CIB23-02-login.png](evidencias-cib-23/CIB23-02-login.png) lista la solicitud login, pero el detalle seleccionado es logout. El código de login fue reportado y no tiene captura directa en el conjunto. |
| Creación del perfil | POST /api/guardian/profiles | 201 | [CIB23-03-perfil.png](evidencias-cib-23/CIB23-03-perfil.png) muestra 201 Created y la confirmación de la interfaz. |
| Selección familiar | POST /api/child/family/lookup | 200 | [CIB23-04-familia-perfil.png](evidencias-cib-23/CIB23-04-familia-perfil.png) muestra 200 OK y la selección de perfil. |
| Verificación del PIN temporal (PIN-01) | POST /api/child/pin/verify | 200 | [CIB23-05-pin-obligatorio.png](evidencias-cib-23/CIB23-05-pin-obligatorio.png) muestra 200 OK y el formulario de cambio obligatorio. |
| Lecciones antes del cambio (PIN-03) | GET /api/lecciones | 403 | [CIB23-06-bloqueo-pin.png](evidencias-cib-23/CIB23-06-bloqueo-pin.png) muestra 403 en la consola de Chrome. |
| Cambio de PIN (PIN-06) | POST /api/child/pin/change | 200 | [CIB23-07-confirmacion.png](evidencias-cib-23/CIB23-07-confirmacion.png) muestra 200 OK para el cambio. |
| Lecciones después del cambio (PIN-03, PIN-06) | GET /api/lecciones | 200 | [CIB23-08-acceso-aventuras.png](evidencias-cib-23/CIB23-08-acceso-aventuras.png) muestra 200 OK y las aventuras en pantalla. |
| Rechazo del PIN temporal anterior (PIN-07) | POST /api/child/pin/verify | 401 | [CIB23-09-pin-temporal-rechazado.png](evidencias-cib-23/CIB23-09-pin-temporal-rechazado.png) muestra 401 y el mensaje de PIN incorrecto con el valor enmascarado. El uso del PIN anterior fue reportado por quien ejecutó la prueba. |

Este recorrido acredita los pasos de la tabla para el SHA indicado. La prueba automatizada del mismo SHA se registra por separado en [GitHub Actions](https://github.com/ChicasArqui/ciberheroes/actions/runs/46935209467). La ejecución manual no incluyó una nueva medición de cuotas por IP en Render, ni una recarga completa de sesión. Esas evidencias se conservan como históricas abajo.

## Evidencia manual anterior

- TC-10 en Render (Dev), 2 de diciembre de 2026. Bloqueo, independencia entre dos IP públicas y expiración. El detalle se conserva abajo.
- TC-12 en Dev. Recarga con la misma familia y perfil infantil y HTTP 200 en family y profiles.
- PIN-03 en Dev. HTTP 403 PIN_CHANGE_REQUIRED antes del cambio de PIN y HTTP 200 después en aprendizaje.

El SHA desplegado no consta para esas ejecuciones manuales. El recorrido local del SHA final se registra en la sección anterior y tiene el alcance allí descrito. Las pruebas temporales con mocks de CIB-40 sí identifican sus commits abajo.

[child-mongo]: ../backend/tests/child-auth.integration.test.js
[child-service]: ../backend/tests/child-auth.service.test.js
[profiles]: ../backend/tests/child-profile-service.test.js
[auth-mongo]: ../backend/tests/auth-persistence.integration.test.js
[login]: ../backend/tests/auth-login.test.js
[register]: ../backend/tests/auth-register.test.js
[validation]: ../backend/tests/auth-validation.test.js
[errors]: ../backend/tests/request-errors.test.js
[rate]: ../backend/tests/auth-rate-limit.test.js
[health]: ../backend/tests/health.test.js
[root-test]: ../tests/test_app.js
[frontend]: ../frontend/src/pages/guardian-session.test.jsx
[pr24]: https://github.com/ChicasArqui/ciberheroes/pull/24

[disconnect]: ../backend/tests/auth-disconnection.integration.test.js
[learning]: ../backend/tests/learning.test.js

## Resultados de CI - commit 2923439

- 39 suites aprobadas de 39.
- 421 pruebas aprobadas de 421.
- Cobertura de sentencias: 95.65%.
- Cobertura de ramas: 87%.
- Cobertura de funciones: 98.95%.
- Cobertura de líneas: 96.26%.
- Prueba de desconexión de MongoDB: PASS.
- Todos los umbrales globales de cobertura superan el 85%.


## Validacion manual de TC-10 en Render

Fecha: 2 de diciembre de 2026.

Endpoint: POST /api/child/family/select

Se utilizaron dos conexiones con IP publicas diferentes:
Red A (Wi-Fi) y Red B (datos moviles).

| Comprobacion | Resultado observado | Estado |
| --- | --- | --- |
| IP publicas diferentes | Confirmado | PASS |
| Red B: solicitud inicial | HTTP 404 FAMILY_NOT_FOUND | PASS |
| Red A: intentos 1 al 12 | HTTP 404 FAMILY_NOT_FOUND | PASS |
| Red A: intento 13 | HTTP 429 TOO_MANY_REQUESTS | PASS |
| Cabecera Retry-After | 900 segundos | PASS |
| Persistencia del bloqueo en Red A | HTTP 429, Retry-After 847 | PASS |
| Red B durante el bloqueo de A | HTTP 404 FAMILY_NOT_FOUND | PASS |
| Regreso a Red A | HTTP 429, Retry-After 723 | PASS |
| Expiracion del bloqueo | HTTP 404 FAMILY_NOT_FOUND despues de esperar 730 segundos | PASS |

La prueba confirma la independencia del limite de intentos
entre las dos IP publicas utilizadas.

## Validacion adicional de TC-09 y PIN-03 con CIB-40

Se utilizo un worktree temporal con los commits 2923439
(CIB-23) y 8a840a9 (CIB-40).

Suites ejecutadas:

- child-auth.routes.test.js
- child-profile-service.test.js
- child-profile-model.test.js

Resultados:

- Suites aprobadas: 3 de 3.
- Pruebas aprobadas: 60 de 60.
- Pruebas fallidas: 0.
- Tiempo de ejecucion: 5.838 segundos.

Se verificaron siete casos de entradas invalidas en el
servicio de personalizacion y el bloqueo de la edicion
del perfil cuando el cambio de PIN sigue pendiente.

Limitaciones:

- Las pruebas de rutas y servicio utilizan mocks.
- CIB-40 todavia no esta integrado en main.
- No se verifico la persistencia real de la personalizacion.
- Se encontraron dos conflictos de frontend. Se conservaron
  temporalmente las versiones de CIB-23 para probar el backend.
- La integracion temporal fue cancelada con git merge --abort.
- No se incorporaron cambios de CIB-40 al PR de CIB-23.

## Hallazgos adicionales de seguridad

Durante npm audit en el entorno temporal se detecto:

- Dependencia: cross-spawn.
- Versiones afectadas: 7.0.0 a 7.0.6.
- Severidad reportada: critica.
- Riesgo: inyeccion de comandos en Windows.
- Advisory: GHSA-ghv9-86vm-4v8m.
- Estado: corregido en backend, frontend y raiz mediante actualizacion de cross-spawn a 7.1.2.

Tambien se detectaron advertencias de compatibilidad por
utilizar Node.js 20 localmente, mientras CI utiliza Node.js 24.

En el worktree temporal no se modificaron las dependencias. Posteriormente se aplico npm audit fix sin --force en la rama CIB-23 y se verificaron los lockfiles.


## Resultados históricos de regresión local y dependencias

Fecha: 2 de diciembre de 2026.

### Auditoria de dependencias

| Entorno | Produccion | Auditoria completa |
| --- | --- | --- |
| Backend | 0 vulnerabilidades | 0 vulnerabilidades |
| Frontend | 0 vulnerabilidades | 0 vulnerabilidades |
| Raiz | 0 vulnerabilidades | 18 moderadas |

Se corrigio GHSA-ghv9-86vm-4v8m mediante la actualizacion
de cross-spawn de 7.0.6 a 7.1.2 en los tres entornos.

No se utilizo npm audit fix --force.
Se conservaron los archivos package.json y las propiedades
de compatibilidad Linux del lockfile de la raiz.

Riesgos residuales:

- glob: GHSA-3g3m-2fjr-6pw4 y GHSA-qxr8-q827-836c.
- minimatch: GHSA-g3hv-75wg-m249 y GHSA-c859-jr93-m5j4.
- npm audit reporta 18 vulnerabilidades moderadas asociadas
  a dependencias de desarrollo de Jest en la raiz.
- La correccion automatica propuesta implica un cambio
  de version de Jest que requiere validacion adicional.
- Se propone evaluar su resolucion en CIB-42.
- Esta decision requiere aprobacion del equipo.
- Los hallazgos moderados no se consideran resueltos.

### Regresion local

| Validacion | Resultado |
| --- | --- |
| Jest | 392 pruebas aprobadas |
| Suites Jest | 36 aprobadas |
| Pruebas omitidas | 29 |
| Vitest | 44 pruebas aprobadas |
| Suites Vitest | 3 aprobadas |
| Total de pruebas aprobadas | 436 |
| Pruebas fallidas | 0 |
| Build de React | PASS |
| ESLint raiz | PASS |
| ESLint frontend | PASS |
| git diff --check | PASS |

| Cobertura | Resultado | Minimo |
| --- | --- | --- |
| Sentencias | 94.39% | 85% |
| Ramas | 86.11% | 85% |
| Funciones | 98.42% | 85% |
| Lineas | 95.01% | 85% |

Las pruebas locales se ejecutaron con Node.js 20.20.0.
La validacion definitiva requiere CI con Node.js 24
y las suites de integracion con MongoDB.

Las pruebas omitidas no se contabilizan como aprobadas.

## Revision de privacidad del PIN

Archivos revisados:

- frontend/src/pages/GuardianSpacePage.jsx
- frontend/src/pages/ChildAccessPage.jsx
- frontend/src/services/api.js
- backend/src/modules/profiles/child-profile.service.js

Resultados:

- Generacion del PIN temporal mediante crypto.getRandomValues
  y muestreo sin sesgo.
- PIN temporal de exactamente seis digitos.
- Confirmacion del PIN en creacion, renovacion y cambio.
- PIN y codigo familiar enviados mediante body JSON.
- Campos infantiles enmascarados mediante password,
  con controles de visibilidad para el PIN nuevo.
- Sin referencias a localStorage, sessionStorage ni console
  en los tres archivos frontend revisados.
- Los formularios del Guardian se desmontan al cancelar
  o completar correctamente la operacion.
- El PIN definitivo no se devuelve al Guardian.
- Se sustituyo el registro de errores internos del servicio
  de perfiles por el codigo PROFILE_RATE_LIMIT_REFUND_FAILED.
- Se verifico mediante prueba automatizada que el log no
  contiene los marcadores ficticios de PIN ni hash.

Regresion especifica:

- child-profile-service.test.js
- learning.test.js
- child-auth.middleware.test.js
- 64 pruebas aprobadas en 3 suites.

Limitaciones:

- La copia voluntaria del PIN temporal al portapapeles
  puede conservar informacion fuera de la aplicacion.
- Los gestores de contrasenas del navegador pueden conservar
  credenciales segun su configuracion.
- El desmontaje de componentes no garantiza borrado seguro
  de memoria.
- La ausencia de secretos en todos los artefactos de CI
  requiere comprobacion en la ejecucion definitiva.

## Contraste con CIB-28

La referencia disponible es el contraste previo del plan con la descripción de Linear de CIB-28 y el documento `contrato_api (2).docx`. La versión firmada o ratificación posterior del contrato no se encuentra adjunta a esta revisión.

| Operación | Referencia disponible | Implementación integrada con CIB-34 |
| --- | --- | --- |
| Registro, login y logout del Guardián | POST /api/auth/register, /login y /logout | Las tres rutas se conservan. |
| Familia y perfiles | GET /api/guardian/family y /profiles, POST /api/guardian/profiles | Se conservan. El alta y la renovación requieren confirmar el PIN temporal. |
| Selección, verificación y cambio de PIN | /api/child/family/lookup, /pin/verify y /pin/change | CIB-34 incorpora las tres rutas; /family/select, /login y /change-pin siguen disponibles como alias. |
| Autorización temporal | Linear menciona changeToken. El documento Word contempla una sesión restringida. | Cookie de sesión restringida y regeneración al completar el cambio. Las respuestas de verificación y cambio incluyen status y profile. |
| Errores | El borrador describe code y message. | El campo error contiene el código público. Algunos casos incluyen status HTTP, retryAfter, resetSelection o message. |
| Cuotas | El borrador no fija de forma definitiva los límites infantiles. | CIB-34 aplica cuotas a la búsqueda, la verificación y el cambio de PIN. |
| Edición del perfil propio | Referencia posterior a /api/child/me/profile. | Extensión CIB-40, fuera de CIB-23. |

El equipo debe ratificar qué variante de autorización, formato de errores, códigos y metadatos, cuotas y mecanismos técnicos forman parte del contrato acordado. La entrega del PIN temporal observada en la implementación ocurre en el formulario del Guardián: se genera o ingresa localmente y se copia voluntariamente. El servidor recibe el PIN y su confirmación por JSON y devuelve un DTO público. Queda ratificar el mecanismo de entrega si la referencia final prescribe otro.

## Autorización infantil

| Operación | Comportamiento esperado durante el cambio obligatorio |
| --- | --- |
| POST /api/child/family/lookup y /family/select | 403 INVALID_SESSION_STATE sin perfiles ni cookie nueva. El estado de sesión persistido no se reemplaza ni se elimina. |
| POST /api/child/pin/verify y /login | 401. La sesión infantil autenticada no es una sesión de selección familiar. |
| GET /api/lecciones, GET /api/lecciones/:id y POST /api/lecciones/:id/responder | 403 PIN_CHANGE_REQUIRED. |
| POST /api/child/pin/change y /change-pin | Permitidos. El cambio regenera la sesión. El PIN anterior falla y el nuevo permite acceder a aprendizaje. |
| GET /api/child/session | Operación técnica de restauración. Solo devuelve el DTO público y mustChangePin, con Cache-Control: no-store. |
| POST /api/auth/logout con X-Logout-Scope: child y POST /api/child/logout | Operaciones técnicas para abandonar el flujo y revocar la sesión. El alcance técnico no habilita acceso funcional. |

La [corrección de CIB-34](https://github.com/ChicasArqui/ciberheroes/pull/27) protege ambas rutas de selección antes del controlador. La regresión HTTP con MongoDB de CIB-23 verifica los rechazos, la identidad y el estado persistido de la sesión, y la consulta posterior. El cierre de sesión técnico se verifica aparte.

## Cumplimiento por criterio

| Criterio | Estado | Evidencia o trabajo pendiente |
| --- | --- | --- |
| Recorrido persistente y contrato CIB-28 | Recorrido cubierto. Ratificación pendiente para las diferencias documentadas. | MongoDB temporal con perfiles y sesiones ficticias. Las rutas infantiles de la referencia ya existen en CIB-34. |
| Casos negativos | Cubierto | TC-04 a TC-07, TC-09, TC-10 y PIN-02. |
| Autorización temporal y rechazo del PIN anterior | Cubierto | Rechazos HTTP de ambas selecciones, ambos accesos por PIN y las tres operaciones de aprendizaje con MongoDB real. La sesión restringida persiste intacta. Se verifica cambio, rechazo del PIN anterior, acceso con el nuevo y cierre técnico. |
| Privacidad del PIN y hash | Cubierto en la aplicación y las pruebas locales. Evidencia de CI según disponibilidad. | DTO públicos y respuesta de error de JSON malformado sin valores de PIN ni hash, y listado del Guardián sin PIN definitivo. Vitest verifica rutas sin parámetros y payloads JSON. La prueba de saneamiento del log de devolución de cuota usa marcadores ficticios. Revisar los logs y artefactos que publique GitHub Actions para el SHA final. |
| Pruebas y controles automáticos | Validado localmente | 435 Jest, 78 Vitest, cuatro métricas superiores a 85 %, ESLint, build, auditoría y git diff --check. El workflow incorpora los controles y añade verificación Docker. El workflow actual solo publica resultados en los logs. |
| Aportes y revisión cruzada | Evidencia disponible para las cuatro integrantes | Tabla y referencias abajo. Pendientes las aprobaciones del candidato final. |

CI histórica de `ebeb01f`: [PR](https://github.com/ChicasArqui/ciberheroes/actions/runs/46836161290) y [push](https://github.com/ChicasArqui/ciberheroes/actions/runs/46836156559). Esas ejecuciones registraron cero artefactos. Los 18 hallazgos de desarrollo descritos arriba permanecen abiertos.

## Aportes y revisión cruzada

| Integrante | Funcionalidad | Pruebas aportadas y evidencia | Caso de otra integrante que revisó | Evidencia pendiente |
| --- | --- | --- | --- | --- |
| hexdii | CIB-19, registro y sesión del Guardián | Registro, duplicados y concurrencia en auth-register.test.js, auth-persistence.integration.test.js y guardian-session.test.jsx. [PR #14](https://github.com/ChicasArqui/ciberheroes/pull/14) | Revisó con edith-hu la regeneración de sesión al cambiar PIN y el caso de rechazo del identificador anterior. [Comentario PR #24](https://github.com/ChicasArqui/ciberheroes/pull/24#issuecomment-7269585008) | Revisión del candidato final. |
| edith-hu | CIB-20, perfiles infantiles y autenticación infantil integrada | Aislamiento familiar, PIN vencido y revocación en child-auth.integration.test.js y child-profile-service.test.js. [PR #24](https://github.com/ChicasArqui/ciberheroes/pull/24) | Revisó en CIB-22 de StephLyy los casos de sesión restaurada, confirmación y recuperación de errores de lecciones. [Comentario PR #28](https://github.com/ChicasArqui/ciberheroes/pull/28#issuecomment-7329404953) | Revisión del candidato final. |
| PengwinKingdom | CIB-21, selección familiar. CIB-23, integración y seguridad | Selección familiar en ChildAccessPage.test.jsx y recuperación de sesión y desconexión de MongoDB en las suites de integración. [PR #17](https://github.com/ChicasArqui/ciberheroes/pull/17), [PR #9](https://github.com/ChicasArqui/ciberheroes/pull/9) | Revisó en CIB-22 los dos casos de reintento de logout después de un 403. [Comentario PR #28](https://github.com/ChicasArqui/ciberheroes/pull/28#issuecomment-7343429847) | Revisión del candidato final. |
| StephLyy | CIB-22, confirmación de acceso y cambio de PIN. CIB-29, base de CI | Restauración, reintentos de red y logout en ChildAccessPage.test.jsx. [PR #28](https://github.com/ChicasArqui/ciberheroes/pull/28), [PR #15](https://github.com/ChicasArqui/ciberheroes/pull/15) | Revisó con PengwinKingdom la prueba de recuperación de sesión y pidió verificarla con instancias independientes. [Comentario PR #9](https://github.com/ChicasArqui/ciberheroes/pull/9#issuecomment-7322816633) | Revisión del candidato final. |

Los comentarios identifican casos concretos de revisión cruzada. En el PR #9 siguen solicitadas las revisiones formales de hexdii y StephLyy.
