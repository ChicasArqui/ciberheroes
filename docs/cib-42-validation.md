# CIB-42 · Matriz de cumplimiento y validación

Alcance según los criterios de Linear transcritos por la responsable de la tarea.
El candidato de código validado en navegador es
`112e1dc486d51a2eafe05349cbc2831a7e1c950c`. El commit posterior de
documentación publica las capturas y la matriz. Las capturas permanecen
asociadas al SHA de código que muestra `/health`.
El push #392 analizó ese SHA y el PR #393 analizó el merge de comprobación
`cba7564f1c94223bb1755eb9e759eeb9c5c24b20`. Aprobaron los jobs aplicables.
Despliegue y verificación de Dev y despliegue de producción quedaron omitidos.
[Push][push] · [Pull request][pr]

## Candidato local integrado · 2 de diciembre de 2026

El candidato integra `origin/main` en `f5addcd1cac227c719aebe2feeff883c096de7f9`.
La tabla siguiente recoge la ejecución local previa al push.

| Validación local | Resultado |
| --- | --- |
| Instalación reproducible | `npm ci` en raíz, backend y frontend con Node 24.22.3. Los tres lockfiles resuelven `cross-spawn` a 7.1.2. El backend conserva `express-rate-limit` 8.7.5. |
| Jest con MongoDB 7.0.48 en replica set temporal | 554 pruebas aprobadas en 47 suites. Cobertura global de 94,55 % en sentencias, 86,37 % en ramas, 97,78 % en funciones y 95,20 % en líneas. |
| Vitest, ESLint y build React | 77 pruebas aprobadas en 3 suites. ESLint de raíz y frontend y build de React aprobados. |
| CodeQL local | CodeQL 2.27.6 ejecutó la suite predeterminada de JavaScript/TypeScript sobre el código integrado, incluidas las rutas canónicas. El SARIF sanitizado registró 0 hallazgos. |
| Cuotas, sesiones y permisos | Las pruebas alternan las rutas equivalentes de búsqueda y PIN, comprueban las cuotas por IP y perfil y el rechazo seguro ante fallo del almacén. También cubren sesiones restringidas y plenas, revocación, aislamiento entre familias y privacidad del PIN. |
| Workflows y manifiesto | `actionlint` aprobó. Jest verificó el contrato del manifiesto y el bloqueo independiente de hallazgos High, Critical y desconocidos aunque el resumen indique que no hay bloqueo. |
| Auditorías npm | Producción con 0 hallazgos en los tres proyectos. Auditoría completa con 18 moderados en raíz y 0 en backend y frontend. Sin High ni Critical. |
| Smoke autenticado local | Aprobado en Express y MongoDB temporal, con fixture ficticio. Verificó salud, cookie segura, consulta autenticada de familia y rechazo de la cookie tras cerrar sesión. |
| Integridad del diff | `git diff --check HEAD` aprobado. |

