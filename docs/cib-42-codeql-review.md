# CIB-42 · Revisión de alertas CodeQL

Análisis del SHA `bab5ec9bc1c515eb618cab75c14c7ea89069b538`. La [ejecución de GitHub Actions](https://github.com/ChicasArqui/ciberheroes/actions/runs/46864200815) aprobó pruebas, MongoDB, Docker y ZAP aislado. Fallaron el evaluador de CodeQL y la consolidación. Los despliegues quedaron omitidos.

Las 14 alertas tienen severidad High en GitHub. La clasificación de esta revisión es preliminar y no cambia la severidad, el estado de las alertas ni el criterio de bloqueo.

| Alerta | Regla y ubicación | Evidencia técnica | Prueba | Clasificación y estado |
| --- | --- | --- | --- | --- |
| [#2][a2] | `js/missing-rate-limiting`, `auth.routes.js:19` | `POST /login` ejecuta `rateLimiters.login` antes del controlador. La primera cuota se aplica por IP antes de la validación o del hash. | [Cuotas de login][auth-test] | Posible falso positivo. Pendiente de revisión del equipo. |
| [#3][a3] | `js/missing-rate-limiting`, `auth.routes.js:19` | La misma ruta limita por IP e identidad, y exige Turnstile al agotar la reserva de cuenta. El mensaje de GitHub coincide con #2. El número de alerta es distinto. | [Cuenta y desafío entre instancias][mongo-test] | Posible falso positivo. Pendiente de revisión del equipo. |
| [#16][a16] | `js/missing-rate-limiting`, `auth.routes.js:46` | `oauthStart` precede al inicio de Passport en Google y Facebook. | [HTTP OAuth][route-test] | Posible falso positivo. Pendiente. |
| [#17][a17] | `js/missing-rate-limiting`, `auth.routes.js:52` | `oauthCallback` precede a Passport y a la regeneración de sesión. Cuota distinta de la de inicio. | [HTTP OAuth][route-test] | Posible falso positivo. Pendiente. |
| [#18][a18] | `js/missing-rate-limiting`, `child-auth.routes.js:51` | `childSession` precede a la búsqueda de perfil en `requireChildSession`. | [HTTP 401/429][route-test] | Posible falso positivo. Pendiente. |
| [#7][a7] | `js/missing-rate-limiting`, `child-auth.routes.js:56` | `childLogin` precede a la selección familiar y al controlador. El controlador conserva el limitador de PIN. | [HTTP login infantil][route-test] | Posible falso positivo. Pendiente. |
| [#8][a8] | `js/missing-rate-limiting`, `child-auth.routes.js:63` | `childPinChange` precede a `requireChildSession` y al cambio de PIN. | [HTTP 401/429][route-test] | Posible falso positivo. Pendiente. |
| [#19][a19] | `js/missing-rate-limiting`, `guardian.routes.js:31` | `guardianRead` precede a la comprobación de sesión y a la consulta de familia. | [HTTP][route-test] y [cuota compartida MongoDB][mongo-test] | Posible falso positivo. Pendiente. |
| [#20][a20] | `js/missing-rate-limiting`, `guardian.routes.js:32` | `guardianRead` precede a la comprobación de sesión y al listado de perfiles. Comparte cuota con familia. | [HTTP][route-test] y [cuota compartida MongoDB][mongo-test] | Posible falso positivo. Pendiente. |
| [#11][a11] | `js/missing-rate-limiting`, `guardian.routes.js:37` | `guardianWrite` precede a la sesión y a la creación. Se conserva la cuota específica de alta. | [HTTP 401/429][route-test] | Posible falso positivo. Pendiente. |
| [#12][a12] | `js/missing-rate-limiting`, `guardian.routes.js:45` | `guardianWrite` precede a la sesión y a la edición del perfil. | [HTTP 401/429][route-test] | Posible falso positivo. Pendiente. |
| [#13][a13] | `js/missing-rate-limiting`, `guardian.routes.js:52` | `guardianWrite` precede a la sesión y al restablecimiento. Se conserva la cuota específica de PIN. | [HTTP 401/429][route-test] | Posible falso positivo. Pendiente. |
| [#14][a14] | `js/missing-rate-limiting`, `guardian.routes.js:60` | `guardianWrite` precede a la sesión y a la baja del perfil. | [HTTP 401/429][route-test] | Posible falso positivo. Pendiente. |
| [#15][a15] | `js/insufficient-password-hash`, `password-reset.service.js:21` | SHA-256 indexa el token CSPRNG de 32 bytes. La confirmación busca el digest y consume el token si está vigente y sin usar. La contraseña nueva se deriva mediante scrypt con sal aleatoria. | [Token, caducidad y uso único][reset-test] | Posible falso positivo por tipo de secreto. Pendiente. |

## Alcance de la verificación

`Dockerfile` arranca `backend/src/server.js` con `NODE_ENV=production`. El arranque conecta MongoDB, usa el cliente, el nombre de la base y `SESSION_SECRET` para crear las cuotas, espera los índices y pasa los limitadores a Express. Render usa la IP de ingreso normalizada si `RENDER=true`. El HMAC evita guardar la IP directa, y una cuota agotada devuelve 429 con `Retry-After`. Los fallos de IP o del almacén impiden continuar. El parser y la carga global de sesión preceden a los routers y quedan fuera de estas cuotas por ruta. Los valores y el ingreso efectivos de producción no se verificaron.

CodeQL modela ciertos usos de `rate-limiter-flexible` que invocan `consume` con una propiedad de la solicitud reconocible por el análisis. El wrapper del proyecto prepara una clave HMAC a partir de una IP normalizada e inyecta los limitadores en los routers. La biblioteca QL permite extender `RateLimitedRouteHandlerExpr` mediante una subclase para una consulta propia. No encontré una extensión YAML soportada que haga que la consulta estándar reconozca este wrapper. Agregar una consulta en paralelo no retira los resultados de la consulta estándar. La opción preferida es proponer el modelo upstream, con controles de regresión que sigan alertando en una ruta equivalente sin límite. Una decisión de revisión por hallazgo requiere aprobación del equipo y un mecanismo que vincule la decisión al hallazgo exacto. El mecanismo de revisión individual se implementó localmente. Ninguna alerta recibió una excepción. [Modelo de CodeQL](https://codeql.github.com/codeql-standard-libraries/javascript/semmle/javascript/security/dataflow/MissingRateLimiting.qll/module.MissingRateLimiting.html) · [Implementación del modelo](https://github.com/github/codeql/blob/main/javascript/ql/lib/semmle/javascript/security/dataflow/MissingRateLimiting.qll)

El SARIF sanitizado y el manifiesto conservan la regla y severidad y añaden ubicación relativa, línea e identificadores permitidos cuando están disponibles. Los números de alertas de GitHub son referencias de la revisión y pueden no estar en el SARIF. No se exportan mensajes ni fragmentos de código. El evaluador continúa bloqueando resultados High y Critical sin aprobación verificable. La severidad desconocida siempre bloquea.

## Registro y procedimiento de revisión

El [registro versionado](../.github/codeql/reviews.json) contiene las 14 entradas en
`PENDING_REVIEW`. Los números y ubicaciones se verificaron en GitHub. Los campos de
huella, responsable, revisor y fecha quedan nulos hasta contar con evidencia o una
decisión real. Una entrada pendiente o rechazada no concede ninguna excepción.

1. Obtén `codeql-sanitized.json` de la ejecución del candidato. Verifica su SHA, regla,
   ruta, línea, severidad, puntuación y `identifiers.primaryLocationLineHash`. Verifica
   el número de alerta en GitHub. Usa `reviewSubjectDigest` del artefacto para la revisión.
   Si falta una huella, si dos resultados tienen la misma identidad o si falta el
   artefacto, conserva el bloqueo. El número de GitHub por sí solo no identifica una
   instancia SARIF con suficiente precisión.
2. Una persona independiente del autor revisa las rutas, la evidencia y el alcance.
   Registra `responsible` y `reviewer` con sus cuentas de GitHub. Completa `fingerprint`,
   `subjectDigest`, `severity`, `securityScore`, `justification`, `evidence` y `reviewedAt`
   (UTC con milisegundos). La evidencia debe apuntar a ejecuciones, artefactos o revisiones
   de este repositorio. Comprueba que la evidencia respalde la conclusión. El verificador
   local valida el formato y la firma que la vincula al hallazgo. La comprobación del
   contenido de esos enlaces es responsabilidad de la revisión humana.
3. Si la revisión concluye que el hallazgo debe seguir bloqueando, usa `REJECTED`
   y deja la razón y evidencia en el registro y en la revisión del PR. Si se autoriza
   formalmente la excepción, guarda una copia temporal del objeto con `status`
   `APPROVED` y todos sus datos, sin firma. La persona revisora firma ese objeto con su
   propia clave privada Ed25519. Trabaja desde la raíz del repositorio y conserva
   la clave y el archivo temporal fuera del worktree.

```powershell
node -e "const fs=require('node:fs'); const {sign}=require('node:crypto'); const {approvalPayload}=require('./scripts/codeql-review-policy.cjs'); const record=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); const key=fs.readFileSync(process.argv[2]); console.log(sign(null,approvalPayload(record,'ChicasArqui/ciberheroes'),key).toString('base64'))" "RUTA-AL-OBJETO-TEMPORAL.json" "RUTA-A-TU-CLAVE-PRIVADA.pem"
```

4. Añade el objeto revisado y su `signature` al registro con un cambio limitado a
   ese archivo. Ambos puntos del pipeline verifican la firma y la correspondencia
   exacta. La firma cubre repositorio, número, regla, ruta, línea, huella, árbol,
   severidad, puntuación, justificación, evidencias, responsable, revisor, fecha y
   decisión. El árbol incluye todos los archivos versionados salvo el registro para
   que añadir la firma no invalide la huella. Un cambio en el código o en cualquier
   otro archivo del árbol, incluidos cambios de base que afecten al árbol del PR,
   requiere una nueva revisión. También se bloquean las coincidencias ambiguas y
   los resultados de severidad desconocida. El manifiesto vuelve a comprobar todo
   y registra `APPROVED_EXCEPTION` cuando corresponde, conservando la severidad.
5. Comprueba el resultado en el siguiente CI. Si el firmante inicia el workflow,
   lo relanza o figura como autor del PR, la aprobación no se aplica en esa corrida.
   Para promover o integrar, utiliza la revisión y ejecución de una persona distinta
   del autor y del firmante. El registro no modifica el estado de alertas en GitHub.

## Controles del repositorio pendientes de activar

`CODEQL_REVIEW_TRUSTED_KEYS` es una variable de GitHub Actions administrada fuera del
árbol del candidato. Su valor es un objeto JSON que mapea el login en minúsculas de
cada revisor autorizado a su clave pública Ed25519 en formato SPKI DER base64. Los
reviewers custodian sus claves privadas fuera de Actions. Ausencia de un ancla
autorizada significa cero excepciones. Una administradora debe verificar la
pertenencia de cada clave, registrar altas y bajas y retirar claves revocadas.

La firma comprueba la identidad asociada a la clave. Además, el evaluador impide
que el revisor coincida con el responsable declarado, el autor del PR, el actor
o quien relance la ejecución. En un push, GitHub expone al actor del evento y
puede no identificar a todos los coautores. La protección del PR y el control
externo de las claves son necesarios para garantizar independencia en ese caso.

Antes de habilitar la variable, asignar responsables independientes en `.github/CODEOWNERS`
para el registro, los workflows, los scripts de evidencia y el propio CODEOWNERS.
En la protección de `main`, exigir revisión del code owner, invalidación de
aprobaciones obsoletas, aprobación del último push por otra persona y los checks
de seguridad requeridos. Restringir los pushes directos, el bypass, las
modificaciones de esas protecciones y la administración de las claves. Tras
activar los controles, probar con un candidato que intenta autoaprobarse. La
protección actual tiene dos aprobaciones y alcanza a administradores, pero no
exige code owners ni invalida aprobaciones antiguas. No se encontró la variable
de confianza configurada. La activación requiere permisos de administración y
permanece pendiente. [Protección de CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners) · [Protección de ramas](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

## Alcance DAST

La rama de CIB-42 llama a ZAP con `scan_dev: false` y la última ejecución validó
el escaneo aislado. El workflow reutilizable admite Dev, pero este pipeline no
lo invoca sobre Render Dev. No tuvimos acceso a los criterios originales de
CIB-42 en Linear. El requisito discutido para el PR #19 no demuestra por sí solo
que este ticket incluya DAST sobre Render. Confirmar el alcance con la persona
responsable del ticket antes de modificar esa parte del pipeline.


## Diagnóstico técnico de CodeQL 2.27.6

El [análisis del push de 79417e6](https://github.com/ChicasArqui/ciberheroes/actions/runs/46874579095)
ejecutó CodeQL CLI 2.27.6. El SARIF de ese análisis confirmó 13 resultados de
`js/missing-rate-limiting` y uno de `js/insufficient-password-hash`.

### Rate limiting

La consulta estándar exige que el nodo de instalación de la ruta quede
protegido por un middleware que el modelo reconoce. Para
`rate-limiter-flexible` 2.27.6, el modelo busca un flujo de valor desde una
propiedad que lee el middleware en su parámetro de la solicitud hacia
`consume` de una instancia conocida. Las cuotas actuales usan
`getClientIp`, normalización y HMAC antes de consumir. La ruta del login del
Guardián añade reservas de identidad y cuenta, con Turnstile. Cambiar
`consume` para recibir la IP sin transformar alteraría la política de
cómputo y almacenamiento.

No se encontró una adaptación de bajo riesgo al patrón incorporado que
mantenga la semántica. Un campo artificial en la petición únicamente para
el analizador carece de una función en el flujo de producción. Tampoco se
añadió un segundo limitador a las rutas existentes.

Alternativa a evaluar con autorización: usar `express-rate-limit` como
middleware de las cuotas de entrada por ruta y para la cuota IP del login,
reutilizando el backend MongoDB actual mediante su contrato Store. El
middleware debe instalarse antes de los handlers señalados. Mantener
las reservas de identidad y cuenta, Turnstile, el límite específico del
PIN, autenticación y autorización. Verificar que el adaptador conserva las
claves HMAC, sus prefijos, las ventanas, la normalización de IP, (429) con
`Retry-After` y (503) al fallar el almacenamiento. Comprobarlo con el bundle
2.27.6 y con una prueba negativa que conserve un resultado en una ruta de
prueba sin cuota. El alcance de este diagnóstico se limita a los handlers
señalados. El parser y el middleware global de sesiones siguen precediendo
a los routers. [Modelo exacto](https://github.com/github/codeql/blob/codeql-cli/v2.27.6/javascript/ql/lib/semmle/javascript/security/dataflow/MissingRateLimiting.qll) · [Consulta exacta](https://github.com/github/codeql/blob/codeql-cli/v2.27.6/javascript/ql/src/Security/CWE-770/MissingRateLimiting.ql) · [Contrato Store](https://express-rate-limit.mintlify.app/guides/creating-a-store)

### Token de recuperación y alerta #15

El SARIF del análisis 2296789265 marca como fuente un acceso a
`sendPasswordResetEmail` en la prueba. En el SHA publicado la traza pasa por
`sendPasswordResetEmail.mock.calls[0]` (`password-reset.test.js:79`), entra
en `hashResetToken(sentToken)` (línea 84) y llega a la entrada de SHA-256
en `password-reset.service.js:21`. El modelo emplea una heurística de
nombres para inferir una contraseña. El dato de esta traza es el token
enviado al mock, generado en el flujo real por `randomBytes(32)`.
La contraseña nueva pasa por `hashPassword`, que usa scrypt.

La prueba local ahora compara el token enviado y el digest persistido
contra un vector independiente y verifica que el generador recibe 32
bytes. Conserva la verificación de caducidad y la invalidación previa. El
código productivo, SHA-256 y scrypt se mantienen. La desaparición de #15
queda pendiente de una ejecución nueva de CodeQL, con análisis de las
pruebas incluido. El registro no se modificó. [Alerta #15](https://github.com/ChicasArqui/ciberheroes/security/code-scanning/15) · [Regla de hashing](https://codeql.github.com/codeql-query-help/javascript/js-insufficient-password-hash/)

El [PR #19](https://github.com/ChicasArqui/ciberheroes/pull/19) de GitHub es
otra propuesta de pipeline y continúa abierto. Los cambios de CIB-19 de
Linear ya están en main. Coordinar qué pipeline se integra antes de
fusionar propuestas que tocan los mismos workflows.

[auth-test]: ../backend/tests/auth-rate-limit.test.js
[route-test]: ../backend/tests/route-rate-limit.test.js
[mongo-test]: ../backend/tests/auth-persistence.integration.test.js
[reset-test]: ../backend/tests/password-reset.test.js
[a2]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/2
[a3]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/3
[a16]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/16
[a17]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/17
[a18]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/18
[a7]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/7
[a8]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/8
[a19]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/19
[a20]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/20
[a11]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/11
[a12]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/12
[a13]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/13
[a14]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/14
[a15]: https://github.com/ChicasArqui/ciberheroes/security/code-scanning/15
