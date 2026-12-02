# CIB-23 — Plan de pruebas de integración y seguridad

Verificar registro, autenticación, sesiones, aislamiento familiar, validación y persistencia del Guardián. Mantener trazabilidad del acceso infantil y del cambio de PIN hasta que el equipo integre su contrato. La matriz conserva los 20 escenarios del plan. Los criterios originales de CIB-23 y el contrato CIB-28 fueron revisados. Las diferencias respecto a la implementacion vigente quedan documentadas para ratificacion del equipo.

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
| TC-09 | Entradas inválidas | [Validación][validation], [registro][register], [login][login], [errores del parser][errors] y [pruebas HTTP raíz][root-test] | 400 con error público y sin datos sensibles ni detalles del parser | Parcialmente cubierto | Entradas, JSON malformado y Origin cubiertos. Validación adicional de personalización infantil en CIB-40: siete casos inválidos aprobados mediante mocks. Pendiente de integración y validación HTTP con persistencia real |
| TC-10 | Límite de intentos | Cuotas compartidas, expiración y desafío en [integración de autenticación][auth-mongo] y [rate limiting][rate] | 429 al agotar la cuota. El límite sobrevive a otra instancia y expira | Cubierto | Guardián, selección familiar y PIN cubiertos. En Render: 12 intentos con HTTP 404, intento 13 con HTTP 429, Retry-After de 900 segundos e independencia entre dos IP públicas. Expiración confirmada mediante HTTP 404 después del bloqueo |
| TC-11 | Fallo de MongoDB durante una operación | Rechazo de escritura en [integración de autenticación][auth-mongo] y [desconexión controlada][disconnect] | 500 genérico, sin exposición de detalles y sin documentos parciales | Cubierto | Desconexión durante la transacción, reconexión y verificación de documentos. CI exitoso en 2923439 |
| TC-12 | Persistencia tras recargar | [Integración de autenticación][auth-mongo], [pruebas React][frontend] y validación manual en Dev | Se recuperan la sesión y la familia persistidas tras recargar | Cubierto | Recarga real en Dev, misma familia y perfil infantil, respuestas HTTP 200 en family y profiles |
| PIN-01 | PIN temporal válido | Sesión limitada en [autenticación infantil][child-mongo] | Autoriza el cambio obligatorio | Cubierto | POST /api/child/login y prueba de ruta protegida |
| PIN-02 | PIN incorrecto | Credenciales erróneas en [servicio infantil][child-service] | Rechazo sin autorización | Cubierto | Servicio y ruta protegida con MongoDB temporal |
| PIN-03 | Acceso protegido antes del cambio | Lecciones protegidas en [autenticación infantil][child-mongo] | Impide aprender antes del cambio | Parcialmente cubierto | Validación manual en Dev: HTTP 403 PIN_CHANGE_REQUIRED antes del cambio de PIN y HTTP 200 después. CIB-40 añade una prueba de bloqueo de edición del perfil propio, aprobada en entorno temporal con mocks |
| PIN-04 | PIN nuevo inválido | Validación en [servicio infantil][child-service] | Rechazo sin cambiar el PIN | Cubierto | Prueba de formato y confirmación de PIN |
| PIN-05 | PIN nuevo igual al temporal | Rechazo en [servicio infantil][child-service] | El PIN vigente y el estado restringido se conservan | Cubierto | Caso de coincidencia con el PIN temporal |
| PIN-06 | Cambio válido del PIN | Cambio y regeneración en [autenticación infantil][child-mongo] | Hash nuevo, sesión nueva y acceso protegido | Cubierto | POST /api/child/change-pin con MongoDB temporal |
| PIN-07 | Reutilizar PIN temporal tras cambiarlo | Flujo completo en [autenticación infantil][child-mongo] | Rechazo del PIN anterior y aceptación del definitivo | Cubierto | Aserciones HTTP después del cambio |
| PIN-08 | Privacidad al listar perfiles | DTO público en [gestión de perfiles][profiles] y familias separadas en [autenticación infantil][child-mongo] | Solo perfiles de la familia y sin PIN ni hash | Cubierto | Proyección de campos públicos y aislamiento |

## Ejecución y alcance de la evidencia