CIB-23 sigue abierto en el [PR #9](https://github.com/ChicasArqui/ciberheroes/pull/9),
con cabeza `9f47544b195d37b7c950d97f5d25094ff39463b0`, sin fusionar al 2 de
diciembre de 2026. Cuando se incorpore a `main`, repetir las pruebas de
desconexión de MongoDB, recuperación y revocación entre instancias, alcance de
sesiones restringidas y privacidad del PIN en respuestas, logs y cliente.
Repetir también Jest, cobertura, Vitest y los checks de seguridad y evidencias
por SHA sobre el árbol combinado.

CIB-24, el DAST autenticado y las pruebas autenticadas en Dev siguen pendientes
de evidencia verificable. El smoke local y el ZAP aislado histórico tienen
alcances distintos.

## Evidencia del candidato publicado

| Criterio original | Estado | Evidencia y pendiente |
| --- | --- | --- |
| Conservar CI, npm ci, lockfiles, Node 24, Jest, Vitest, MongoDB, cobertura ≥85 %, ESLint y build React | CUMPLE | Ambas corridas usaron Node 24, `npm ci` y MongoDB temporal. Aprobaron 554 pruebas Jest, 77 Vitest, ESLint y build. Cobertura de sentencias 94,55 %, ramas 86,37 %, funciones 97,78 % y líneas 95,20 %. [Cobertura][coverage] |
| Docker, smoke y verificación de Dev | PARCIAL | Docker y smoke autenticado aprobaron en ambos eventos. Deploy Dev y verificación Dev quedaron `SKIPPED`. La verificación real de Dev requiere una ejecución autorizada. [Smoke Docker][smoke] |
| Integrar CodeQL y ZAP Baseline aislado sobre el mismo SHA | CUMPLE | SAST y ZAP aislado aprobaron en ambos SHA. CodeQL reportó 0 hallazgos. El reporte sanitizado de ZAP contiene un único aviso informativo (10109). [SAST][sast] · [DAST][dast] |
| MongoDB temporal replica set, SESSION_SECRET aleatoria y fixtures ficticios | CUMPLE | Workflows y pruebas locales usan replica set temporal y secreto efímero. El fixture autenticado crea su cuenta y familia en el Docker aislado. |
| Mantener DAST pasivo y autorizado | CUMPLE | ZAP Baseline apunta al servicio Docker efímero en una red interna. La rama llama a ZAP con scan_dev desactivado. |
| Reutilizar DAST autenticado y pruebas de permisos de CIB-24 cuando sean aplicables | NO VERIFICADO | El PR #29 solo menciona la aceptación pendiente. Falta el enlace al reporte, SHA, entorno autorizado, rutas, roles, resultado y alcance. El DAST aislado actual no es prueba de DAST autenticado. |
| Verificar cabeceras, registro, login, Turnstile, acceso infantil y recursos en navegador | PARCIAL | El recorrido principal en navegador local quedó documentado sobre el SHA publicado. Falta verificar Turnstile con configuración autorizada. |
| Adaptar smoke a rutas protegidas y ejecutar una operación autenticada aislada | CUMPLE | En CI Docker se verificaron cinco rutas protegidas y la operación autenticada con fixture, incluida la revocación después del cierre de sesión. [Smoke Docker][smoke] |
| Auditar producción y desarrollo por separado con paquete, versión, advisory, severidad, alcance, mitigación y nueva comprobación | CUMPLE | Los seis ámbitos aprobaron en ambas corridas. Producción 0 en raíz, backend y frontend. Auditoría completa 18 moderados en raíz y 0 en backend y frontend. La tabla posterior registra advisories, alcance, mitigación y nueva comprobación. [Auditoría][audit] |
| Publicar artefactos sanitizados por SHA | CUMPLE | Cada corrida publicó evidencia sanitizada de CodeQL, ZAP, dependencias, cobertura, smoke Docker y manifiesto. El manifiesto identifica el SHA y la ejecución correspondiente. [Push][push] · [Pull request][pr] |
| Conservar el contrato de manifest y findings | CUMPLE | Se conservan commitSha, runUrl, checks y name, status, reportUrl. Los hallazgos conservan check, reference, impact, decision y evidenceUrl. Los metadatos extra son opcionales. |
| No presentar checks omitidos como aprobados | CUMPLE | El manifiesto distingue SKIPPED y falla si Dev se omite cuando es obligatorio. La evidencia de smoke omitido conserva UNVERIFIED por subcheck. |
| Sin defectos bloqueantes conocidos ni vulnerabilidades altas/críticas explotables pendientes | PARCIAL | Los checks ejecutados reportaron 0 hallazgos de CodeQL, un aviso informativo de ZAP y 0 High/Critical en la auditoría. Quedan por cerrar las comprobaciones autorizadas de Turnstile y Dev y resolver la aplicabilidad de CIB-24. [Manifiesto][manifest] |
| Falsos positivos con evidencia, motivo, responsable y revisión del equipo | CUMPLE | GitHub marcó automáticamente como `fixed` las 14 alertas originales en la rama. El registro conserva las entradas históricas en `RESOLVED_TECHNICALLY` con la evidencia de ambas corridas. Un nuevo hallazgo bloqueante requiere corrección. Cualquier cambio futuro del criterio requiere evidencia y revisión independiente. [Registro](../.github/codeql/reviews.json) |
| Adjuntar corrida, SHA, reportes, cobertura y matriz | CUMPLE | Se enlazan las dos corridas, ambos SHA, los artefactos sanitizados, las cuatro métricas y esta matriz. [Push][push] · [Pull request][pr] |

## Bloqueo y excepciones futuras

El registro de las 14 alertas es histórico. Ni el sanitizador ni el manifiesto
leen el registro para permitir excepciones. Ambos bloquean hallazgos High,
Critical o de severidad desconocida, incluso si el resumen declara un reporte
sin bloqueo. Se conservan los enlaces y metadatos por SHA, corrida e intento.

Si el equipo considera una excepción futura, debe revisar de forma independiente
el hallazgo exacto y su evidencia antes de cambiar el criterio de bloqueo.
El SHA histórico `a84278e5136645e369bd15e37ae21cf16463a1b7` y las corridas
[#364](https://github.com/ChicasArqui/ciberheroes/actions/runs/46882167042) y
[#365](https://github.com/ChicasArqui/ciberheroes/actions/runs/46882178662)
acreditan la resolución técnica de las 14 alertas originales.

## Validación histórica de la simplificación local

El árbol local basado en a84278e pasó 536 pruebas Jest en 46 suites con MongoDB
replica set temporal y 44 Vitest. Se retiraron las 21 pruebas de firma, y se
conservaron las pruebas de bloqueo y del contrato de evidencia. Cobertura:
95,66 % de sentencias, 87,05 % de ramas, 98,02 % de funciones y 96,24 % de
líneas. ESLint de raíz y frontend, build React, actionlint, CodeQL 2.27.6
(0 hallazgos) y git diff --check aprobaron. La validación publicada del candidato
integrado figura en las corridas #392 y #393.

## Validación en navegador

### Evidencia local del 2 de diciembre de 2026

Origen `http://127.0.0.1:8080`, React compilado, Express en modo de desarrollo
para HTTP local y MongoDB temporal en replica set. SHA
`112e1dc486d51a2eafe05349cbc2831a7e1c950c`. Se revisaron visualmente las
17 capturas adjuntas. No muestran valores de cookies, tokens, contraseñas,
PIN ni códigos familiares. La toma alternativa de registro mostraba parte del
código familiar y quedó fuera del paquete.

| Captura | Ruta y resultado observado | Control demostrado |
| --- | --- | --- |
| [01 · Salud](evidencias-cib-42/01-health-sha.png) | `GET /health` muestra el SHA y `database: connected`. | Identidad del candidato y conexión a MongoDB. |
| [02 · Documento](evidencias-cib-42/02-documento-csp.png) | `GET /` · 200, CSP visible. | El documento de React carga con CSP. |
| [03 · Cabeceras](evidencias-cib-42/03-cabeceras-respuesta.png) | Respuesta de `/` · `text/html`, CSP, `nosniff` y `DENY`. | Tipos de contenido, política de recursos y protección de marcos. |
| [04 · Recursos](evidencias-cib-42/04-recursos-react.png) | Network muestra 200 para documento, JS, CSS, PNG, fuentes y SVG. | Los recursos visibles cargan con la política aplicada. |
| [05 · Perfiles sin sesión](evidencias-cib-42/05-perfiles-sin-sesion.png) | `GET /api/guardian/profiles` · 401 `AUTHENTICATION_REQUIRED`, `no-store`. | Autenticación obligatoria y respuesta sin caché. |
| [06 · Cabeceras de API](evidencias-cib-42/06-cabeceras-api.png) | Misma respuesta 401 · JSON, CSP, `nosniff`, `DENY` y sin `X-Powered-By` en las cabeceras mostradas. | Cabeceras de la API incluso ante rechazo. |
| [07 · Ruta inexistente](evidencias-cib-42/07-api-404.png) | `GET /api/guardian` · 404 con mensaje genérico. | Respuesta sin detalles internos. |
| [08 · Registro](evidencias-cib-42/08-registro-guardian.png) | `POST /api/auth/register` · 201, `no-store`. | Registro local del Guardián. |
| [09 · Login](evidencias-cib-42/09-login-guardian.png) | `POST /api/auth/login` · 200; espacio del Guardián visible. | Login y acceso al espacio autenticado. |
| [10 · Perfil creado](evidencias-cib-42/10-perfil-creado.png) | `POST /api/guardian/profiles` · 201; perfil con cambio de PIN pendiente. | Alta autenticada de perfil infantil. |
| [11 · Lecciones sin sesión infantil](evidencias-cib-42/11-lecciones-sin-sesion.png) | `GET /api/lecciones` · 401 `CHILD_AUTHENTICATION_REQUIRED`. | Las lecciones requieren una sesión infantil. |
| [12 · PIN obligatorio](evidencias-cib-42/12-pin-obligatorio.png) | `GET /api/lecciones` · 403 `PIN_CHANGE_REQUIRED`. | La sesión restringida mantiene bloqueadas las lecciones. |
| [13 · Cambio de PIN](evidencias-cib-42/13-cambio-pin-confirmado.png) | `POST /api/child/pin/change` · 200; acceso confirmado. | El cambio obligatorio habilita el acceso infantil pleno. |
| [14 · Aventuras](evidencias-cib-42/14-lecciones-autorizadas.png) | `GET /api/lecciones` · 200; listado en pantalla. | Acceso a la ruta protegida con sesión plena. |
| [15 · Recarga](evidencias-cib-42/15-sesion-tras-recarga.png) | `GET /api/child/session` · 200, `no-store`; aventuras visibles. | Recuperación de la sesión infantil en navegador. |
| [16 · Cierre](evidencias-cib-42/16-cierre-sesion.png) | `POST /api/auth/logout` · 200; selector de roles visible. | Cierre desde el flujo infantil. |
| [17 · Acceso tras cierre](evidencias-cib-42/17-lecciones-tras-cierre.png) | `GET /api/lecciones` · 401 `CHILD_AUTHENTICATION_REQUIRED` después del cierre. | Las lecciones vuelven a quedar protegidas. |

Las entradas `lookup` y `verify` aparecen en Network sin estado visible en las
capturas. La verificación HTTP local separada confirmó 200 para
`POST /api/child/family/lookup` y `POST /api/child/pin/verify`, 401 al consultar
perfiles del Guardián con sesión infantil y 401 al reutilizar la sesión
infantil cerrada. Esa verificación también confirmó los tipos de contenido
de JS y CSS y la ausencia de `X-Powered-By` en el documento. El smoke Docker
respalda la cookie segura en su propio entorno. Las capturas locales acreditan
el recorrido principal, incluidos sus resultados negativos; no hace falta
repetirlo para obtener una captura individual de cada petición.

### Reproducción local

Desde el worktree `ciberheroes-cib42`, abre PowerShell con Node 24 y Docker.
Usa un perfil de navegador limpio. Los comandos levantan una base local con un
nombre de proyecto dedicado. Si Docker informa que el puerto 27017 está ocupado,
detén el procedimiento y libera el puerto antes de continuar.

```powershell
if ((git rev-parse HEAD) -ne '112e1dc486d51a2eafe05349cbc2831a7e1c950c') { throw 'SHA distinto del candidato' }
if ((node --version) -notmatch '^v24\.') { throw 'Usa Node 24' }
if (Test-Path backend/.env) { throw 'Usa un worktree sin backend/.env' }
if (Get-ChildItem Env: | Where-Object { $_.Name -match '^(RENDER($|_)|TURNSTILE_|GOOGLE_|FACEBOOK_|GMAIL_)' }) { throw 'Abre PowerShell sin variables de integraciones externas' }
if (docker compose -p cib42-browser -f compose.mongo.yml ps --all -q) { throw 'El proyecto temporal ya existe' }
docker compose -p cib42-browser -f compose.mongo.yml up -d --wait --wait-timeout 120
if ($LASTEXITCODE -ne 0) { throw 'No se pudo arrancar MongoDB temporal' }
npm ci --prefix backend
if ($LASTEXITCODE -ne 0) { throw 'Falló npm ci del backend' }
npm ci --prefix frontend
if ($LASTEXITCODE -ne 0) { throw 'Falló npm ci del frontend' }
npm run build --prefix frontend
if ($LASTEXITCODE -ne 0) { throw 'Falló el build' }
$env:NODE_ENV = 'development'
$env:APP_ORIGIN = 'http://localhost:3000'
$env:PORT = '3000'
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/ciberheroes_browser_cib42?replicaSet=rs0&directConnection=true'
$env:SESSION_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
$env:RENDER_GIT_COMMIT = (git rev-parse HEAD).Trim()
npm start --prefix backend
```

Abre `http://localhost:3000`. En una segunda consola comprueba que
`(Invoke-RestMethod http://localhost:3000/health)` muestra `database: connected`
y el SHA del candidato. Tras la prueba, detén Express con Ctrl+C y elimina solo
el proyecto MongoDB de esta sesión con
`docker compose -p cib42-browser -f compose.mongo.yml down --volumes`.


1. Usa Node 24, React compilado, Express y un MongoDB replica set temporal. Genera
   SESSION_SECRET para la ejecución, configura APP_ORIGIN al origen local y deja
   correo y OAuth reales sin configurar.
2. Abre un perfil de navegador limpio. En Network verifica documento, JS, CSS e
   imágenes. Confirma los tipos MIME, CSP, X-Frame-Options, nosniff y ausencia de
   X-Powered-By. Revisa la consola por recursos legítimos bloqueados. Verifica
   también un 401 de API y un 404 sin datos internos.
3. Registra y autentica un Guardián ficticio. Abre su familia, lista o crea un
   perfil y cierra sesión. Confirma que una ruta protegida queda en 401.
4. Con datos ficticios, abre el acceso infantil, elige familia y perfil, usa el
   PIN temporal y comprueba que las lecciones siguen bloqueadas antes del cambio.
   Cambia el PIN, abre aventuras, recarga y cierra sesión. Comprueba que una cuenta
   de Guardián no hereda la sesión infantil.
5. Las pruebas locales cubren el desafío Turnstile con un verificador simulado.
   Las claves dummy de Cloudflare sirven para probar el widget, pero su respuesta
   de prueba carece de action y cdata y no acredita la validación estricta del
   repositorio. Conserva esos controles. [Claves y límites de prueba de Cloudflare](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

### Dev, solo en una ventana autorizada

Comprueba primero el SHA de /health. Usa una cuenta y un perfil ficticios
dedicados, sin credenciales ni datos de usuarios reales. Repite los pasos de
navegador con la configuración real de Dev. Para Turnstile, coordina la activación
del desafío con la responsable del entorno, completa una prueba válida y una
negativa controlada. Verifica que CSP permite cargar el widget y que el servidor
rechaza la prueba inválida. Captura SHA, fecha, origen, estados HTTP, cabeceras,
recursos y resultados. Oculta cookies, PIN, código familiar, correos y tokens.
No ejecutes ZAP sobre Dev como parte de esta verificación.

## Auditoría y nueva comprobación

La repetición con Node 24.22.3 reportó cero hallazgos de producción en raíz,
backend y frontend. La auditoría completa reportó 18 moderados en raíz y
cero en backend y frontend. Ningún informe local reportó High o Critical.
Los 18 incluyen paquetes afectados por dependencias transitivas. Los advisories
directos de la raíz y sus versiones instaladas afectadas son los siguientes.

| Paquete | Versiones afectadas instaladas | Aviso | Severidad | Alcance |
| --- | --- | --- | --- | --- |
| glob | 10.5.0 | [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | Moderada | Desarrollo, raíz |
| glob | 13.0.7 | [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) | Moderada | Desarrollo, raíz |
| minimatch | 9.0.9 y 10.2.6 | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Moderada | Desarrollo, raíz |
| minimatch | 9.0.9 y 10.2.6 | [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Moderada | Desarrollo, raíz |

El contenedor de ejecución instala solo dependencias de producción. Conservar
el aislamiento de CI. Cuando se apruebe una actualización compatible de las
herramientas de desarrollo, ejecutar npm ci y repetir los seis ámbitos. Adjuntar
versiones, avisos resueltos, resultados y SHA. El candidato añadió express-rate-limit 8.7.5 al backend. La auditoría de ambas corridas reportó cero hallazgos de producción. [Auditoría][audit]

## Publicación y revisión

El [PR #30](https://github.com/ChicasArqui/ciberheroes/pull/30) sigue en Draft.
Para solicitar revisión, publicar esta matriz y las capturas, actualizar la
descripción del PR con los enlaces y pendientes, marcarlo listo para revisión
y solicitar las dos revisiones requeridas.

Para cerrar CIB-42, completar la verificación del SHA en Dev y la prueba
válida y negativa de Turnstile en un entorno autorizado. Para CIB-24, adjuntar
el reporte de DAST autenticado y permisos si aplica al alcance, o documentar
la decisión de aplicabilidad. Obtener las dos aprobaciones y completar la
integración del PR con sus checks requeridos.

[push]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010
[pr]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004446990
[coverage]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010/artifacts/15671173327
[smoke]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010/artifacts/15671776821
[sast]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010/artifacts/15670458817
[dast]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010/artifacts/15672241003
[audit]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010/artifacts/15670978322
[manifest]: https://github.com/ChicasArqui/ciberheroes/actions/runs/47004441010/artifacts/15671856761
