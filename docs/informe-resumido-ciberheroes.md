# Informe resumido de CiberHéroes

Este documento resume el contenido de los archivos versionados del repositorio. Los archivos de dependencias y recursos binarios se describen por su función, no por cada dato interno. Los archivos locales ignorados por Git, como `backend/.env`, no se incluyen.

## Resumen del proyecto

CiberHéroes es una aplicación educativa para enseñar seguridad digital a niños y niñas mediante una interfaz gamificada. El repositorio contiene una aplicación React, una API Express con MongoDB, autenticación de Guardianes, administración familiar de perfiles infantiles y dos lecciones protegidas por sesión infantil.

El acceso de CiberHéroe desde la interfaz aún no está conectado al flujo de aprendizaje. Las lecciones actuales son estáticas, están en memoria y no guardan progreso ni XP.

## Raíz, ejecución y documentación

| Archivo | Resumen |
|---|---|
| [README.md](../README.md) | Presenta el propósito educativo, el stack, la instalación local, pruebas y despliegues. |
| [package.json](../package.json) | Define scripts de inicio, pruebas, cobertura, MongoDB y lint; fija el umbral global de cobertura. |
| [package-lock.json](../package-lock.json) | Bloquea las versiones de las dependencias de la raíz. |
| [server.js](../server.js) | Inicia el servidor exportado por el backend. |
| [app.js](../app.js) | Punto de entrada de la aplicación Express desde la raíz. |
| [Dockerfile](../Dockerfile) | Construye el frontend y luego la imagen de producción del backend. |
| [compose.mongo.yml](../compose.mongo.yml) | Levanta MongoDB local como replica set para desarrollo y pruebas. |
| [.dockerignore](../.dockerignore) | Excluye archivos del contexto de construcción Docker. |
| [.gitignore](../.gitignore) | Excluye archivos locales, dependencias, builds y otros elementos que no deben versionarse. |
| [.eslintrc.json](../.eslintrc.json) | Configura reglas de lint para el proyecto raíz. |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) | Automatiza instalación, auditorías, pruebas, lint, build, Docker y despliegues. |
| [scripts/test-mongo.cjs](../scripts/test-mongo.cjs) | Ejecuta Jest con MongoDB local y variables de prueba. |
| [scripts/verify-deployment.cjs](../scripts/verify-deployment.cjs) | Comprueba frontend, API, salud, commit esperado y conexión a MongoDB. |
| [tests/test_app.js](../tests/test_app.js) | Verifica que Express entregue el frontend y responda a rutas API inexistentes. |
| [docs/cib-27-persistence.md](cib-27-persistence.md) | Documenta una prueba controlada de escritura, lectura y limpieza en MongoDB. |
| [docs/seguridad-acceso.md](seguridad-acceso.md) | Describe los límites de autenticación, Turnstile, sesiones y criterios de validación. |
| [frontend/README.md](../frontend/README.md) | Explica desarrollo, build, sistema visual e integración del frontend. |

## Backend

### Configuración y servidor

| Archivo | Resumen |
|---|---|
| [backend/package.json](../backend/package.json) | Dependencias y comandos para iniciar, desarrollar y probar el backend. |
| [backend/package-lock.json](../backend/package-lock.json) | Versiones bloqueadas de las dependencias del backend. |
| [backend/.env.example](../backend/.env.example) | Plantilla de MongoDB, sesión, PIN temporal y Turnstile; no contiene credenciales reales. |
| [backend/scripts/check-persistence.js](../backend/scripts/check-persistence.js) | Prueba CIB-27 de persistencia real, limitada a una colección temporal y una base esperada. |
| [backend/src/server.js](../backend/src/server.js) | Carga configuración, conecta MongoDB, prepara índices y limitadores, crea sesiones e inicia Express. |
| [backend/src/app.js](../backend/src/app.js) | Registra rutas, middleware de sesión, salud, estáticos y manejo de errores. |
| [backend/src/config/database.js](../backend/src/config/database.js) | Conecta MongoDB y expone el estado de conexión. |
| [backend/src/config/session.js](../backend/src/config/session.js) | Configura sesiones MongoDB y cookies `HttpOnly`, `SameSite` y `Secure` según el entorno. |
| [backend/src/config/client-ip.js](../backend/src/config/client-ip.js) | Valida y normaliza IP; en Render usa el encabezado confiable de Cloudflare. |
| `backend/src/config/.gitkeep` | Marcador de una carpeta de configuración. |
| `backend/src/middleware/.gitkeep` | Marcador de una carpeta de middleware general. |

### Autenticación del Guardián

