
# CIB-25 · Publicación y rollback del MVP

## Antes de publicar

1. Registrar en CIB-25 el SHA completo aceptado en Dev, su URL, los workflows de CI y de verificación en Dev, la aceptación de CIB-23 y CIB-24 y los vistos buenos del equipo para ese SHA. Confirmar que sigue siendo la punta de `main` y que /health de Dev devuelve ese SHA exacto. Si el merge del PR #29 cambia la punta, verificar y aprobar el nuevo SHA antes de publicar.
2. Comprobar que el entorno `production` de GitHub exige revisión, que el hook corresponde al servicio previsto y que Render tiene Auto-Deploy desactivado para ese servicio. Revisar que estén configurados el origen público, HTTPS y los secretos requeridos, sin imprimir sus valores.
3. En Render, registrar el último despliegue sano: SHA completo, identificador del deploy, fecha, URL y disponibilidad del artefacto para rollback. Revisar que el código anterior pueda operar con los datos y cambios persistentes que introduce el candidato. Si hay cambios incompatibles, acordar con el equipo un plan de recuperación de datos antes de publicar.
4. Preparar cuentas y perfiles ficticios. Guardar capturas, resultados HTTP y evidencias sin credenciales, PIN, cookies ni códigos familiares.

## Publicación manual tras la aprobación

1. Ejecutar el workflow `CI/CD CiberHeroes` en `main` con el parámetro `candidate_sha` igual al SHA aprobado. Revisar el resultado de CI y del smoke de Dev antes de aprobar el job del entorno `production`. El hook usa el SHA aprobado como `ref`. [Deploys de Render](https://render.com/docs/deploys).
2. Confirmar que el job final validó HTTPS, activos de React, /health con el SHA exacto, conectividad, catálogo publicado y rechazo 401 de las rutas de aprendizaje sin sesión.
3. Con una familia ficticia, validar en móvil y escritorio el registro e inicio del Guardián, código familiar, alta y selección de perfil, PIN temporal, cambio obligatorio, confirmación, recarga y cierre. Registrar URL, SHA, workflow, resultados y limitaciones en CIB-25.

## Rollback manual

1. Si falla el smoke, el SHA no coincide o se rompe el recorrido crítico, detener la publicación y avisar al equipo. Registrar el SHA candidato, el SHA observado, hora y error. No volver a lanzar el hook sin identificar la causa.
2. En **Render → servicio de publicación → Deploys**, localizar el último deploy sano registrado arriba y confirmar **Rollback to this deploy**. Verificar el SHA del artefacto y el estado de Auto-Deploy. Si el artefacto ya no está disponible, pedir autorización para desplegar específicamente el SHA anterior. [Rollback en Render](https://render.com/docs/rollbacks).
3. Repetir el smoke con `EXPECTED_COMMIT` igual al SHA recuperado y volver a probar el acceso y el cierre con datos ficticios. Registrar el workflow o deploy de recuperación y el resultado. Si la recuperación falla, mantener detenido el lanzamiento y escalar al equipo.
4. Tratar la recuperación de MongoDB por separado si se detecta una incompatibilidad de datos. El rollback de aplicación no revierte escrituras persistentes.

Preparación local de CIB-25. La publicación y el rollback requieren ejecución y autorización del equipo.
