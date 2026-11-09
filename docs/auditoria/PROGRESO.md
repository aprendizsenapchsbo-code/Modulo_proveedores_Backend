# Progreso de la corrección
- Última VULN hecha: VULN-011 (commit a8355ea)
- En curso:
- Siguiente paso: VULN-012 (inyección HTML en correos)
- Bloqueos:
- Rama y último commit (backend / frontend): fix/vulnerabilidades a8355ea / fix/VULN-002-frontend-documentos 10fed86
- Modelo usado (si lo sabes):

## Registro
| Fecha | ID | Estado | Commit | Modelo | Nota |
|---|---|---|---|---|---|
| 2026-11-04 | — | Lote 0 backend | aee5f4a | — | Vitest + Supertest configurado |
| 2026-11-04 | VULN-022 | Hecho | — | — | Cobierta por Lote 0 (backend y frontend ya tienen Vitest) |
| 2026-11-04 | VULN-004 | Hecho | 3e91ee2 | — | JWT_SECRET sin clave por defecto + docs/requisitos-despliegue.md; .env.example sin valores reales; tests/jwt-jwt.test.js. Falta rotar JWT_SECRET en producción (fuera del código). |
| 2026-11-04 | VULN-019 | Hecho | 0ef5999 | — | GET /admin/cron-config con validarJWT + esAdmin; tests/cron-config.test.js (401/403/200) |
| 2026-11-06 | VULN-001 | Hecho | bc46446 | — | /buscar con validarJWT sin esAdmin (riesgo aceptado parcial); sin limit formato actual, con limit máximo 200 y hasMore/nextSkipToken; sin tokens ni enlaces internos; tests/buscar.test.js (401 sin token, 200 no admin, proyección, paginación) |
| 2026-11-06 | VULN-006 | Hecho | d5739ed | — | getSupplierByToken valida expiración 15 días (transición por fechaRegistroInicial si falta; si tampoco hay, se acepta en transición); completarRegistro rechaza sobrescribir otra razón social; sin invalidar al primer uso; tests/invitaciones.test.js (vigente/expirado/desconocido/reuso/sobrescritura) |
| 2026-11-06 | VULN-002 | Hecho | 1250208 | — | Descarga con validarJWT (sin esAdmin), validación contra Documentos del proveedor, rechazo traversal, attachment+nosniff; tests/documentos.test.js (401/200/404/traversal). Frontend 10fed86 (fetch+blob con x-token) en fix/VULN-002-frontend-documentos |
| 2026-11-06 | VULN-003 | Hecho | 0165c3b | — | updateUser con lista blanca (no admin solo cambia nombre; ignora rol/activo/requiereActivacion/tokenActivacion/passwordHash); tests/usuarios-rol.test.js (5 casos: no escalada, no campos sensibles, solo nombre, 403 otro, admin sí) |
| 2026-11-06 | VULN-007 | Hecho | d74a411 | — | Eliminados logs con valores de token (Azure, invitación, activación, registro/actualización, skipToken, datos recibidos); morgan sin URL; tests/logs-sensibles.test.js (6 casos) |
| 2026-11-06 | VULN-009 | Hecho | 47beaf6 | — | express-rate-limit: login y activar 10/15 min (skipSuccessfulRequests), global 300/min, búsqueda/token 30/min; tests/limite-peticiones.test.js con app aislada por test (vi.resetModules + import dinámico) |
| 2026-11-09 | VULN-010 | Hecho | 4a876f7 | — | login rechaza con 401 genérico si activo===false, requiereActivacion===true o sin passwordHash (no por ausencia de activo); tests/login-activa.test.js (5 casos) |
| 2026-11-09 | VULN-011 | Hecho | a8355ea | — | completarRegistro con lista blanca de 24 campos del formulario; campos extra se ignoran; tests/completar-lista-blanca.test.js (válido 200 + inyección ignorada) |

## Pendientes del usuario (decisiones y cambios fuera del código)
- VULN-004 (antes de desplegar): verificar que JWT_SECRET exista en producción con 32+ caracteres y rotarlo; al cambiarlo se cierran todas las sesiones. Ver docs/requisitos-despliegue.md.
- VULN-005 (fuera del código): rotar credenciales versionadas en historial Git y purgar con git filter-repo/BFG.
- VULN-006: expiración 15 días, sin invalidar al primer uso, transición para invitaciones sin tokenRegistroExpiracion (decidir si se conceden 15 días desde el despliegue o se exige reenvío).
- VULN-002: despliegue solo después de corregir el frontend (fetch + blob con x-token) — ver B1.
- /buscar (VULN-001 adaptada): queda con validarJWT sin esAdmin. Riesgo aceptado por requerimiento de negocio; futuros cambios deben hacerse en rama aparte y coordinada con FE-004.
- VULN-018 (aceptada): enlaces mágicos en URL, mitigado con expiración/estado + CORS filtrado.
- D2: HttpOnly solo fases 1 y 2; fases 3 y 4 aparcadas hasta probar con sistema real.
- FE-005: Entra ID/MFA como fase futura; solo mitigaciones (rate limit, bloqueo, revocación) en esta ronda.
- FE-011: solo docs/cabeceras-seguridad.md (LiteSpeed + .htaccess + CSP Report-Only); no activar nada.
- Dependencias frontend y backend en lote aparte al final.