| Archivo | Resumen |
|---|---|
| [auth.service.js](../backend/src/modules/auth/auth.service.js) | Registra Guardianes junto con una familia y autentica usando correo normalizado y hash. |
| [auth.controller.js](../backend/src/modules/auth/auth.controller.js) | Maneja registro, login, logout, sesiones y códigos de error HTTP. |
| [auth.routes.js](../backend/src/modules/auth/auth.routes.js) | Conecta endpoints de autenticación con sus controladores y limitadores. |
| [auth.validation.js](../backend/src/modules/auth/auth.validation.js) | Valida formato de correo y requisitos de contraseña. |
| [password.service.js](../backend/src/modules/auth/password.service.js) | Genera y verifica hashes de contraseñas usando `scrypt`. |
| [guardian.model.js](../backend/src/modules/auth/guardian.model.js) | Define correo, hash privado de contraseña y vínculo a familia. |
| [guardian-auth.middleware.js](../backend/src/modules/auth/guardian-auth.middleware.js) | Exige sesión de Guardián para las rutas protegidas. |
| [auth-indexes.js](../backend/src/modules/auth/auth-indexes.js) | Prepara índices de Guardianes, familias y perfiles infantiles. |
| [auth-rate-limit.js](../backend/src/modules/auth/auth-rate-limit.js) | Limita login y registro, usa claves HMAC y exige Turnstile cuando corresponde. |
| [turnstile.service.js](../backend/src/modules/auth/turnstile.service.js) | Verifica tokens de Cloudflare Turnstile y su contexto. |
| `backend/src/modules/auth/.gitkeep` | Marcador de carpeta. |

### Familias y perfiles infantiles

| Archivo | Resumen |
|---|---|
| [family.model.js](../backend/src/modules/profiles/family.model.js) | Define el modelo y las reglas del código familiar único. |
| [family-code.service.js](../backend/src/modules/profiles/family-code.service.js) | Genera códigos familiares aleatorios de ocho caracteres. |
| [family.service.js](../backend/src/modules/profiles/family.service.js) | Busca el código familiar asociado al Guardián. |
| [family.controller.js](../backend/src/modules/profiles/family.controller.js) | Devuelve el código familiar en la respuesta HTTP. |
| [guardian.routes.js](../backend/src/modules/profiles/guardian.routes.js) | Protege endpoints del Guardián para familia y CRUD de perfiles. |
| [child-profile.constants.js](../backend/src/modules/profiles/child-profile.constants.js) | Define los nueve identificadores de avatar permitidos. |
| [child-profile.model.js](../backend/src/modules/profiles/child-profile.model.js) | Define perfil, hash del PIN, caducidad, versiones de autenticación y unicidad de PIN temporal activo por familia. |
| [child-profile.service.js](../backend/src/modules/profiles/child-profile.service.js) | Lista, crea, actualiza y elimina perfiles; valida y reserva PIN temporales con caducidad y control de concurrencia. |
| [child-profile.controller.js](../backend/src/modules/profiles/child-profile.controller.js) | Convierte operaciones de perfil y errores del servicio en respuestas HTTP. |
| [child-auth.service.js](../backend/src/modules/profiles/child-auth.service.js) | Autentica PIN, rechaza PIN temporales vencidos y cambia a PIN definitivo con controles de versión. |
| [child-auth.controller.js](../backend/src/modules/profiles/child-auth.controller.js) | Atiende login, cambio de PIN y logout; crea o invalida la sesión infantil. |
| [child-auth.middleware.js](../backend/src/modules/profiles/child-auth.middleware.js) | Comprueba que la sesión corresponde a un perfil vigente y restringe aprendizaje hasta completar el cambio de PIN. |
| [child-auth.routes.js](../backend/src/modules/profiles/child-auth.routes.js) | Conecta login, logout y cambio de PIN infantil. |
| [child-auth-rate-limit.js](../backend/src/modules/profiles/child-auth-rate-limit.js) | Aplica límites de intentos por perfil e IP con claves protegidas. |
| `backend/src/modules/profiles/.gitkeep` | Marcador de carpeta. |

### Aprendizaje y gamificación

| Archivo | Resumen |
|---|---|
| [learning.service.js](../backend/src/modules/learning/learning.service.js) | Contiene dos lecciones en memoria y evalúa respuestas; no persiste progreso ni asigna XP. |
| [learning.routes.js](../backend/src/modules/learning/learning.routes.js) | Publica el listado, detalle y respuesta de lecciones, protegidos por sesión infantil completa. |
| `backend/src/modules/learning/.gitkeep` | Marcador de carpeta. |
| `backend/src/modules/gamification/.gitkeep` | Marcador: aún no hay implementación de gamificación en este módulo. |

### Pruebas del backend