Esta preparación incorpora main en da3b320 (#17, #20, #24 y #25). La matriz conserva 18 escenarios cubiertos y 2 parcialmente cubiertos. La recuperación y revocación comparten la colección de sesiones, pero se verifican con dos instancias Express y dos conexiones independientes. Las comprobaciones de cabeceras y del contrato de errores de #20 permanecen en las pruebas raíz.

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

## Dependencias y cierre

CIB-19, CIB-20, CIB-27 y CIB-32 ya aportan evidencias en main. El contrato integrado usa /api/child/family/select, /api/child/login y /api/child/change-pin. CIB-21 (#17) aporta pruebas de interfaz sobre selección de familia y perfiles, y se complementa con la recarga manual validada en Dev. El contrato de edición del perfil propio se localizó en CIB-40, commit 8a840a9, mediante GET y PATCH /api/child/me/profile. Sus pruebas fueron aprobadas en un entorno temporal, sin incorporar CIB-40 a esta rama. La independencia por IP en Render fue validada. La expiración del bloqueo fue confirmada. Los criterios originales fueron revisados. Queda ratificar las diferencias del contrato CIB-28, confirmar la integracion de CIB-22 y completar las aprobaciones del equipo. CIB-23 permanece abierto.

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


## Resultados de regresion local y dependencias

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

Fuentes: descripcion de Linear CIB-28 y documento
contrato_api (2).docx proporcionado por el equipo.

| Operacion | Contrato inicial | Implementacion |
| --- | --- | --- |
| Registro | POST /api/auth/register | Misma ruta |
| Login Guardian | POST /api/auth/login | Misma ruta |
| Logout Guardian | POST /api/auth/logout | Misma ruta |
| Familia | GET /api/guardian/family | Misma ruta |
| Perfiles | GET /api/guardian/profiles | Misma ruta |
| Crear perfil | POST /api/guardian/profiles | Incluye confirmationPin |
| Seleccion familiar | POST /api/child/family/lookup | POST /api/child/family/select |
| Verificar PIN | POST /api/child/pin/verify | POST /api/child/login |
| Cambiar PIN | POST /api/child/pin/change | POST /api/child/change-pin |
| Editar perfil propio | PATCH /api/child/me/profile | CIB-40, pendiente de integracion |

Diferencias adicionales:

- Linear propone changeToken, mientras el documento Word
  contempla una sesion limitada de cambio obligatorio.
- La implementacion utiliza una sesion infantil restringida.
- La confirmacion del PIN tambien se valida en el servidor.
- El contrato inicial propone error con code y message.
  La implementacion utiliza error como codigo de texto.
- El documento inicial no fija definitivamente el limite
  de intentos de autenticacion infantil.
- El backend configura cuotas de 5 y 30 puntos con ventanas
  y bloqueos de 15 minutos para autenticacion infantil.
- La seleccion familiar configura 12 puntos y bloqueo
  de 15 minutos, comprobado manualmente en Dev.

La coincidencia de rutas no demuestra por si sola la
conformidad completa de todos los formatos y codigos HTTP.

Se propone ratificar el contrato vigente sin modificar
las rutas existentes unilateralmente.

## Alcance de PIN-03

Operaciones de aprendizaje verificadas:

- GET /api/lecciones
- GET /api/lecciones/:id
- POST /api/lecciones/:id/responder

Las tres utilizan requireCompletedChildSetup.

Las pruebas automatizadas verifican:

- Sin sesion infantil: HTTP 401.
- Con cambio de PIN pendiente: HTTP 403 PIN_CHANGE_REQUIRED.
- Con configuracion completada: HTTP 200.

La consulta de sesion y el cierre de sesion se permiten
como operaciones de soporte del flujo restringido.
Estas excepciones requieren ratificacion del equipo.

CIB-40 aporta evidencia adicional mediante mocks,
pero no forma parte de la integracion definitiva de esta rama.

## Condiciones pendientes de cierre

- Ratificacion del contrato CIB-28 implementado.
- Confirmacion de las excepciones de sesion y logout.
- Confirmacion de la integracion de CIB-22.
- Decision del equipo sobre las vulnerabilidades moderadas.
- Validacion de TC-09 y PIN-03 en el alcance integrado.
- Revision de artefactos sin secretos ni datos sensibles.
- Nueva CI con Node.js 24 y MongoDB para el commit final.
- Evidencia de aportes de pruebas de cada integrante.
- Evidencia de revision cruzada entre integrantes.
- Aprobaciones requeridas del PR #9.

La matriz conserva 18 escenarios cubiertos y 2 parciales.
CIB-23 permanece abierto hasta completar las condiciones
de aceptacion aplicables.
