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
| TC-06 | Consultar información de otra familia | Dos Guardianes y parámetros ajenos en [integración de autenticación][auth-mongo] | Cada cuenta ve su propia familia. Los perfiles ajenos quedan fuera de acceso | Parcialmente cubierto | Familias verificadas en MongoDB. El listado de perfiles requiere CIB-20 |
| TC-07 | Modificar perfil ajeno | Sin ruta integrada en main. El [PR #24][pr24] contiene pruebas candidatas | 404 o denegación acordada y perfil original intacto | Bloqueado por dependencias | CIB-20. Reutilizar edición ajena y comprobar también baja ajena por HTTP |
| TC-08 | Cierre de sesión y reutilización de cookie | Reutilización de la cookie tras logout en otra instancia Express en [integración de autenticación][auth-mongo] | 401 con la cookie anterior. La sesión de otra familia sigue vigente | Cubierto | HTTP y almacén de sesión compartido |
| TC-09 | Entradas inválidas | [Validación][validation], [registro][register], [login][login], [errores del parser][errors] y [pruebas HTTP raíz][root-test] | 400 con error público y sin datos sensibles ni detalles del parser | Parcialmente cubierto | Entradas del Guardián y JSON malformado cubiertos. Quedan entradas del acceso infantil |
| TC-10 | Límite de intentos | Cuotas compartidas, expiración y desafío en [integración de autenticación][auth-mongo] y [rate limiting][rate] | 429 al agotar la cuota. El límite sobrevive a otra instancia y expira | Parcialmente cubierto | Guardián cubierto. Quedan selección familiar e intentos de PIN |
| TC-11 | Fallo de MongoDB durante una operación | Rechazo de la escritura del Guardián con un validador de MongoDB en [integración de autenticación][auth-mongo] y fallo del almacén de sesión en [errores HTTP][errors] | 500 genérico, sin exposición de detalles y sin documentos parciales | Parcialmente cubierto | Rechazo real de escritura y reversión en MongoDB temporal. Falta provocar una desconexión real durante una operación |
| TC-12 | Persistencia tras recargar | Nueva instancia Express con la cookie anterior en [integración de autenticación][auth-mongo] y recarga de pantalla con API simulada en [pruebas React][frontend] | Se recuperan la sesión y la familia persistidas tras recargar | Parcialmente cubierto | Persistencia del Guardián verificada por HTTP. Falta validar la recarga React → Express → MongoDB en una sola prueba y extenderla a perfiles |
| PIN-01 | PIN temporal válido | Sin ruta en main. Revisar integración infantil del [PR #24][pr24] | Solo se permite completar el cambio obligatorio | Bloqueado por dependencias | CIB-20, CIB-21 y contrato de PIN de CIB-22/CIB-32 |
| PIN-02 | PIN incorrecto | Sin ruta en main. Revisar integración infantil del [PR #24][pr24] | Error público y sin sesión autenticada | Bloqueado por dependencias | CIB-20, CIB-21 y contrato de PIN de CIB-22/CIB-32 |
| PIN-03 | Acceso protegido antes de cambiar PIN | Sin ruta infantil integrada en main. El [PR #24][pr24] protege las lecciones | Deniega la operación protegida salvo el cambio obligatorio | Bloqueado por dependencias | CIB-22/CIB-32. Confirmar con CIB-33 el alcance de editar el perfil propio |
| PIN-04 | PIN nuevo inválido | Sin ruta en main. Revisar pruebas del servicio infantil del [PR #24][pr24] | 400 y el PIN vigente queda intacto | Bloqueado por dependencias | Contrato de PIN de CIB-22/CIB-32 |
| PIN-05 | PIN nuevo igual al temporal | Sin ruta en main. Revisar pruebas del servicio infantil del [PR #24][pr24] | Rechazo del cambio y sesión todavía restringida | Bloqueado por dependencias | Contrato de PIN de CIB-22/CIB-32 |
| PIN-06 | Cambio válido del PIN | Sin ruta en main. Revisar integración infantil del [PR #24][pr24] | Persiste el hash nuevo, rota la sesión y habilita acceso infantil | Bloqueado por dependencias | CIB-20 y contrato de PIN de CIB-22/CIB-32 |
| PIN-07 | Reutilizar PIN temporal después del cambio | Sin ruta en main. Revisar integración infantil del [PR #24][pr24] | Rechaza el PIN anterior y permite el definitivo | Bloqueado por dependencias | CIB-20 y contrato de PIN de CIB-22/CIB-32 |
| PIN-08 | Privacidad al listar perfiles | Sin ruta integrada en main. Revisar DTO y pruebas del [PR #24][pr24] | El Guardián solo recibe sus perfiles y jamás recibe PIN definitivo ni hashes | Bloqueado por dependencias | CIB-20 y contrato de respuesta del listado |

## Ejecución y alcance de la evidencia

Sobre `main` en `f244e948`, la validación local con Node.js 24 y MongoDB temporal 7.0.48 registró **162 pruebas Jest aprobadas en 19 suites** y **17 pruebas Vitest aprobadas**. La cobertura global fue 95,84 % de sentencias, 92,22 % de ramas, 96,77 % de funciones y 96,36 % de líneas. Las cuatro métricas superaron el umbral del 85 %. Pasaron ESLint de raíz y frontend, el build React y `git diff --check`. La matriz queda con 6 escenarios cubiertos, 5 parcialmente cubiertos y 9 bloqueados por dependencias. La ejecución local usó un proceso MongoDB portable y desechable en loopback. No se ejecutó GitHub Actions ni se usaron Atlas o Render.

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

- CIB-19 y CIB-27 ya están en main. Aportan registro, sesiones, familia y las comprobaciones de conexión y persistencia. La actualización compartida de `body-parser` de CIB-29 está en main.
- CIB-20 aporta creación, edición, baja y listado de perfiles. CIB-21 aporta la interfaz de selección y su contexto. Hay que acordar con CIB-32 si el contrato canónico será `/api/child/family/select` y cómo se vincula la selección a la sesión del PIN.
- El PR #24 implementa `/api/child/login`, `/api/child/change-pin` y protección de las rutas de aprendizaje. Los nombres `/api/child/pin/verify` y `/api/child/pin/change` del plan inicial quedan pendientes de reconciliar con el contrato final de CIB-22/CIB-32.
- Confirmar el alcance de CIB-33 y el contrato de `PATCH /api/child/me/profile` antes de exigir esa operación. Cuando estén integradas las dependencias, cubrir también selección sin autenticar, cuotas antes de consultar datos, baja entre familias y ausencia de PIN y hashes.
- La validación DAST en Dev tiene su propio seguimiento. Esta traza corresponde a pruebas de integración y seguridad de la aplicación.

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