| Archivo | Resumen |
|---|---|
| [auth-login.test.js](../backend/tests/auth-login.test.js) | Login HTTP válido, credenciales incorrectas y datos inválidos. |
| [auth-logout.test.js](../backend/tests/auth-logout.test.js) | Cierre de sesión del Guardián. |
| [auth-register.test.js](../backend/tests/auth-register.test.js) | Registro, validación y errores de cuenta. |
| [auth-service.test.js](../backend/tests/auth-service.test.js) | Lógica de registro y autenticación de Guardianes. |
| [auth-validation.test.js](../backend/tests/auth-validation.test.js) | Reglas de correo y contraseña. |
| [password-service.test.js](../backend/tests/password-service.test.js) | Hash y verificación de contraseñas. |
| [auth-rate-limit.test.js](../backend/tests/auth-rate-limit.test.js) | Límites de login/registro, normalización de IP y correo, reservas y Turnstile. |
| [turnstile-service.test.js](../backend/tests/turnstile-service.test.js) | Verificación de tokens, host, acción y fallos del proveedor. |
| [auth-persistence.integration.test.js](../backend/tests/auth-persistence.integration.test.js) | Persistencia real de cuentas, familias, sesiones, índices y contadores. |
| [child-auth.service.test.js](../backend/tests/child-auth.service.test.js) | Autenticación infantil, vencimiento de PIN temporal y cambio a PIN definitivo. |
| [child-auth.controller.test.js](../backend/tests/child-auth.controller.test.js) | Respuestas de login, cambio de PIN, logout y manejo de sesiones. |
| [child-auth.middleware.test.js](../backend/tests/child-auth.middleware.test.js) | Sesión infantil, vigencia de perfil, revocación y requisitos para aprender. |
| [child-auth-rate-limit.test.js](../backend/tests/child-auth-rate-limit.test.js) | Políticas y comportamiento del limitador infantil. |
| [child-auth.integration.test.js](../backend/tests/child-auth.integration.test.js) | Integración de perfiles, expiración, sesiones, PIN duplicados y aislamiento familiar. |
| [child-profile-service.test.js](../backend/tests/child-profile-service.test.js) | Operaciones de perfiles, confirmación y unicidad de PIN, edición, restablecimiento y aislamiento. |
| [child-profile-controller.test.js](../backend/tests/child-profile-controller.test.js) | Respuestas HTTP de perfiles y errores de validación. |
| [child-profile-model.test.js](../backend/tests/child-profile-model.test.js) | Validación de esquema, avatares e índices de PIN temporal. |
| [family-controller.test.js](../backend/tests/family-controller.test.js) | Respuesta del endpoint de familia. |
| [guardian-family.test.js](../backend/tests/guardian-family.test.js) | Generación y consulta del código familiar. |
| [guardian-family-auth.test.js](../backend/tests/guardian-family-auth.test.js) | Acceso al endpoint familiar con y sin sesión. |
| [learning.test.js](../backend/tests/learning.test.js) | Autorización, contenido y validación de respuestas de aprendizaje. |
| [health.test.js](../backend/tests/health.test.js) | Estado del servidor, estado de MongoDB y rutas inexistentes. |
| [persistence-check.test.js](../backend/tests/persistence-check.test.js) | Pruebas simuladas de la comprobación CIB-27. |
| [request-errors.test.js](../backend/tests/request-errors.test.js) | Errores de JSON inválido y solicitudes demasiado grandes. |
| [session-config.test.js](../backend/tests/session-config.test.js) | Configuración y opciones de sesión/cookie. |
| `backend/tests/.gitkeep` | Marcador de carpeta. |

## Frontend

### Configuración y entrada

| Archivo | Resumen |
|---|---|
| [frontend/package.json](../frontend/package.json) | Dependencias React/Vite y scripts de desarrollo, build, lint y Vitest. |
| [frontend/package-lock.json](../frontend/package-lock.json) | Versiones bloqueadas de las dependencias del frontend. |
| [frontend/index.html](../frontend/index.html) | Documento HTML en español, metadatos, favicon y raíz React. |
| [vite.config.js](../frontend/vite.config.js) | Configura Vite y el proxy local de `/api` y `/health`. |
| [vitest.config.mjs](../frontend/vitest.config.mjs) | Ejecuta pruebas en jsdom. |
| [eslint.config.js](../frontend/eslint.config.js) | Reglas ESLint para JavaScript, React y hooks. |
| [main.jsx](../frontend/src/main.jsx) | Monta React y carga los estilos globales. |

### Aplicación y pantallas

