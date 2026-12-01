# CIB-21 — Acceso infantil y contrato para el portal

El flujo canónico vive en `ChildAccessPage.jsx` y se abre desde «Soy CiberHéroe» o `/#child-access`. Los criterios de esta matriz se reconstruyeron de los PR #11 y #17 y del flujo integrado en #24. Los criterios originales de Linear y el alcance específico de CIB-34 a CIB-37 quedan por confirmar.

| Criterio | Estado | Evidencia |
| --- | --- | --- |
| Entrar desde los roles o por enlace directo | Implementado en main | Navegación por hash en `frontend/src/App.jsx` y pruebas de historial en `App.test.jsx` |
| Ingresar y validar un código familiar | Implementado en main y reforzado en CIB-21 | Formulario de `ChildAccessPage`, normalización y validación cliente-servidor. Pruebas de formato y rechazo antes de consultar |
| Consultar MongoDB y mostrar perfiles activos de la familia | Implementado en main | `getChildProfilesForFamily` y la integración `child-auth.integration.test.js` |
| Elegir un perfil y continuar al PIN | Implementado en main y reforzado en CIB-21 | `ChildAccessPage` conserva una selección. Las nuevas pruebas comprueban avatar local y limpieza del PIN al cambiar de perfil |
| Manejar carga, reintento, ausencia de perfiles y cuota agotada | Implementado en main y reforzado en CIB-21 | `ChildAccessPage.test.jsx` cubre búsqueda pendiente, lista vacía, 404, 429, 503 y error de red |
| Mantener sesión limitada hasta cambiar el PIN y abrir el espacio protegido | Implementado en main | `child-auth.middleware.js`, flujo de cambio obligatorio e integración MongoDB. React verifica la sesión y la API de lecciones antes de mostrar el espacio |
| Cerrar o revocar sesión sin acceso posterior | Implementado en main | `logoutChild`, `App.jsx`, controles de perfil activo y versión de PIN, y pruebas de logout/revocación |
| Mostrar una interfaz adaptable | Conservada | Se mantiene el diseño de `ChildAccessPage` con las tarjetas existentes y el catálogo local del Guardián |

## Contratos disponibles

Todos los servicios actuales están en `frontend/src/services/api.js`. Usar rutas relativas al mismo origen con la cookie de sesión HttpOnly. El backend comprueba el origen de las mutaciones contra `APP_ORIGIN`. El código familiar, el PIN y la cookie no deben guardarse en el almacenamiento del navegador ni en logs.

| Servicio | Ruta y entrada | Resultado y autorización |
| --- | --- | --- |
| `selectChildFamily({ familyCode })` | POST `/api/child/family/select` con ocho caracteres alfanuméricos tras recortar y normalizar | `200 { profiles: [{ id, nickname, avatarId }] }`, con arreglo vacío si corresponde. Crea una sesión temporal de selección. `400 INVALID_INPUT`, `404 FAMILY_NOT_FOUND`, `429 TOO_MANY_REQUESTS` con `Retry-After` o `503` si falla el limitador. |
| `loginChild({ profileId, pin })` | POST `/api/child/login` con ID de perfil y PIN de seis dígitos | Verifica la familia de la sesión previa. Devuelve `{ profile: { id, nickname, avatarId, mustChangePin } }`. El servidor rota la sesión. |
| `getChildSession()` | GET `/api/child/session` | Devuelve el perfil de la sesión y `mustChangePin`. Una sesión ausente, vencida o revocada requiere autenticarse de nuevo. Una sesión de selección no equivale a sesión infantil. |
| `changeChildPin({ newPin, confirmationPin })` | POST `/api/child/change-pin` | Para sesión infantil con cambio pendiente. Tras el éxito, consultar la sesión nuevamente. El servidor rota la sesión y rechaza el PIN temporal anterior. |
| `getChildLessons()` | GET `/api/lecciones` | Requiere sesión infantil completa. También existen GET `/api/lecciones/:id` y POST `/api/lecciones/:id/responder` con `{ questionId, answer }`, protegidos por el mismo middleware. |
| `logoutChild()` | POST `/api/child/logout` | Cierra la sesión infantil o de selección. La navegación compartida se encarga del cierre al salir del flujo. |

La sesión de selección y el acceso con PIN temporal duran hasta diez minutos. La sesión infantil completa dura hasta una hora. Usar `requireCompletedChildSetup` para las nuevas rutas del portal que requieran acceso completo. El backend debe derivar la identidad de la sesión validada. Un ID de perfil enviado por el cliente solo identifica la selección y no otorga permisos.

CIB-34, CIB-35, CIB-36 y CIB-37 pueden partir de `getChildSession()` y del estado autenticado de `ChildAccessPage`. Si una historia usa contenido protegido, puede reutilizar las rutas de lecciones donde corresponda o aplicar el mismo middleware a su ruta. El flujo actual ya muestra la entrada a aventuras tras validar la sesión. Los contratos particulares y criterios de esas historias deben confirmarse con sus responsables.

## Prueba manual en local

1. Instalar dependencias con `npm ci`, `npm ci --prefix backend` y `npm ci --prefix frontend`.
2. Iniciar un MongoDB desechable con `npm run mongo:up`. Configurar `backend/.env` usando el ejemplo, una base local exclusiva, un `SESSION_SECRET` local de al menos 32 caracteres y `APP_ORIGIN=http://localhost:5173`. El replica set local es `rs0`. No usar Atlas.
3. Abrir dos terminales con `npm run dev --prefix backend` y `npm run dev --prefix frontend`. Abrir `http://localhost:5173`. Usar el mismo origen durante toda la prueba.
4. Registrar un Guardián ficticio, copiar el código y crear un perfil infantil con avatar y PIN temporal. Cerrar la sesión del Guardián.
5. Elegir «Soy CiberHéroe», introducir el código y seleccionar el perfil. Confirmar que aparece el avatar del Guardián y que el PIN digitado se borra al volver a elegir perfil.
6. Introducir el PIN temporal. Verificar que el cambio es obligatorio. Establecer un PIN distinto, comprobar que aparecen las aventuras y recargar `/#child-access` para restaurar la sesión.
7. Cerrar sesión y volver a `/#child-access`. Debe volver al formulario. Probar también una familia sin perfiles y un código inexistente. Para cuotas y aislamiento, usar las suites automatizadas con MongoDB temporal.
