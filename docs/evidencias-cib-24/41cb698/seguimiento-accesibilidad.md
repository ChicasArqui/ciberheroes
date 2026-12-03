# CIB-24 · Seguimiento de accesibilidad del Guardián

Render Dev · `41cb698ebe4c6022fd93ca225406dae753dc7ffa` · [workflow #411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238). El SHA y el catálogo publicado se confirmaron [al iniciar](health-accesibilidad-antes.json) y [al terminar](health-accesibilidad-despues.json), el 3 de diciembre de 2026.

## Desbordamiento reproducido

1. Abrir el acceso del Guardián en Chrome, iniciar sesión con el perfil ficticio de CIB-24 y esperar el panel y sus fuentes. En DevTools, probar 390×844, 360×800 y 320×700.
2. Medir `document.documentElement.clientWidth` y `scrollWidth`. Comparar los rectángulos de `.cib20-site-header`, `.cib20-dashboard-footer` y `.cib20-dashboard-main` con el área visible. A 390 px, el pie ocupa de −4 a 394 px porque conserva márgenes de −22 px y el contenedor móvil tiene 18 px de relleno. La cabecera ocupa exactamente de 0 a 390 px.
3. Recorrer con Tab. Comprobar foco visible y que el centro de los controles corresponda al control enfocado. A 390 px se verificaron copiar código, crear, editar, renovar, eliminar y cerrar sesión sin bordes fuera del área visible. Eliminar se comprobó por foco y geometría. El exceso de 4 px es visual a 390 y 360 px.
4. A 320 px, la columna `1fr` conserva un mínimo intrínseco y el contenido llega a 341 px. Ocho controles cruzan el borde derecho, incluidos copiar código, crear, editar y renovar. El recorte afecta los bordes de los controles y permite desplazamiento lateral. La medición no demuestra un fallo de activación.

[Geometría y controles](diagnostico-overflow.json) · [Captura sanitizada a 390 px](capturas/diagnostico-movil-guardian.png)

## Zoom

- **Chrome de escritorio, zoom nativo al 200 %.** Desde un perfil temporal, seleccionar 200 % en la configuración de zoom de página y volver al panel. El área útil pasó de 1425 a 712 px CSS y el contenido midió 722 px CSS. Copiar, crear, editar, renovar y salir conservaron foco y punto de interacción. Se abrió y cerró el formulario de alta por teclado. En el formulario se midieron 712/712 px.
- **Chrome móvil emulado, ampliación táctil al 200 %.** En 390×844, fijar la escala de la vista visual en 2 y confirmar un ancho visual de 195 px. Copiar código, crear perfil y cerrar sesión conservaron foco visible al navegar por teclado. El documento siguió midiendo 394 px para 390 px de área de diseño. Esta comprobación emula la ampliación táctil en Chrome.

[Zoom nativo y ensayo de CSS](zoom-y-ensayo.json) · [Medición móvil](zoom-movil.json) · [Captura al 200 %](capturas/guardian-zoom-200.png)

## Lector de pantalla

1. En Windows, abrir el panel de la familia ficticia en un navegador de prueba. Iniciar el lector con la página enfocada y recorrer con Tab los controles Cerrar sesión, Copiar código familiar, Crear perfil, Editar perfil y Renovar PIN. Repetir en escritorio y móvil emulado.
2. Confirmar con el historial de voz que se anuncia el nombre y el rol de cada control. El árbol de accesibilidad de Chrome expuso los roles, encabezados y nombres esperados. Todos los controles observados a 390 px se alcanzaron por teclado.
3. El helper de control de Windows falló al abrir Narrador. Se probó también **NVDA 2026.3.2 portátil**. NVDA inició y registró salida de voz, pero el arnés no obtuvo anuncios vinculables a los cinco controles del panel en los dos tamaños. La transcripción manual de esos anuncios sigue pendiente. Solo se guarda la comprobación filtrada, con los registros de voz crudos excluidos.

### Confirmación manual pendiente

1. Abrir el panel en Chrome con una familia ficticia que tenga un perfil. Usar escritorio a 1440×900. Iniciar NVDA y abrir **NVDA → Herramientas → Visualizador de voz**. Regresar a Chrome. Con Narrador, usar Windows+Ctrl+Enter y abrir el historial con Narrador+Alt+X.
2. Pulsar Tab hasta enfocar Cerrar sesión, Copiar código familiar, Crear perfil, Editar perfil y Renovar PIN. Verificar que cada nombre se anuncie seguido de «botón» o su equivalente. En Editar y Renovar, confirmar el nombre del perfil ficticio.
3. Usar Enter en Crear perfil, confirmar los nombres y roles de sus campos y volver al panel por teclado. Repetir a 390×844 en la emulación de Chrome.
4. Anotar SHA de /health, lector y versión, resolución, control, nombre oído, rol y resultado. Sanitizar nombres, código y credenciales antes de adjuntar cualquier captura o transcripción.

[Evidencia filtrada de NVDA](lector-nvda.json) · [Árbol de accesibilidad](diagnostico-overflow.json) · [Speech Recap de Narrador](https://support.microsoft.com/en-gb/accessibility/windows/narrator/chapter-2-narrator-basics)

## Corrección de aplicación separada

El parche local separado ajusta el pie al relleno móvil de 18 px, permite reducir la columna con `minmax(0,1fr)` y permite el salto de línea en el título de perfiles y en el texto bajo Pipo. El PR #34 documenta el hallazgo. El código de la aplicación va por separado.

El ensayo temporal de las mismas propiedades eliminó el desbordamiento y el recorte de controles a 320, 360, 390 y 760 px. A 1440 px el área quedó igual. Con zoom de escritorio al 200 %, la medición pasó de 712/722 a 712/712 px CSS. El CSS del parche pasó el analizador PostCSS y `git apply --check`. Estos resultados corresponden al ensayo en el navegador sobre `41cb698`.

### Repetir en Dev sobre el SHA que incluya el parche

- [ ] Registrar SHA, catálogo y smoke antes de iniciar.
- [ ] Confirmar que `scrollWidth === clientWidth` en 320, 360, 390 y 760 px, y que el panel de escritorio a 1440 px mantiene su composición.
- [ ] Comprobar el texto del pie, el encabezado de perfiles y los bordes de copiar, crear, editar, renovar y cerrar sesión. Abrir y cerrar formularios con teclado y revisar el foco.
- [ ] Repetir zoom nativo al 200 % y ampliación táctil emulada. Registrar área útil, contenido y capturas de foco.
- [ ] Confirmar en una sesión interactiva los anuncios con Narrador o NVDA y registrar el resultado. Consultar el SHA después de las pruebas.

## DAST pasivo

No se encontró un informe pasivo de ZAP con SHA `41cb698` entre los artefactos del workflow #411, el PR #34, Linear y las carpetas de evidencias consultadas. Queda **PENDING**. Al recibirlo, verificar fecha, SHA y alcance limitado a `https://miapp-dev-0pav.onrender.com` antes de incorporarlo.