| Archivo | Resumen |
|---|---|
| [App.jsx](../frontend/src/App.jsx) | Navega entre pantallas usando el hash, muestra estado API/MongoDB y conecta las pantallas del Guardián. |
| [WelcomePage.jsx](../frontend/src/pages/WelcomePage.jsx) | Pantalla de bienvenida y entrada a la experiencia o al login. |
| [RoleSelectionPage.jsx](../frontend/src/pages/RoleSelectionPage.jsx) | Permite elegir rol de CiberHéroe o Guardián. |
| [GuardianLoginPage.jsx](../frontend/src/pages/GuardianLoginPage.jsx) | Formulario de login del Guardián, mensajes de error y comprobación Turnstile. |
| [GuardianRegisterPage.jsx](../frontend/src/pages/GuardianRegisterPage.jsx) | Registro, validación de contraseña, recuperación de sesión y código familiar. |
| [GuardianRegisterPage.css](../frontend/src/pages/GuardianRegisterPage.css) | Estilos de formularios de acceso y registro del Guardián. |
| [GuardianSpacePage.jsx](../frontend/src/pages/GuardianSpacePage.jsx) | Panel para administrar perfiles, avatares y PIN temporales; muestra y copia el código familiar. |
| [GuardianSpacePage.css](../frontend/src/pages/GuardianSpacePage.css) | Estilos responsive del panel del Guardián y sus formularios. |
| [guardian-session.test.jsx](../frontend/src/pages/guardian-session.test.jsx) | Pruebas de sesión, registro/login, código familiar y creación de perfil. |

### Componentes, servicios y estilos

| Archivo | Resumen |
|---|---|
| [api.js](../frontend/src/services/api.js) | Cliente HTTP para salud, autenticación, familia, perfiles y PIN infantil. |
| [useGuardianSession.js](../frontend/src/hooks/useGuardianSession.js) | Recupera y mantiene el estado de sesión y código familiar. |
| [Brand.jsx](../frontend/src/components/Brand.jsx) | Marca enlazada al inicio. |
| [Header.jsx](../frontend/src/components/Header.jsx) | Navegación superior y acceso al login. |
| [PipoScene.jsx](../frontend/src/components/PipoScene.jsx) | Ilustración de Pipo y mensajes adaptados a la pantalla actual. |
| [RoleCard.jsx](../frontend/src/components/RoleCard.jsx) | Tarjeta reutilizable de selección de rol. |
| [FamilyCodeDisplay.jsx](../frontend/src/components/FamilyCodeDisplay.jsx) | Presenta y copia el código familiar con aviso de privacidad. |
| [FamilyCodeDisplay.css](../frontend/src/components/FamilyCodeDisplay.css) | Diseño responsive del código familiar. |
| [SecurityChallenge.jsx](../frontend/src/components/SecurityChallenge.jsx) | Carga y administra el widget de Turnstile en el navegador. |
| [global.css](../frontend/src/styles/global.css) | Sistema visual global, tipografía, colores, componentes generales y responsive. |
| [App.css](../frontend/src/App.css) | Estilos de la interfaz anterior del juego. |
| [index.css](../frontend/src/index.css) | Nota que los estilos globales se definen en `App.css`. |
| `frontend/src/assets/hero.png`, `react.svg`, `vite.svg` | Imágenes y recursos de apoyo/plantilla. |
| `frontend/src/components/.gitkeep`, `frontend/src/features/.gitkeep`, `frontend/src/pages/.gitkeep`, `frontend/src/services/.gitkeep` | Marcadores de carpetas. |

### Recursos públicos

| Archivo o grupo | Resumen |
|---|---|
| [README de avatares](../frontend/public/assets/avatars/README.txt) | Documenta los identificadores y uso de las ilustraciones de avatar. |
| `frontend/public/assets/avatars/{buho,conejo,gato,koala,leon,mapache,perro,pinguino,zorro}.png` | Nueve ilustraciones para perfiles infantiles. |
| [pipo-bienvenida.png](../frontend/public/assets/pipo-bienvenida.png) y [pipo-saludo.png](../frontend/public/assets/pipo-saludo.png) | Ilustraciones del personaje Pipo. |
| [favicon.svg](../frontend/public/favicon.svg) y [icons.svg](../frontend/public/icons.svg) | Icono del sitio y recursos gráficos SVG. |

## Observaciones de alcance y seguridad

- El módulo `gamification` solo tiene un marcador de carpeta; la API de aprendizaje entrega `xpEarned: 0` y no persiste resultados.
- La selección del rol infantil está en la interfaz, pero el flujo frontend de login y aprendizaje infantil todavía no está conectado.
- El archivo local `backend/.env` no se incluye en el repositorio. Su secreto de sesión se compartió anteriormente: debe rotarse y no debe copiarse a documentación, capturas ni commits.
- Los directorios de cobertura, dependencias instaladas y builds generados no se incluyen en este inventario de archivos versionados.
