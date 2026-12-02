# CIB-42 · Matriz de cumplimiento y validación

Alcance según los criterios de Linear transcritos por la responsable de la tarea.
La [corrida de referencia](https://github.com/ChicasArqui/ciberheroes/actions/runs/46864200815)
corresponde a `bab5ec9bc1c515eb618cab75c14c7ea89069b538`. La evidencia local de
cambios sin commit pertenece al árbol de trabajo y todavía carece de una corrida
de GitHub Actions atribuible a esos cambios.

| Criterio original | Estado | Evidencia y pendiente |
| --- | --- | --- |
| Conservar CI, npm ci, lockfiles, Node 24, Jest, Vitest, MongoDB, cobertura ≥85 %, ESLint y build React | CUMPLE | Configuración y lockfiles conservados. Validación local y CI histórico. Repetir en el SHA que se publique. |
| Docker, smoke y verificación de Dev | PARCIAL | Docker y smoke aprobados en la rama publicada. El nuevo smoke pasó en Express y MongoDB local con NODE_ENV=production. Falta ejecutarlo dentro de CI Docker. El job de Dev se omitió en la rama. Verificar Dev en una ejecución autorizada. |
| Integrar CodeQL y ZAP Baseline aislado sobre el mismo SHA | PARCIAL | Ambos escanearon el SHA de referencia. ZAP aprobó. CodeQL y consolidación siguen bloqueados por hallazgos High pendientes. |
| MongoDB temporal replica set, SESSION_SECRET aleatoria y fixtures ficticios | CUMPLE | Workflows y pruebas locales usan replica set temporal y secreto efímero. El fixture autenticado crea su cuenta y familia en el Docker aislado. |
| Mantener DAST pasivo y autorizado | CUMPLE | ZAP Baseline apunta al servicio Docker efímero en una red interna. La rama llama a ZAP con scan_dev desactivado. |
| Reutilizar DAST autenticado y pruebas de permisos de CIB-24 cuando sean aplicables | NO VERIFICADO | El PR #29 solo menciona la aceptación pendiente. Falta el enlace al reporte, SHA, entorno autorizado, rutas, roles, resultado y alcance. El DAST aislado actual no es prueba de DAST autenticado. |
| Verificar cabeceras, registro, login, Turnstile, acceso infantil y recursos en navegador | PARCIAL | Jest y smoke verifican cabeceras, sesiones, recursos HTTP y flujos protegidos. Falta el recorrido en navegador para el candidato y la comprobación de Turnstile con configuración autorizada. |
| Adaptar smoke a rutas protegidas y ejecutar una operación autenticada aislada | PARCIAL | El verificador común comprueba cinco respuestas 401. El nuevo smoke, validado con Express y MongoDB local, registra un Guardián ficticio, consulta su familia, cierra la sesión y comprueba la revocación. Falta verificar ese paso dentro del workflow Docker del candidato. |
| Auditar producción y desarrollo por separado con paquete, versión, advisory, severidad, alcance, mitigación y nueva comprobación | PARCIAL | Se generan seis archivos sanitizados en los ámbitos producción y completo. Incluyen paquete, rango afectado, referencias y severidad. La sección de auditoría añade versiones, mitigación y la nueva comprobación local. Falta adjuntar la auditoría del SHA publicado. |
| Publicar artefactos sanitizados por SHA | PARCIAL | El workflow nombra los artefactos por SHA, run e intento. Falta la publicación del árbol local. |
| Conservar el contrato de manifest y findings | CUMPLE | Se conservan commitSha, runUrl, checks y name, status, reportUrl. Los hallazgos conservan check, reference, impact, decision y evidenceUrl. Los metadatos extra son opcionales. |
| No presentar checks omitidos como aprobados | CUMPLE | El manifiesto distingue SKIPPED y falla si Dev se omite cuando es obligatorio. La evidencia de smoke omitido conserva UNVERIFIED por subcheck. |
| Sin defectos bloqueantes conocidos ni vulnerabilidades altas/críticas explotables pendientes | NO VERIFICADO | Las 14 alertas requieren revisión independiente. Las pruebas respaldan posibles falsos positivos y el bloqueo sigue activo. |
| Falsos positivos con evidencia, motivo, responsable y revisión del equipo | PARCIAL | El [registro](../.github/codeql/reviews.json) conserva evidencia y justificación. Las 14 entradas están en PENDING_REVIEW y quedan pendientes responsables y decisiones reales. |
| Adjuntar corrida, SHA, reportes, cobertura y matriz | PARCIAL | Existen evidencias históricas y esta matriz. Adjuntar la corrida y reportes del candidato exacto al publicarlo. |

## Alternativa nativa a las firmas, pendiente de activar

Usar un PR de decisiones separado que cambie solo el registro bajo CODEOWNERS.
La entrada propone una decisión y enlaza el artefacto del candidato. El evaluador
tendría que consultar la revisión por API en el repositorio fijo, comprobar que
el estado vigente es APPROVED, que la revisión corresponde al commit exacto del
registro, que la persona revisora pertenece al grupo autorizado y que es
independiente del responsable, del autor del PR y del último push. Debe comprobar
también que la entrada evaluada coincide con la versión revisada del registro, y
que regla, ruta, línea, huella, severidad y huella del árbol coinciden con el
hallazgo del candidato. Una aprobación revocada, metadatos ausentes, API
indisponible o una coincidencia múltiple deben dejar el resultado bloqueado.

Proteger registro, workflow, evaluador y CODEOWNERS con revisión obligatoria y
sin bypass. Invalidar aprobaciones obsoletas y requerir que otra persona apruebe
el último push. El check que decide excepciones debe ejecutarse desde código
protegido, con permisos de solo lectura, fuera del control del candidato.
La protección actual de main no exige CODEOWNERS ni revisiones vigentes para
el último cambio. Se conserva el evaluador Ed25519 existente y su comportamiento
de bloqueo hasta que pueda verificarse esta alternativa en GitHub. No se aplicó
ninguna excepción. [API de revisiones](https://docs.github.com/en/rest/pulls/reviews) · [Protección de CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)

## Validación en navegador

### Local, con fixtures ficticios

1. Usa Node 24, React compilado, Express y un MongoDB replica set temporal. Genera
   SESSION_SECRET para la ejecución, configura APP_ORIGIN al origen local y deja
   correo y OAuth reales sin configurar.
2. Abre un perfil de navegador limpio. En Network verifica documento, JS, CSS e
   imágenes. Confirma los tipos MIME, CSP, X-Frame-Options, nosniff y ausencia de
   X-Powered-By. Revisa la consola por recursos legítimos bloqueados. Verifica
   también un 401 de API y un 404 sin datos internos.
3. Registra y autentica un Guardián ficticio. Abre su familia, lista o crea un
   perfil y cierra sesión. Confirma que una ruta protegida queda en 401.
4. Con datos ficticios, abre el acceso infantil, elige familia y perfil, usa el
   PIN temporal y comprueba que las lecciones siguen bloqueadas antes del cambio.
   Cambia el PIN, abre aventuras, recarga y cierra sesión. Comprueba que una cuenta
   de Guardián no hereda la sesión infantil.
5. Las pruebas locales cubren el desafío Turnstile con un verificador simulado.
   Las claves dummy de Cloudflare sirven para probar el widget, pero su respuesta
   de prueba carece de action y cdata y no acredita la validación estricta del
   repositorio. Conserva esos controles. [Claves y límites de prueba de Cloudflare](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

### Dev, solo en una ventana autorizada

Comprueba primero el SHA de /health. Usa una cuenta y un perfil ficticios
dedicados, sin credenciales ni datos de usuarios reales. Repite los pasos de
navegador con la configuración real de Dev. Para Turnstile, coordina la activación
del desafío con la responsable del entorno, completa una prueba válida y una
negativa controlada. Verifica que CSP permite cargar el widget y que el servidor
rechaza la prueba inválida. Captura SHA, fecha, origen, estados HTTP, cabeceras,
recursos y resultados. Oculta cookies, PIN, código familiar, correos y tokens.
No ejecutes ZAP sobre Dev como parte de esta verificación.

## Auditoría y nueva comprobación

La repetición con Node 24.22.3 reportó cero hallazgos de producción en raíz,
backend y frontend. La auditoría completa reportó 18 moderados en raíz y
cero en backend y frontend. Ningún informe local reportó High o Critical.
Los 18 incluyen paquetes afectados por dependencias transitivas. Los advisories
directos de la raíz y sus versiones instaladas afectadas son los siguientes.

| Paquete | Versiones afectadas instaladas | Aviso | Severidad | Alcance |
| --- | --- | --- | --- | --- |
| glob | 10.5.0 | [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | Moderada | Desarrollo, raíz |
| glob | 13.0.7 | [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) | Moderada | Desarrollo, raíz |
| minimatch | 9.0.9 y 10.2.6 | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Moderada | Desarrollo, raíz |
| minimatch | 9.0.9 y 10.2.6 | [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Moderada | Desarrollo, raíz |

El contenedor de ejecución instala solo dependencias de producción. Conservar
el aislamiento de CI. Cuando se apruebe una actualización compatible de las
herramientas de desarrollo, ejecutar npm ci y repetir los seis ámbitos. Adjuntar
versiones, avisos resueltos, resultados y SHA. No se modificaron dependencias ni
lockfiles en esta preparación.

## Publicación, solo tras autorización

Ejecutar desde el worktree ciberheroes-cib42 en PowerShell. Detenerse ante
commits remotos nuevos o cambios de main con respecto a la base revisada.

```powershell
git status --short --branch
git fetch origin main feature/cib-42-security-ci
if ($LASTEXITCODE -ne 0) { throw 'Fetch falló' }
if ((git rev-parse --abbrev-ref HEAD) -ne 'feature/cib-42-security-ci') { throw 'Rama incorrecta' }
if ((git rev-parse origin/main) -ne 'da3b3206e62ced5e0c59e307ef920250d95cc7d2') { throw 'Cambió main. Revisa la integración antes de publicar.' }
git merge-base --is-ancestor origin/feature/cib-42-security-ci HEAD
if ($LASTEXITCODE -ne 0) { throw 'La rama remota avanzó. No hagas force push.' }
git add -- .github/codeql/reviews.json .github/workflows/ci.yml .github/workflows/codeql.yml backend/tests/auth-persistence.integration.test.js backend/tests/password-reset.test.js backend/tests/route-rate-limit.test.js docs/cib-42-codeql-review.md docs/cib-42-validation.md scripts/audit-dependencies.cjs scripts/build-evidence-manifest.cjs scripts/codeql-finding-details.cjs scripts/codeql-review-policy.cjs scripts/sanitize-codeql.cjs scripts/smoke-authenticated.cjs scripts/write-smoke-evidence.cjs tests/codeql-review-policy.test.js tests/sanitize-codeql.test.js tests/security-evidence.test.js tests/smoke-authenticated.test.js
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Diff inválido' }
git diff --cached --stat
git diff --cached
```

Tras revisar el diff y confirmar el alcance, ejecutar:

```powershell
git commit -m 'ci(cib-42): verify isolated authenticated smoke and security evidence'
if ($LASTEXITCODE -ne 0) { throw 'Commit falló' }
git push --set-upstream origin HEAD:refs/heads/feature/cib-42-security-ci
if ($LASTEXITCODE -ne 0) { throw 'Push falló. No hagas force push.' }
gh pr create --draft --base main --head feature/cib-42-security-ci --title 'CIB-42 · SAST, DAST aislado y evidencias de seguridad' --body-file docs/cib-42-validation.md
```

Si no hay GitHub CLI, abrir el Draft PR en GitHub con la misma base y rama.
Si ya hay un PR para esa rama, actualizarlo en lugar de crear otro. Adjuntar
el enlace de CI del SHA publicado, ZAP, CodeQL sanitizado, auditorías, cobertura,
smoke y el manifiesto. Solicitar revisión independiente para las 14 alertas.
Mantener el resultado de CodeQL bloqueado hasta resolverlas individualmente.
