# CIB-21 · Búsqueda familiar

El frontend envía `POST /api/child/family/lookup` al mismo origen con un cuerpo
JSON `{ "familyCode": "EQUIPO" }`. El campo público acordado es `avatarId`. Los demás puntos marcados como provisionales siguen pendientes de confirmación.

| Caso | Interpretación provisional del cliente |
| --- | --- |
| Familia con perfiles | HTTP 2xx con `{ "profiles": [{ "id": "kid-1", "nickname": "Luna", "avatarId": "tortuga-01" }] }`. El ID debe ser una cadena no vacía o un entero seguro y ser único. El apodo debe ser una cadena no vacía. `avatarId` es un identificador de texto opcional. El cliente resuelve los identificadores predefinidos localmente. `tortuga-01` muestra 🐢 y los valores ausentes o desconocidos muestran 🦸. |
| Familia sin perfiles | HTTP 2xx con `{ "profiles": [] }`. |
| Código inexistente | Propuesta: HTTP 404 con `{ "code": "FAMILY_NOT_FOUND" }`. Un 404 genérico de Express también aparece cuando la ruta falta, así que no se interpreta como familia inexistente. |
| Error del servicio | HTTP 5xx u otro estado de error sin significado acordado para CIB-21. |
| Error de conexión | Fallo de la petición o interrupción al leer el cuerpo. |
| Respuesta malformada | JSON ilegible en una respuesta de búsqueda o estructura de perfiles inválida. Si falla un perfil, se rechaza la lista completa. |

Confirmar con backend los estados HTTP exactos, el discriminador de familia
inexistente, el formato y la normalización del código familiar, los tipos de ID
y el catálogo de `avatarId`, y si se necesita distinguir otros estados, como HTTP 400 o 429.
Los datos del ejemplo son ficticios. La selección infantil reconoce los IDs
`zorro`, `gati`, `can`, `cone`, `pingui`, `buho`, `mapache`, `koala`
y `leon` de CIB-20 mediante emojis fijos provisionales. También conserva
`tortuga-01`. Los IDs se usan como claves del catálogo local, nunca como URLs.

Para ejecutar las pruebas con respuestas simuladas:

```bash
npm --prefix frontend test
```

## Backend provisional

Express monta la ruta, pero el arranque habitual no registra un repositorio
real. Para códigos válidos devuelve HTTP 503 con
`FAMILY_LOOKUP_UNAVAILABLE`. Las respuestas de éxito solo se producen cuando
se inyecta un repositorio; las pruebas usan dobles de prueba.

El repositorio implementa `findProfilesByFamilyCode(code)` y devuelve un
arreglo con los perfiles elegibles de esa familia, o `null` si no existe.
Un arreglo vacío significa que existe, pero no tiene perfiles elegibles. La
ruta proyecta únicamente `id`, `nickname` y, si es texto no vacío, `avatarId`. El campo heredado `avatar` se omite. El
repositorio futuro también debe consultar solo los campos necesarios.

Como política provisional, la ruta acepta JSON de hasta 1 KiB y un código de
1 a 64 caracteres ASCII alfanuméricos, guiones o guiones bajos después de
recortar espacios. Pasa el código en mayúsculas al repositorio. Responde 400
para entrada inválida, 413 para un cuerpo demasiado grande, 404 con
`FAMILY_NOT_FOUND` para una familia inexistente, y 500 con
`FAMILY_LOOKUP_FAILED` si falla el repositorio. Los errores usan códigos fijos
y la ruta envía `Cache-Control: no-store`.

Antes de activar datos reales:

- CIB-19 debe confirmar formato, entropía, unicidad, normalización, vigencia y
  tratamiento de códigos deshabilitados. Una respuesta distinta para familias
  inexistentes, vacías y con perfiles permite inferir su existencia.
- CIB-20 debe confirmar el vínculo familia-perfil, qué perfiles se consideran
  elegibles y el formato de ID, apodo y el catálogo de `avatarId`. La selección no autentica al
  menor y la verificación del PIN corresponde a CIB-22.
- Aplicar límites de intentos compartidos entre instancias, por origen y con
  un presupuesto global. Acordar cuotas y ventanas con el equipo, devolver
  429 con un mensaje uniforme y `Retry-After`, y considerar intentos
  distribuidos. Solo usar la IP reenviada desde proxies de confianza. Evitar
  guardar códigos en claro o apodos en logs o métricas. Acordar qué estados se
  pueden distinguir después de aplicar estos controles.

## Límite de solicitudes

La ruta consume una solicitud por origen antes de leer el JSON o acceder al
repositorio. En desarrollo usa una ventana fija de 60 segundos y permite 10
solicitudes por ventana. Usa la dirección del socket, agrupa IPv6 por /64
y trata una IPv4 mapeada en IPv6 como la IPv4 correspondiente. Ignora
`X-Forwarded-For` y `Forwarded`. Al superar la cuota responde 429 con
`FAMILY_LOOKUP_RATE_LIMITED` y `Retry-After` en segundos enteros.

El router acepta un almacén mediante la opción `rateLimit.store` (segundo
argumento). Este implementa `increment(key, windowMs)` y devuelve
`{ count, resetAt }`, donde `resetAt` es la fecha de vencimiento en
milisegundos Unix. Todas las instancias deben usar la misma política;
el almacén compartido debe incrementar y fijar la expiración de forma
atómica. Una excepción del almacén, un contador inválido o la falta de
almacén en producción devuelven 503 con `FAMILY_LOOKUP_UNAVAILABLE` antes de
consultar el repositorio.

El almacén en memoria es provisional y **no es suficiente para producción con
varias instancias**. Cada proceso cuenta por separado y un reinicio borra sus
contadores. No se ha configurado un almacén compartido. Detrás de Render, el
socket puede identificar al proxy, por lo que varias personas podrían compartir
la cuota. Antes de activar la búsqueda real, verificar la topología de proxies
y definir una forma confiable de identificar el origen, añadir un presupuesto
global compartido, acotar los tiempos de espera del almacén y ajustar cuotas
para redes escolares. Los contadores no usan códigos familiares ni datos
infantiles como claves.

## Adaptación pendiente con el PR #24

La aplicación sigue usando `/api/child/family/lookup` y el arranque sigue sin
repositorio real. El cliente `selectFamily()` permite probar el contrato de
`/api/child/family/select` de forma aislada. Usa las credenciales del mismo origen,
reconoce el campo de error `error` y aplica la misma proyección de perfiles
públicos. No hay intento automático en la otra ruta. El endpoint del PR #24
crea una sesión de selección, por lo que alternar rutas podría cambiar el
estado de sesión sin que la interfaz lo espere.

Conservar de CIB-21 la presentación con Pipo, el indicador de pasos, el formulario
accesible, las tarjetas con catálogo local y las pruebas de interacción.
`ChildAccessPage` del PR #24 aporta la coordinación de la sesión, la verificación
del PIN, el cambio obligatorio y el cierre. Antes de conectar la interfaz,
acordar cuál pantalla gestiona el estado, el formato de ocho caracteres, los
errores, el uso de `mustChangePin` tras autenticación y el comportamiento al
cambiar de familia. Coordinar CIB-20, CIB-22 y CIB-32. El alcance de CIB-33 queda
por confirmar.

Usar una sola búsqueda real y un límite compartido para los intentos de
selección antes del PIN. Mantener el control de origen y evitar almacenar
códigos familiares o datos infantiles en logs. Probar el cambio de familia y
la invalidez de una selección de otra familia antes de activar el flujo.
