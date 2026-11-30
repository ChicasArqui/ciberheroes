# Informe de CIB-20: perfiles infantiles y PIN temporal

## Alcance

En la interfaz de creación de perfiles aparece la etiqueta **«MISIÓN: CIB-20»**. No se encontró una especificación independiente de CIB-20 en la documentación versionada; este informe describe el comportamiento que está implementado actualmente en el código.

La funcionalidad permite al Guardián crear y administrar perfiles infantiles, entregar un PIN temporal para el primer acceso y permitir que el niño lo sustituya por un PIN definitivo.

## Flujo funcional

1. El Guardián autenticado consulta su familia y sus perfiles.
2. Al crear un perfil, la interfaz genera un PIN de seis dígitos, permite copiarlo y pide confirmarlo.
3. El servidor valida apodo, avatar, formato y confirmación del PIN; guarda solo el hash y una huella protegida para evitar que se repita un PIN temporal activo dentro de la misma familia.
4. El PIN temporal caduca a las 24 horas. Si vence, no permite iniciar sesión; el Guardián puede restablecerlo.
5. El niño inicia sesión con el PIN temporal y debe establecer un PIN definitivo diferente.
6. El acceso a las lecciones requiere una sesión infantil vigente y que el cambio de PIN esté completo.
7. El Guardián puede editar apodo/avatar, restablecer el PIN temporal o eliminar el perfil.

## Reglas y controles implementados

- **Datos del perfil:** apodo de 2 a 20 caracteres y uno de los nueve avatares permitidos.
- **PIN temporal:** seis dígitos, confirmación obligatoria, expiración a las 24 horas y unicidad entre PIN temporales activos de una misma familia. Familias distintas pueden usar el mismo PIN.
- **Almacenamiento:** el PIN se guarda como hash; su huella HMAC no se selecciona en consultas normales. La respuesta de creación no devuelve el PIN ni el hash.
- **Concurrencia:** un índice único parcial de MongoDB evita asignar simultáneamente el mismo PIN activo dentro de una familia. Las actualizaciones usan `profileVersion` para detectar conflictos.
- **Restablecimiento:** reemplaza el hash y la huella, establece una nueva expiración y aumenta `authVersion`, invalidando sesiones infantiles anteriores.
- **Cambio a PIN definitivo:** debe coincidir con la confirmación, ser distinto del temporal y ocurrir antes de su vencimiento. Al completarse, elimina la reserva de PIN temporal.
- **Sesiones:** el middleware compara la versión de autenticación de la sesión con la del perfil; elimina sesiones revocadas o de perfiles que ya no existen.
- **Limitación de intentos:** cinco intentos por perfil y treinta por IP en ventanas de quince minutos; las claves se protegen mediante HMAC.
- **Aislamiento familiar:** las consultas y cambios de perfiles se filtran por la familia asociada al Guardián.

## Rutas principales

Las rutas de Guardianes requieren una sesión autenticada:

| Método | Ruta | Función |
|---|---|---|
| `GET` | `/api/guardian/family` | Obtener el código familiar. |
| `GET` | `/api/guardian/profiles` | Listar perfiles de la familia. |
| `POST` | `/api/guardian/profiles` | Crear un perfil con PIN temporal y confirmación. |
| `PATCH` | `/api/guardian/profiles/:profileId` | Editar perfil y, opcionalmente, restablecer el PIN temporal. |
| `DELETE` | `/api/guardian/profiles/:profileId` | Eliminar un perfil de la familia. |

Las rutas infantiles son:

| Método | Ruta | Función |
|---|---|---|
| `POST` | `/api/child/login` | Iniciar sesión con perfil y PIN. |
| `POST` | `/api/child/change-pin` | Sustituir el PIN temporal por uno definitivo. |
| `POST` | `/api/child/logout` | Cerrar la sesión infantil. |

## Archivos relacionados

### Backend

