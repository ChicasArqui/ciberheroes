# Informe de CIB-20: perfiles infantiles y PIN temporal

## Alcance

En la interfaz de creación de perfiles aparece la etiqueta **«MISIÓN: CIB-20»**. No se encontró una especificación independiente de CIB-20 en la documentación versionada; este informe describe el comportamiento que está implementado actualmente en el código.

La funcionalidad permite al Guardián crear y administrar perfiles infantiles, entregar un PIN temporal para el primer acceso y permitir que el niño lo sustituya por un PIN definitivo.

## Flujo funcional

1. El Guardián autenticado consulta su familia y sus perfiles.
2. Al crear un perfil, la interfaz genera un PIN de seis dígitos, permite copiarlo y pide confirmarlo.
3. El servidor valida apodo, avatar, formato y confirmación del PIN; guarda solo el hash. Los apodos activos son únicos dentro de la familia.
4. El PIN temporal caduca a las 24 horas. Si vence, no permite iniciar sesión; el Guardián puede emitir uno nuevo desde la acción independiente «Renovar PIN».
5. El niño inicia sesión con el PIN temporal y debe establecer un PIN definitivo diferente.
6. El acceso a las lecciones requiere una sesión infantil vigente y que el cambio de PIN esté completo.
7. El Guardián puede editar apodo/avatar, renovar el PIN o dar de baja el perfil. La baja conserva los datos y el progreso, y revoca las sesiones.

## Reglas y controles implementados

- **Datos del perfil:** apodo de 2 a 20 caracteres y uno de los nueve avatares permitidos.
- **Apodo:** de 2 a 20 caracteres, normalizado para comparar sin distinguir mayúsculas/minúsculas y único entre perfiles activos de una familia. La migración detiene el inicio si encuentra colisiones; no renombra perfiles.
- **PIN temporal:** seis dígitos, confirmación obligatoria y expiración a las 24 horas. No se comparan PIN entre perfiles ni se revela si otro perfil usa los mismos dígitos.
- **Almacenamiento:** el PIN se guarda como hash. Las respuestas no incluyen el PIN, su hash ni la versión interna del PIN.
- **Concurrencia:** un índice único parcial de MongoDB protege los apodos normalizados de perfiles activos. Las actualizaciones usan `profileVersion` para detectar conflictos.
- **Renovación:** el endpoint dedicado reemplaza el hash, establece una nueva expiración, exige el cambio a un PIN definitivo e incrementa `pinVersion`, revocando sesiones infantiles anteriores.
- **Cambio a PIN definitivo:** debe coincidir con la confirmación, ser distinto del temporal y ocurrir antes de su vencimiento.
- **Baja:** cambia `active` a `false`, incrementa `pinVersion` y conserva los datos históricos. Los perfiles inactivos no aparecen en la lista ni permiten login.
- **Sesiones:** el middleware compara la versión del PIN de la sesión con la del perfil; elimina sesiones revocadas, vencidas o de perfiles inactivos.
- **Limitación de administración:** cinco altas por Guardián y cinco renovaciones por perfil en ventanas compartidas de quince minutos; devuelve `429` con `Retry-After`. Las claves almacenadas se protegen mediante HMAC y los fallos de persistencia devuelven el cupo.
- **Limitación de login infantil:** cinco intentos por perfil y treinta por IP en ventanas de quince minutos.
- **Búsqueda familiar infantil:** doce intentos por IP cada quince minutos, incluidos los códigos inexistentes; los excesos responden `429` con `Retry-After`.
- **Aislamiento familiar:** las consultas y cambios de perfiles se filtran por la familia asociada al Guardián.

## Rutas principales

Las rutas de Guardianes requieren una sesión autenticada:

| Método | Ruta | Función |
|---|---|---|
| `GET` | `/api/guardian/family` | Obtener el código familiar. |
| `GET` | `/api/guardian/profiles` | Listar perfiles de la familia. |
| `POST` | `/api/guardian/profiles` | Crear un perfil con PIN temporal y confirmación. |
| `PATCH` | `/api/guardian/profiles/:profileId` | Editar únicamente apodo y avatar. |
| `POST` | `/api/guardian/profiles/:profileId/pin/reset` | Emitir un PIN temporal nuevo. |
| `DELETE` | `/api/guardian/profiles/:profileId` | Dar de baja el perfil conservando sus datos y progreso. |

Las rutas infantiles son:

