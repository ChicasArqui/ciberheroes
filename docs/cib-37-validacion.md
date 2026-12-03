# CIB-37 · Validación de los veinte niveles

[Criterios de CIB-37](https://linear.app/ciberheroes/issue/CIB-37/us05-publicar-cuatro-modulos-de-cinco-niveles-con-progresion)

## Origen de la evidencia

- **Histórica.** Sobre `41cb698` con el diff local anterior de CIB-37 se aprobaron 446 pruebas de backend en 40 suites y 94 pruebas de frontend en 5 archivos. El [PR #33](https://github.com/ChicasArqui/ciberheroes/pull/33) incorporó `us05-v2`. [Auditoría de CIB-35](cib-35-auditoria-pr33.md)
- **Candidato histórico local de us05-v2.** `feature/cib37-catalogo` sobre `a0c39745f4b8d296f7cceada8bcd18aed85f808a`, con [CIB-36 integrado por el PR #32](https://github.com/ChicasArqui/ciberheroes/pull/32) en `6b44a4e`. Pruebas con Node 24 y un replica set MongoDB 7.0.14 descartable en loopback. Los resultados históricos de us05-v2 están vinculados al commit 1c9d25d de esta rama.
- **Dev.** El 3 de diciembre de 2026, a las 14:28:48 de Lima, `/health` devolvió HTTP 200 con `a0c39745f4b8d296f7cceada8bcd18aed85f808a`, MongoDB conectado y catálogo publicado. El [workflow #444](https://github.com/ChicasArqui/ciberheroes/actions/runs/47181534476) pasó para esa base. El despliegue todavía carecía del cambio de CIB-37 y el recorrido de aceptación en Dev sigue pendiente. [Salud de Dev](https://miapp-dev-0pav.onrender.com/health)

## Revisión de Heidi y publicación de us05-v3

La revisión cruzada de Heidi sobre `us05-v2` identificó seis ajustes. Se aplicaron exclusivamente a la redacción de esas preguntas en `us05-v3`. Se conservan las cuatro secuencias, los IDs de módulo, nivel, pregunta y opción, las claves, los premios, los escudos y los prerrequisitos. El archivo histórico de `us05-v2` conserva su mismo contenido. [Revisión de Heidi en el PR #37](https://github.com/ChicasArqui/ciberheroes/pull/37#issuecomment-7392647254) · [Catálogo us05-v3](../backend/src/modules/learning/learning-catalog.us05-v3.json)

| Pregunta | Corrección |
| --- | --- |
| `desconocidos-pregunta-2` | El avatar propone una conversación neutral sobre el juego para que la respuesta y las pistas correspondan a la escena. |
| `contrasenas-unicas-pregunta-1` | Tras el acceso a una cuenta, se indica cambiar con ayuda adulta su contraseña y las de todas las cuentas donde se reutilizó. |
| `ubicacion-privada-pregunta-2` | La escena distingue la ubicación real del dispositivo de la posición del personaje. |
| `enlaces-falsos-pregunta-2` | Se muestran el texto del enlace y la dirección que aparece con dos dominios reservados `.example` en texto inerte. |
| `sitios-falsos-pregunta-2` | Se muestran las direcciones del juego y de la copia, con letras extra distinguibles, como texto inerte. |
| `detectar-reportar-phishing-pregunta-3` | La escena plantea que se tocó el enlace y se abrió una página. La respuesta indica cerrarla, evitar introducir datos y avisar a una persona adulta. |

El seed local y el publicador de Render Dev comparten la misma versión. El identificador `us05-v3` estaba libre en el historial Git consultado y en el replica set descartable usado para comprobar el seed. No se consultaron bases remotas. Si el identificador ya contiene datos distintos, el publicador rechaza la publicación. La prueba conserva el intento de `us05-v2` con su versión y la escena original, mantiene el catálogo anterior y confirma que las consultas nuevas usan `us05-v3`.

La prueba de **Siguiente nivel** abre un repaso nuevo cuando el siguiente nivel, incluso de otro módulo, ya está en `COMPLETED`. El recorrido por API sigue comprobando que repetir un nivel aprobado no duplica XP ni gemas.

## Validaciones históricas de us05-v2

- **Catálogo.** Se conservó el contenido y los IDs de `us05-v2`. El JSON coincide con el original de `41cb698` y con el de la base integrada. La validación confirma cuatro módulos de cinco niveles, 60 preguntas, orden y referencias, y rechaza el ciclo, la opción correcta inexistente y la URL activa probados. Los tres niveles de referencia conservan escudos y recompensas. Los otros 17 tienen 2 escudos, 50 XP y 20 gemas.
- **Recorrido por API.** Se abrió cada nivel con el mismo perfil ficticio, se rechazó el siguiente con `409 LEVEL_LOCKED`, se descontó un escudo tras una respuesta incorrecta y se reabrió el mismo intento. La consulta del último intento devolvió la misma versión, revisión, escudos y retroalimentación. Cada pregunta se comparó con la proyección pública sin clave, retroalimentación previa de las opciones ni premios. Tras los tres aciertos por nivel, se comprobó el resultado, el primer premio, el saldo de `GET /api/child/me/progress` y el mapa actualizado con el siguiente nivel disponible. Una sesión nueva recuperó el saldo y los veinte niveles completados.
- **Premios y versiones.** El recorrido acumula 1.075 XP y 440 gemas. El caso de integración simula un consumo de 5 gemas en la base de pruebas para comprobar que la recarga conserva el saldo de 435 gemas; comprueba también que repetir un nivel aprobado concede 0 XP y 0 gemas. La prueba histórica usó un catálogo posterior simulado para comprobar que se conserva el intento activo de `us05-v2`, su versión y el avance. Dos ejecuciones del seed conservaron un solo documento, su contenido y su fecha.
- **Motor común y CIB-36.** En la pantalla de victoria, **Siguiente nivel** abre el nivel inmediato aunque pertenezca a otro módulo, cuando el mapa confirmado lo declara disponible. Se comprobó su ausencia cuando el siguiente está bloqueado y al final del catálogo. [Prueba de Siguiente nivel](../frontend/src/pages/ChildLearningSpace.test.jsx#L425). Se ejecutaron también las pruebas existentes para recuperar el último intento, salir y reabrir con una respuesta pendiente, reenviar el mismo `requestId` y recuperar saldo y desbloqueos de servidor. [Prueba de reintento](../frontend/src/pages/ChildLearningSpace.test.jsx#L286).

## Revisión pedagógica para 8 a 13 años

Se hizo una revisión individual del catálogo. Cada módulo tiene 15 preguntas con una opción correcta identificada, escenas ficticias, pistas y retroalimentación. Se confirmó que la interfaz muestra `addressText` como texto y que el contenido revisado no contiene marcas de HTML activo ni URLs HTTP. La revisión cruzada de Heidi se registró sobre us05-v2. Queda comprobar su conformidad con los seis ajustes de us05-v3.

| Módulo | Qué debe confirmar la revisión cruzada |
| --- | --- |
| Contacto seguro | Distinguir conversación general del juego de compartir datos privados. Confirmar que pedir ayuda sea una opción clara y sin culpabilizar. |
| Contraseñas | Confirmar la comprensión de «verificación en dos pasos» a los 8 años y que ninguna consigna pida escribir una contraseña o código real. |
| Privacidad | Confirmar que «permisos», «ubicación en vivo» y «huella digital» sean comprensibles a partir del contexto y las pistas. |
| Phishing | Revisar si la repetición de escenas de enlaces o sitios falsos refuerza la habilidad o reduce variedad. Confirmar que siempre haya una acción segura y clara. |

La revisión cruzada debe registrar nombre de la revisora, fecha, versión y los IDs de nivel/pregunta de cualquier hallazgo. Las correcciones concretas ya están enumeradas en la revisión de Heidi.

## Ejecución de aceptación en Dev

1. Obtener el SHA completo del despliegue que incluye CIB-37. Consultar `/health` en Dev y guardar el resultado sanitizado. Detener la ejecución si el SHA esperado y servido difieren, si MongoDB está desconectado o si el catálogo aún no está publicado.
2. En un perfil limpio de navegador, registrar un Guardián ficticio, crear un perfil ficticio e iniciar la sesión infantil con el PIN temporal. Cambiarlo. Abrir el mapa, comprobar `catalogVersion: us05-v3` y saldo inicial cero en `GET /api/child/me/progress`.
3. Recorrer las 20 filas en orden. Antes de aprobar cada fila, comprobar que el siguiente nivel está bloqueado si existe. Iniciar por `POST /api/child/learning/attempts` con `levelId`. Enviar una opción incorrecta con `questionId`, `optionId`, un `requestId` nuevo y `expectedRevision` vigente. Verificar la pérdida de un escudo y el feedback. Salir y reabrir. Consultar `GET /api/child/learning/levels/:levelId/attempt` y comparar el intento, la versión, la revisión y el feedback.
4. Responder correctamente las tres preguntas de la fila. Verificar `PASSED`, el premio esperado y el saldo confirmado en `/api/child/me/progress`. Recargar el mapa, verificar la fila completada y el siguiente nivel disponible. Registrar las tres transiciones de módulo y que al final desaparece **Siguiente nivel**. Guardar por fila HTTP, revisión, versión, premio y estado, con identificadores de cuenta y credenciales ocultos.
5. Repetir un nivel aprobado desde **Jugar otra vez**, con un intento nuevo. Confirmar premio cero y saldo intacto. Salir y volver a entrar con el mismo perfil y comprobar el saldo. Consultar `/health` al terminar. Si el SHA cambió, conservar el registro y repetir la ejecución sobre un único SHA.

## Matriz de veinte niveles

La matriz corresponde a `us05-v3` en la rama `feature/cib37-catalogo`, sobre `dcc7223` con los cambios locales de la revisión. Los premios observados provienen de las aserciones por nivel del recorrido API. La recarga comprende el último intento activo y terminal, el mapa y el saldo confirmado. La sesión nueva recupera el progreso al final del recorrido.

| Módulo | Nivel | Prerrequisito | Resultado local | XP/gemas esperados | XP/gemas observados | Recarga y persistencia local | Evidencia | Versión | SHA base local | Dev |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Contacto seguro | `desconocidos` | Inicial | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contacto seguro | `regalos` | `desconocidos` | PASS | 75/35 | 75/35 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contacto seguro | `chats-seguros` | `regalos` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contacto seguro | `solicitudes-amistad` | `chats-seguros` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contacto seguro | `pedir-ayuda` | `solicitudes-amistad` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contraseñas | `contrasenas` | `pedir-ayuda` | PASS | 100/45 | 100/45 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contraseñas | `contrasenas-fuertes` | `contrasenas` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contraseñas | `contrasenas-unicas` | `contrasenas-fuertes` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contraseñas | `verificacion-dos-pasos` | `contrasenas-unicas` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Contraseñas | `proteccion-credenciales` | `verificacion-dos-pasos` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Privacidad | `datos-personales` | `proteccion-credenciales` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Privacidad | `ubicacion-privada` | `datos-personales` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Privacidad | `fotos-seguras` | `ubicacion-privada` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Privacidad | `permisos-aplicaciones` | `fotos-seguras` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Privacidad | `huella-digital` | `permisos-aplicaciones` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Phishing | `mensajes-sospechosos` | `huella-digital` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Phishing | `enlaces-falsos` | `mensajes-sospechosos` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Phishing | `sitios-falsos` | `enlaces-falsos` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Phishing | `suplantacion-identidad` | `sitios-falsos` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |
| Phishing | `detectar-reportar-phishing` | `suplantacion-identidad` | PASS | 50/20 | 50/20 | Intento, mapa y saldo confirmados | [API](../backend/tests/child-auth.integration.test.js#L910) | `us05-v3` | `dcc7223` + diff | PENDIENTE |

## Comandos y resultados históricos de us05-v2

- Backend con Jest (`--coverage --ci --runInBand`) y MongoDB replica set local. 447 pruebas aprobadas en 40 suites. Cobertura de 93,70 % de sentencias, 86,74 % de ramas, 98,88 % de funciones y 94,53 % de líneas. El runner devolvió código 0. Al detener MongoDB temporal, el cliente del runner imprimió ECONNRESET después de finalizar las suites.
- Recorrido enfocado. Jest con replica set local, `--runTestsByPath backend/tests/child-auth.integration.test.js -t "publica el catálogo completo"`. Pasó el caso que recorre las 20 filas.
- `npm.cmd --prefix frontend test -- --reporter=dot --maxWorkers=1`. 97 pruebas aprobadas en 5 archivos. La primera ejecución en paralelo agotó el tiempo de una prueba existente de carga y catálogo vacío. La repetición en serie pasó con el tiempo límite habitual.
- `npm.cmd run lint`, `npm.cmd --prefix frontend run lint`, `npm.cmd --prefix frontend run build` y `git diff --check`. Aprobados.
- `node backend/scripts/seed-learning-map.cjs` dos veces con una base de pruebas aislada. La primera publicó `us05-v2`; la segunda dejó un solo documento, con el contenido y la fecha de publicación intactos.

En este equipo, el puerto predeterminado estaba ocupado. Las suites de backend usaron los mismos parámetros de Jest y las mismas variables que `npm.cmd run test:mongo`, con `MONGODB_URI` y `CHILD_AUTH_MONGODB_URI` apuntando exclusivamente a un replica set descartable en otro puerto de loopback.

SHA-256 del diff de código y pruebas: **1e49170b27bc4298fd62bf0084bd5f22aa956745aa74948d9804b2b5c9ed39d7**. Objeto Git del catálogo: **202aca8bdf950ea6d2e73d9fced2e9348654e78d**.

## Validación de us05-v3

- Backend con MongoDB replica set local: 448 pruebas en 40 suites, 86,74 % de cobertura de ramas.

- Las tres pruebas enfocadas de catálogo, publicación y recorrido API pasaron en MongoDB replica set local. La matriz registra los 20 niveles.
- Frontend: 98 pruebas en 5 archivos, incluida la navegación a un nivel COMPLETED. Lint de backend y frontend, build y git diff --check aprobados.
- Seed en un replica set aislado con us05-v2 existente: us05-v3 publicado y ya publicado. La versión histórica y los dos documentos conservaron su contenido y fecha.

### Integración local con CIB-38

Base de main: `1ac8c3e` ([PR #36](https://github.com/ChicasArqui/ciberheroes/pull/36)). El validador del catálogo conserva las referencias exigidas por Trofeos y el publicador carga `us05-v3`. La Sala de Trofeos y su API coinciden con main. La pantalla de misiones conserva **Siguiente nivel** para niveles disponibles y el repaso de niveles completados.

Pruebas locales del candidato integrado: 451 pruebas de backend en 41 suites con MongoDB replica set, 111 pruebas de frontend en seis archivos, cuatro pruebas enfocadas de catálogo, progresión y Trofeos, lint y build aprobados. Sigue pendiente ejecutar el recorrido de aceptación sobre un único SHA de Dev y obtener la conformidad pedagógica de Heidi sobre `us05-v3`.