- [child-profile.service.js](../backend/src/modules/profiles/child-profile.service.js): validación, creación, consulta, actualización, restablecimiento y eliminación de perfiles.
- [child-profile.model.js](../backend/src/modules/profiles/child-profile.model.js): esquema, metadatos de caducidad/versionado e índice único parcial.
- [child-profile.constants.js](../backend/src/modules/profiles/child-profile.constants.js): catálogo de avatares.
- [child-profile.controller.js](../backend/src/modules/profiles/child-profile.controller.js): respuestas HTTP del CRUD de perfiles.
- [guardian.routes.js](../backend/src/modules/profiles/guardian.routes.js): rutas protegidas de familia y perfiles.
- [child-auth.service.js](../backend/src/modules/profiles/child-auth.service.js): login, caducidad y cambio de PIN.
- [child-auth.controller.js](../backend/src/modules/profiles/child-auth.controller.js): login/logout infantil, cambio de PIN y manejo de sesión.
- [child-auth.middleware.js](../backend/src/modules/profiles/child-auth.middleware.js): validación y revocación de sesiones infantiles.
- [child-auth.routes.js](../backend/src/modules/profiles/child-auth.routes.js): rutas de autenticación infantil.
- [child-auth-rate-limit.js](../backend/src/modules/profiles/child-auth-rate-limit.js): límites por perfil e IP.
- [auth-indexes.js](../backend/src/modules/auth/auth-indexes.js): creación de índices de modelos al iniciar.
- [backend/.env.example](../backend/.env.example): configuración opcional de `CHILD_TEMPORARY_PIN_HMAC_SECRET`; si se omite, la huella utiliza `SESSION_SECRET`.

### Frontend

- [GuardianSpacePage.jsx](../frontend/src/pages/GuardianSpacePage.jsx): panel, generación y confirmación de PIN, creación/edición/restablecimiento y eliminación de perfiles.
- [GuardianSpacePage.css](../frontend/src/pages/GuardianSpacePage.css): presentación responsive del panel y formularios.
- [api.js](../frontend/src/services/api.js): solicitudes HTTP para perfiles y autenticación infantil.
- [guardian-session.test.jsx](../frontend/src/pages/guardian-session.test.jsx): pruebas de sesión del Guardián y creación con PIN generado.

## Pruebas existentes

- [child-profile-service.test.js](../backend/tests/child-profile-service.test.js): creación, confirmación, unicidad, expiración/reserva, aislamiento familiar, edición y conflictos de actualización.
- [child-profile-model.test.js](../backend/tests/child-profile-model.test.js): defaults, avatares e índice único parcial.
- [child-profile-controller.test.js](../backend/tests/child-profile-controller.test.js): respuestas HTTP y códigos de error de perfiles.
- [child-auth.service.test.js](../backend/tests/child-auth.service.test.js): autenticación, PIN vencido, cambio definitivo y conflictos.
- [child-auth.middleware.test.js](../backend/tests/child-auth.middleware.test.js): sesión vigente, revocación y acceso a lecciones.
- [child-auth.controller.test.js](../backend/tests/child-auth.controller.test.js): respuestas de login/cambio/logout y persistencia de sesión.
- [child-auth-rate-limit.test.js](../backend/tests/child-auth-rate-limit.test.js): cuotas, normalización de claves y fallos del almacén.
- [child-auth.integration.test.js](../backend/tests/child-auth.integration.test.js): integración MongoDB, expiración, restablecimiento, concurrencia, aislamiento y revocación.
- [learning.test.js](../backend/tests/learning.test.js): acceso a lecciones condicionado por sesión y cambio de PIN.
- [guardian-session.test.jsx](../frontend/src/pages/guardian-session.test.jsx): generación del PIN de seis dígitos y envío al crear perfil.

Las pruebas de integración requieren la configuración local específica de MongoDB; este informe no ejecuta pruebas.

## Límites actuales

- Las pruebas frontend cubren la generación y creación con PIN, pero no se identificaron casos de interfaz específicos para editar, restablecer o eliminar perfiles.
- El acceso infantil desde la interfaz de selección de rol aún no está conectado al flujo de login y aprendizaje.
- El aprendizaje disponible consiste en dos lecciones en memoria; no persiste progreso ni otorga XP.
- El proyecto no contiene un documento independiente con los criterios originales de CIB-20; el alcance anterior se deriva de la implementación y sus pruebas.

## Nota de seguridad

El archivo local `backend/.env` no se incluye aquí. Un secreto de sesión de ese archivo se compartió anteriormente en la conversación: debe rotarse y mantenerse fuera del repositorio y de documentos compartidos.