| Método | Ruta | Función |
|---|---|---|
| `POST` | `/api/child/family/select` | Validar código familiar, devolver perfiles activos y crear una selección temporal de 10 minutos. |
| `POST` | `/api/child/login` | Autenticar el perfil seleccionado con PIN; solo acepta perfiles de la familia guardada en la sesión. |
| `GET` | `/api/child/session` | Validar la sesión y devolver el DTO público del perfil. |
| `POST` | `/api/child/change-pin` | Sustituir el PIN temporal por uno definitivo y promover la sesión limitada, regenerando el SID. |
| `POST` | `/api/child/logout` | Alias compatible para cerrar estados infantiles; la interfaz usa el logout común. |
| `POST` | `/api/auth/logout` | Cerrar cualquier rol, incluida una selección familiar o el cambio obligatorio de PIN. |

## CIB-32 · TS01: controles HTTP y de sesión

Las operaciones mutables `POST`, `PATCH`, `PUT` y `DELETE` exigen un encabezado `Origin` válido que coincida exactamente con `APP_ORIGIN`; el rechazo sucede antes del parser y de cualquier mutación. `APP_ORIGIN` es obligatorio para iniciar el servidor y debe contener solo el origen completo. En desarrollo con Vite suele ser `http://localhost:5173`; en Render se configura el origen HTTPS publicado.

Todas las respuestas bajo `/api/child`, incluidos errores y fallos del parser, llevan `Cache-Control: no-store`. Selección familiar y cambio obligatorio de PIN caducan a los 10 minutos, comprobados en Express; una sesión infantil plena dura una hora. El inicio de sesión y la promoción regeneran el SID. El backend comprueba el rol y la familia en servidor, y valida `active` y `pinVersion` en cada ruta infantil protegida. Los DTO infantiles usan `id` como cadena y no exponen hashes, versiones de credenciales, estado de sesión ni `familyId`.

| Ruta | Entrada | Salida | Permiso |
|---|---|---|---|
| `POST /api/child/family/select` | `familyCode` | Perfiles activos con `id`, `nickname`, `avatarId` | Visitante; crea selección temporal en servidor |
| `POST /api/child/login` | `profileId`, `pin` | Perfil público, `mustChangePin` | Selección familiar vigente; perfil debe pertenecer a esa familia |
| `GET /api/child/session` | — | Perfil público y estado de cambio de PIN | Sesión infantil vigente, incluida la limitada |
| `POST /api/child/change-pin` | `newPin`, `confirmationPin` | Perfil público | Sesión infantil limitada; promueve a sesión plena |
| `GET /api/lecciones` y `GET /api/lecciones/:id` | — | Lecciones disponibles | Sesión infantil plena |
| `POST /api/lecciones/:id/responder` | `questionId`, `answer` | Resultado de respuesta | Sesión infantil plena |
| `POST /api/auth/logout` | — | `{ "message": "Sesión cerrada" }` | Cualquier estado o rol de sesión |

La verificación local cubre orígenes permitido, ajeno, ausente y mal formado; estados de sesión, DTOs y respuestas `no-store`. La verificación en Render Dev (SHA, HTTPS, cookies y encabezados, sin publicar valores) debe realizarse después de desplegar esta revisión.

## Archivos relacionados

### Backend

