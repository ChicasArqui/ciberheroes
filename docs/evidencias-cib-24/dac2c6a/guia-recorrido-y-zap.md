# CIB-24 · Guía de cierre en Dev

Usa `https://miapp-dev-0pav.onrender.com`. SHA evaluado `dac2c6a37995b0168e7d7ce399023b85bc9c4daf`, [workflow #406](https://github.com/ChicasArqui/ciberheroes/actions/runs/47099805703).

## Preparar la sesión

1. Solicita al equipo las credenciales de las familias de prueba por su canal privado. Usa exclusivamente los perfiles ficticios autorizados y guarda evidencia sanitizada.
2. En Chrome o Edge, abre dos perfiles o ventanas aisladas, uno para cada familia. Separa las sesiones de Guardián y CiberHéroe. En DevTools → Network activa Preserve log y filtra por Fetch/XHR. Para evidencia exporta capturas con método, ruta, HTTP y código de error. Mantén ocultos Payload, Cookies y los valores sensibles de Response.
3. Antes de empezar y al finalizar, ejecuta el control de SHA de abajo. Si cambia el commit, vincula las evidencias a cada ejecución y repite los casos afectados sobre el SHA que se vaya a aceptar.

## Guardián

1. Abre `/#guardian-login`, entra con Guardián A y anota `POST /api/auth/login → 200`. Comprueba `GET /api/guardian/family → 200` y `GET /api/guardian/profiles → 200`. Deben aparecer Cometa y Nube. Captura el panel con código y correo cubiertos.
2. Recarga y revisa el listado. En la ventana de Guardián B entra y verifica que solo aparezca Faro. Guarda una captura del listado sin código familiar. El intento controlado de edición entre las dos familias ficticias quedó registrado en `api-complemento.json`.
3. Cierra sesión desde el panel. Conserva una captura de la pantalla de acceso después de salir, con las solicitudes `POST /api/auth/logout → 200` y, si consultas nuevamente la familia sin sesión, `GET /api/guardian/family → 401 AUTHENTICATION_REQUIRED`.
4. Para evidenciar también el alta desde la UI, si el equipo necesita esa captura abre “Crear perfil” con el Guardián de prueba y usa un alias exclusivamente ficticio. Oculta el PIN temporal autogenerado antes de capturar el resultado. El alta de los tres perfiles actuales ya está acreditada vía API, por lo que no necesitas crear más para las demás pruebas.

## CiberHéroe

1. Abre `/#child-access` en una ventana sin sesión y usa el código de la familia A. `POST /api/child/family/select → 200`. Selecciona **Nube**, que conserva el PIN temporal. Guarda una captura de selección con el código fuera del cuadro.
2. Introduce el PIN temporal. `POST /api/child/login → 200 PIN_CHANGE_REQUIRED`. Captura “Crea tu PIN personal” con los campos vacíos. Recarga en ese punto y confirma que sigue ahí y que `GET /api/child/session → 200` indica `mustChangePin: true`. El caso de lecciones bloqueadas ya está acreditado como `403 PIN_CHANGE_REQUIRED`.
3. Prueba el desacuerdo entre ambos campos en la interfaz y registra el mensaje accesible. Completa el cambio usando el PIN definitivo de Nube del archivo privado. `POST /api/child/change-pin` o `/api/child/pin/change → 200 PIN_CHANGED`. Captura “¡Acceso confirmado!” con el alias.
4. Entra a aventuras. `GET /api/lecciones → 200`. Recarga y confirma que conserva el perfil con `GET /api/child/session → 200`. Sal y comprueba `POST /api/child/logout → 200` y sesión infantil `401` al volver a consultar. En la ventana separada repite el acceso con Faro y su PIN definitivo. En la sesión de Cometa/Faro usa los PIN definitivos que ya se confirmaron en la ejecución API.

## Accesibilidad

En DevTools alterna `390×844` y `1440×900`. Repite teclado con Tab, Mayús+Tab y Enter desde el principio de cada formulario hasta la confirmación. Verifica foco visible, orden lógico, lectura del error con Narrador de Windows o NVDA, zoom al 200 %, etiquetas y estabilidad del diseño. Captura el error con el foco visible y la confirmación en ambos tamaños. Los cuatro PNG públicos existentes acreditan el primer foco y el ancho observado en las pantallas de entrada.

## OWASP ZAP pasivo

1. En Windows instala ZAP Desktop desde la [página oficial](https://www.zaproxy.org/download/). Comprueba `java -version`; el instalador de Windows requiere Java 17 o superior. Si tienes winget, el comando publicado por ZAP es `winget install --id=ZAP.ZAP -e`. Comprueba los checksums oficiales si descargas el instalador.
2. Abre una sesión temporal en ZAP, elige **Safe Mode** y crea un contexto cuya expresión de inclusión sea `^https://miapp-dev-0pav\.onrender\.com/.*$`. Activa **Passive Scanner → Only scan messages in scope**. [Opciones pasivas](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/options/scanner/)
3. Abre **Quick Start → Manual Explore** para la URL Dev. Recorre manualmente las pantallas y pasa por inicio, panel, código familiar, confirmación, lecciones y cierre. Usa Cometa o Faro para una sesión infantil plena. Si Nube todavía tiene PIN temporal, úsalo para registrar el estado restringido. Deja terminar la cola pasiva. [Manual Explore](https://www.zaproxy.org/docs/desktop/addons/quick-start/)
4. Exporta a `zap/` un resumen con URL de alcance, versión de ZAP, reglas, alertas, severidad y confianza. Quita credenciales, códigos, cookies, tokens y cuerpos con datos de sesión. Adjunta una captura de la cola en cero y del contexto Dev. Evita guardar la sesión cruda del proxy en la carpeta de evidencias.
5. Por alerta registra: regla, ruta, severidad, evidencia mínima, impacto observado, disposición y comprobación posterior. Una alerta no observada durante este recorrido queda fuera de la cobertura del análisis pasivo.

## Control posterior del mismo SHA

```powershell
$health = Invoke-RestMethod 'https://miapp-dev-0pav.onrender.com/health' -MaximumRedirection 0
$health | Select-Object status,server,database,commit
if ($health.commit -ne 'dac2c6a37995b0168e7d7ce399023b85bc9c4daf') {
    throw 'Dev cambió de SHA: registra la evidencia por separado.'
}
```

Adjunta el resultado con hora en `capturas/` o en el informe. Usa estados PASS, FAIL, PENDING o BLOCKED. Mantén la promoción pendiente hasta revisar el recorrido manual y el informe ZAP.
