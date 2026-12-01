# CIB-23 — Plan de pruebas de integración y seguridad

Verificar registro, autenticación, sesiones, aislamiento familiar, validación y persistencia del Guardián. Mantener trazabilidad del acceso infantil y del cambio de PIN hasta que el equipo integre su contrato. La matriz conserva los 20 escenarios del plan. Los criterios originales de Linear siguen pendientes de confirmación.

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
| TC-09 | Entradas inválidas | [Validación][validation], [registro][register], [login][login], [errores del parser][errors] y [pruebas HTTP raíz][root-test] | 400 con error público y sin datos sensibles ni detalles del parser | Parcialmente cubierto | Entradas, JSON malformado y Origin cubiertos. La edición del propio perfil infantil queda sin contrato confirmado |
| TC-10 | Límite de intentos | Cuotas compartidas, expiración y desafío en [integración de autenticación][auth-mongo] y [rate limiting][rate] | 429 al agotar la cuota. El límite sobrevive a otra instancia y expira | Parcialmente cubierto | Guardián, selección familiar y PIN cubiertos. Queda validar el comportamiento detrás de Render |
| TC-11 | Fallo de MongoDB durante una operación | Rechazo de la escritura del Guardián con un validador de MongoDB en [integración de autenticación][auth-mongo] y fallo del almacén de sesión en [errores HTTP][errors] | 500 genérico, sin exposición de detalles y sin documentos parciales | Parcialmente cubierto | Rechazo real de escritura y reversión en MongoDB temporal. Falta provocar una desconexión real durante una operación |
| TC-12 | Persistencia tras recargar | Nueva instancia Express, nuevo cliente MongoDB y la cookie anterior en [integración de autenticación][auth-mongo] y recarga de pantalla con API simulada en [pruebas React][frontend] | Se recuperan la sesión y la familia persistidas tras recargar | Parcialmente cubierto | Persistencia de Guardián y perfiles verificada por HTTP y MongoDB. Falta validar la recarga React → Express → MongoDB en una sola prueba |
| PIN-01 | PIN temporal válido | Sesión limitada en [autenticación infantil][child-mongo] | Autoriza el cambio obligatorio | Cubierto | POST /api/child/login y prueba de ruta protegida |
| PIN-02 | PIN incorrecto | Credenciales erróneas en [servicio infantil][child-service] | Rechazo sin autorización | Cubierto | Servicio y ruta protegida con MongoDB temporal |
| PIN-03 | Acceso protegido antes del cambio | Lecciones protegidas en [autenticación infantil][child-mongo] | Impide aprender antes del cambio | Parcialmente cubierto | Falta confirmar con CIB-33 el contrato de editar el perfil propio |
| PIN-04 | PIN nuevo inválido | Validación en [servicio infantil][child-service] | Rechazo sin cambiar el PIN | Cubierto | Prueba de formato y confirmación de PIN |
| PIN-05 | PIN nuevo igual al temporal | Rechazo en [servicio infantil][child-service] | El PIN vigente y el estado restringido se conservan | Cubierto | Caso de coincidencia con el PIN temporal |
| PIN-06 | Cambio válido del PIN | Cambio y regeneración en [autenticación infantil][child-mongo] | Hash nuevo, sesión nueva y acceso protegido | Cubierto | POST /api/child/change-pin con MongoDB temporal |
| PIN-07 | Reutilizar PIN temporal tras cambiarlo | Flujo completo en [autenticación infantil][child-mongo] | Rechazo del PIN anterior y aceptación del definitivo | Cubierto | Aserciones HTTP después del cambio |
| PIN-08 | Privacidad al listar perfiles | DTO público en [gestión de perfiles][profiles] y familias separadas en [autenticación infantil][child-mongo] | Solo perfiles de la familia y sin PIN ni hash | Cubierto | Proyección de campos públicos y aislamiento |

## Ejecución y alcance de la evidencia

Esta preparación incorpora main en da3b320 (#17, #20, #24 y #25). La matriz conserva 15 escenarios cubiertos y 5 parcialmente cubiertos. La recuperación y revocación comparten la colección de sesiones, pero se verifican con dos instancias Express y dos conexiones independientes. Las comprobaciones de cabeceras y del contrato de errores de #20 permanecen en las pruebas raíz.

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

CIB-19, CIB-20, CIB-27 y CIB-32 ya aportan evidencias en main. El contrato integrado usa /api/child/family/select, /api/child/login y /api/child/change-pin. CIB-21 (#17) aporta pruebas de interfaz sobre selección de familia y perfiles, pero no sustituye una recarga integral con el backend real. Falta acordar el alcance de CIB-33 para editar el perfil propio y completar la recarga integral, la desconexión controlada y la verificación de límites en Render. CIB-23 permanece abierto.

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