- [child-profile.service.js](../backend/src/modules/profiles/child-profile.service.js): validación, creación, consulta, actualización, restablecimiento y eliminación de perfiles.
- [child-profile.model.js](../backend/src/modules/profiles/child-profile.model.js): esquema, metadatos de caducidad/versionado e índice único parcial.
- [child-profile-indexes.js](../backend/src/modules/profiles/child-profile-indexes.js): migración de perfiles existentes, detección de apodos duplicados y preparación del índice.
- [guardian-profile-rate-limit.js](../backend/src/modules/profiles/guardian-profile-rate-limit.js): límites compartidos para altas y renovaciones de PIN.
- [child-profile.constants.js](../backend/src/modules/profiles/child-profile.constants.js): catálogo de avatares.
- [child-profile.controller.js](../backend/src/modules/profiles/child-profile.controller.js): respuestas HTTP del CRUD de perfiles.
- [guardian.routes.js](../backend/src/modules/profiles/guardian.routes.js): rutas protegidas de familia y perfiles.
- [child-auth.service.js](../backend/src/modules/profiles/child-auth.service.js): login, caducidad y cambio de PIN.
- [child-auth.controller.js](../backend/src/modules/profiles/child-auth.controller.js): login/logout infantil, cambio de PIN y manejo de sesión.
- [child-auth.middleware.js](../backend/src/modules/profiles/child-auth.middleware.js): validación y revocación de sesiones infantiles.
- [child-auth.routes.js](../backend/src/modules/profiles/child-auth.routes.js): rutas de autenticación infantil.
- [child-auth-rate-limit.js](../backend/src/modules/profiles/child-auth-rate-limit.js): límites por perfil e IP.
- [origin.js](../backend/src/config/origin.js): validación exacta de `APP_ORIGIN` en métodos mutables.
- [ChildAccessPage.jsx](../frontend/src/pages/ChildAccessPage.jsx): selección familiar, perfil, PIN obligatorio y acceso a lecciones.
- [App.jsx](../frontend/src/App.jsx): salida de la sesión infantil al navegar atrás o salir de la aplicación.
- [auth-indexes.js](../backend/src/modules/auth/auth-indexes.js): creación de índices de modelos al iniciar.
- [backend/.env.example](../backend/.env.example): configuración opcional de `CHILD_PROFILE_RATE_LIMIT_SECRET`; si se omite, los límites usan `SESSION_SECRET`.

### Frontend

- [GuardianSpacePage.jsx](../frontend/src/pages/GuardianSpacePage.jsx): panel, creación/edición, renovación separada de PIN y baja de perfiles.
- [GuardianSpacePage.css](../frontend/src/pages/GuardianSpacePage.css): presentación responsive del panel y formularios.
- [api.js](../frontend/src/services/api.js): solicitudes HTTP para perfiles y autenticación infantil.
- [guardian-session.test.jsx](../frontend/src/pages/guardian-session.test.jsx): pruebas de sesión del Guardián y creación con PIN generado.

## Pruebas existentes

- [child-profile-service.test.js](../backend/tests/child-profile-service.test.js): creación, apodos normalizados, renovación independiente, límites, baja lógica y conflictos de actualización.
- [child-profile-indexes.test.js](../backend/tests/child-profile-indexes.test.js): migración heredada y bloqueo de colisiones antes de crear el índice.
- [guardian-profile-rate-limit.test.js](../backend/tests/guardian-profile-rate-limit.test.js): cuotas independientes por Guardián y perfil.
- [child-profile-model.test.js](../backend/tests/child-profile-model.test.js): defaults, avatares e índice único parcial.
- [child-profile-controller.test.js](../backend/tests/child-profile-controller.test.js): respuestas HTTP y códigos de error de perfiles.
- [child-auth.service.test.js](../backend/tests/child-auth.service.test.js): autenticación, PIN vencido, cambio definitivo y conflictos.
- [child-auth.middleware.test.js](../backend/tests/child-auth.middleware.test.js): sesión vigente, revocación y acceso a lecciones.
- [child-auth.controller.test.js](../backend/tests/child-auth.controller.test.js): respuestas de login/cambio/logout y persistencia de sesión.
- [child-auth-rate-limit.test.js](../backend/tests/child-auth-rate-limit.test.js): cuotas, normalización de claves y fallos del almacén.
- [child-auth.integration.test.js](../backend/tests/child-auth.integration.test.js): integración MongoDB, expiración, renovación, cuotas, baja lógica, aislamiento y revocación.
- [learning.test.js](../backend/tests/learning.test.js): acceso a lecciones condicionado por sesión y cambio de PIN.
- [guardian-session.test.jsx](../frontend/src/pages/guardian-session.test.jsx): generación de PINes temporales, creación de perfiles y renovación separada.

Las pruebas de integración MongoDB requieren la configuración local indicada en `child-auth.integration.test.js`. Las pruebas unitarias de CIB-32 cubren Origin, sesión, DTOs y respuestas `no-store`; la verificación real en Render Dev queda pendiente del despliegue.

## Límites actuales

- El espacio infantil integrado lista lecciones; el progreso y los XP aún no se persisten.
- El aprendizaje disponible consiste en dos lecciones en memoria; no persiste progreso ni otorga XP.
- El proyecto no contiene un documento independiente con los criterios originales de CIB-20; el alcance anterior se deriva de la implementación y sus pruebas.

## Nota de seguridad

El archivo local `backend/.env` no se incluye aquí. Un secreto de sesión de ese archivo se compartió anteriormente en la conversación: debe rotarse y mantenerse fuera del repositorio y de documentos compartidos.
