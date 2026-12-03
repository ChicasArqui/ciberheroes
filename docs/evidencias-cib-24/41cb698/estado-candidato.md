# CIB-24 · Control de disponibilidad de 41cb698

- Candidato integrado en main: [41cb698ebe4c6022fd93ca225406dae753dc7ffa](https://github.com/ChicasArqui/ciberheroes/commit/41cb698ebe4c6022fd93ca225406dae753dc7ffa).
- Dev autorizado: https://miapp-dev-0pav.onrender.com/.
- Workflow [#411](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238). El job de pruebas y Docker y el disparo de despliegue terminaron correctamente. Falló [Verify development application](https://github.com/ChicasArqui/ciberheroes/actions/runs/47121324238/job/144307328394).
- Causa comprobada del fallo del smoke: durante los reintentos, el SHA observado fue dac2c6a37995b0168e7d7ce399023b85bc9c4daf y el esperado fue 41cb698ebe4c6022fd93ca225406dae753dc7ffa. La causa interna del despliegue no se puede confirmar con esos logs.
- [Última consulta a /health](health-comprobacion.json): HTTP 200, healthy, MongoDB connected y el SHA anterior. El nuevo SHA aún no está disponible en Dev.
- Requisito de entrada: /health debe comprobar el SHA candidato exacto, MongoDB conectado y learningCatalog: published. Después debe aprobar el smoke del candidato.
- Regresión de acceso, accesibilidad y ZAP pasivo: BLOCKED hasta que se cumpla el requisito de entrada. No hay resultados de aceptación de 41cb698.
- Evidencia histórica: 69 comprobaciones HTTP aprobadas y nueve capturas del SHA dac2c6a, conservadas en la carpeta hermana. Es evidencia de esa ejecución.

Archivos de autorización y credenciales privadas excluidos del archivo histórico.
