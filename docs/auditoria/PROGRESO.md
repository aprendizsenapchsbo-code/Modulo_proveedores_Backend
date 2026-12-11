# Progreso de la corrección
- Última VULN hecha: H-12 plantilla evaluación corregida y ruta deshabilitada (frontend, commit `c8f163b`)
- En curso: ninguna
- Siguiente paso: pendiente decisión del usuario sobre cambios sin commit restantes (`tests/datos-proveedor-tesoreria.test.js` en backend; `ViewProveedor.vue` en frontend) y sobre despliegue/validación.
- Bloqueos: quedan cambios sin commit previos (backend: `tests/datos-proveedor-tesoreria.test.js`; frontend: `src/views/ViewProveedor.vue`). H-02 y H-12 incluyeron archivos mezclados con trabajo previo por decisión del usuario (opción 2).
- Rama y último commit (backend / frontend): fix/vulnerabilidades 8199cf4 / fix/frontend-seguridad c8f163b
- Modelo usado (si lo sabes): Iceman Free

## Archivos sin commit (git status, al cierre)
- Backend (fix/vulnerabilidades): modificado sin commit previo al lote H: `tests/datos-proveedor-tesoreria.test.js`; y sin seguimiento `auditoria-produccion-2026-12-10.md`, `auditoria-seguridad-2026-11-03.md`, `auditoria-seguridad-2026-11-04.md`.
- Frontend (fix/frontend-seguridad): modificado `src/views/ViewProveedor.vue`; sin seguimiento `docs/`. (ViewProveedor.vue era cambio previo en curso, no se mezcló.)

## Resumen backend (al terminar)
- Hechas: 20 (VULN-001, 002, 003, 004, 006, 007, 008, 009, 010, 011, 012, 013, 014, 015, 016, 017, 019, 020, 021, 022).
- Bloqueadas: 0. Aceptadas: 1 (VULN-018 enlaces mágicos por diseño). Pendientes del usuario: VULN-005 (fuera del código), VULN-004/VULN-006 despliegue, VULN-017 revocación, fase frontend luegos.
- Backend 89/89 en verde. Siguiente: frontend con el mismo flujo (FE-001 a FE-013).

## Estado de las pruebas vs línea base
- Backend: 92/92 en verde. Línea base del Lote 0: 5. Añadidos: VULN-004 (6), VULN-019 (3), VULN-001 (5), VULN-006 (5), VULN-002 (5), VULN-003 (5), VULN-007 (6), VULN-009 (3), VULN-010 (5), VULN-011 (2), VULN-012 (5), VULN-013 (6), VULN-014 (11), VULN-015 (3), VULN-016 (4), VULN-017 (4), VULN-021 (4), VULN-008 (2), FE-003 (3). Sin regresiones.
- Frontend: 22/22 en verde (5 base + 3 de FE-001 + 2 de Dashboard + 3 de FE-002 + 1 de FE-003 + 2 de FE-004 + 3 de FE-007 + 3 de FE-009) y sin suites rotas. `Dashboard.spec.js` se arregló con autorización explícita del usuario (commit 8d80300); ya no cuenta como línea base rota.

## Decisiones tomadas en esta sesión (adicionales a AGENTS.md)
- VULN-001: queda con validarJWT sin esAdmin por requerimiento de negocio (riesgo aceptado parcial). Sin limit el formato de /buscar no cambia; con limit máximo 200 y hasMore/nextSkipToken. No devolver tokens ni enlaces internos.
- VULN-004: JWT_SECRET con mínimo 32 caracteres; sin secreto el servidor se niega a prenderse. Requiere verificación/rotación en producción antes de desplegar (ver docs/requisitos-despliegue.md).
- VULN-006: expiración 15 días, sin invalidar al primer uso; transición por fechaRegistroInicial si falta tokenRegistroExpiracion; sin fecha se acepta en transición. No sobrescribir otra razón social.
- VULN-002: frontend fetch+blob con x-token (commit 10fed86) -> desplegar el frontend antes que el backend. Descarga con validarJWT sin esAdmin, validación contra Documentos, rechazo traversal, attachment+nosniff.
- VULN-003: no admin solo puede cambiar nombre (lista blanca). Admin sí puede cambiar rol/activo.
- VULN-009: express-rate-limit instalado (8.7.3). Login y activar 10/15 min con skipSuccessfulRequests; global 300/min en /api; búsqueda/token 30/min. Sin trust proxy a ciegas.
- VULN-010: login rechaza con 401 genérico si activo===false, requiereActivacion===true o sin passwordHash; no por ausencia de activo.
- VULN-011: lista blanca de 24 campos sacada de ViewProveedor.vue bodyFinalSharePoint; resto se ignora.
- VULN-012: `escapeHtml` local (sin dependencia nueva) exportado desde services/emailService.js; aplicado a todo valor dinámico en los 8 correos (razón social, representante, NIT/DV, correo, teléfono, comentarioAprobacion, URLs y nombre corto de bienvenida, conteos del resumen). Sin cambio de rutas ni de formato de respuestas.
- VULN-013 (confirmada por el usuario, 🔴 formato API): `utils/errorResponse.js` con genérico + `requestId` (`crypto.randomUUID`), log del detalle solo en servidor; sin campo `error` ni `error.response.data` en proveedores.js/users.js y manejador global en app.js; 400 cron seguro `Expresión cron no válida` conservado. Frontend no se rompe (solo lee `msg`); FE-012 queda para después del backend.
- VULN-014 + VULN-014b (alcance ampliado autorizado, 🔴): solo `multer`, máximo 10 docs (Persona Jurídica Colombia 7, exterior 5 + margen), solo `.pdf` 10 MB en `config/uploadLimits.js`; `utils/validacionArchivo.js` con `%PDF-` en 0, `%%EOF`, extensión única, `zlib` para streams y rechazo estricto de `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia`, `/OpenAction`, `/AA`; `controllers/proveedores.js` valida buffers y manifiesto + post-descarga en completar; `sharePointServices.js` `conflictBehavior: fail`; `app.js` 400/413 de `multer`; sin dependencias nuevas. Frontend NO tocado.
- VULN-015 (confirmada por el usuario con perfil API): `helmet@8.3.0` en `app.js` con `nosniff`, `frameguard SAMEORIGIN`, `hsts 31536000`, `referrer no-referrer`, sin `X-Powered-By`; sin `CSP`/`CORP`/`COEP`/`COOP` por frontend cross-domain.
- VULN-016 (confirmada por el usuario, 🔴 autenticación): `activarCuenta` mínimo 12 y mensaje correcto; sin complejidad ni HIBP; login no valida longitud (cuentas ya creadas con 8 siguen entrando). `ActivarCuenta.vue` pasa a 12 en FE-009.
- VULN-017 (mínimo confirmado, 🔴 autenticación): `config/jwt.js` con `HS256` + `modulo-proveedores`/`modulo-proveedores-web`; `login` y `validarJWT` firman/verifican con `alg/iss/aud`; tokens viejos se invalidan. Revocación/logout real pendiente (FE-001/FE-005).
- VULN-020 (registrada como cubierta por el usuario): cubierta por VULN-009 + VULN-014; bajar a 2 MB/5 rompería negocio (hasta 7 docs). Riesgo residual aceptado.
- VULN-021 (confirmada por el usuario, Informativa): fuera `crypto`/`mongoose`/`cloudinary`, `node:crypto` nativo y `nodemon@3.1.14`.
- VULN-008 (confirmada por el usuario, lote B3): `npm audit fix` + `express@5.3.0`, `axios@1.21.1`, `multer@2.5.0`, `nodemailer@10.4.0`; sin altas/críticas (quedan 2 moderadas solo dev vía `nodemon/minimatch`).
- FE-001 (elegida por el usuario, opción mínima): `pick: ['usuario']` en `usuario.js` y limpieza del token viejo de `auth.store` al arrancar; el token vive solo en memoria y al recargar hay que volver a entrar. No se aplicó la cookie HttpOnly (fases 1-2) para no tocar backend/CORS; queda como opción futura.
- Dashboard.spec.js (excepción autorizada por el usuario a la regla de AGENTS.md): se arregló el hoisting de `ref()` dentro de `vi.hoisted` y faltaba `useQuasar` en el mock de Quasar. Línea base frontend pasa a 9/9.
- FE-002 (confirmada por el usuario, 🟢): `persist: true` → `pick: ['razonSocialProveedor']` y limpieza del `tokenRegistro` viejo de `proveedor` al arrancar. El token sigue en memoria hasta recargar, pero ya no se guarda en localStorage.
- FE-003 (confirmada por el usuario, 🔴 autorización): el rol ya no se persiste (`usuario.js` sin plugin y limpieza de `auth.store`); `/resumen` da totales a todos los usuarios internos (pedido del usuario: las tarjetas se necesitan) y la lista de pre-registros solo a admin, con caché que se arma por rol para no filtrarla; `Dashboard.vue` no pide el cron a no admin; `axios.js` avisa 403 sin cerrar sesión.
- FE-004 (elegida por el usuario, 🟢): el reenvío de correos se muestra solo a admin y pide `/buscar` por páginas de 200 hasta agotar; la búsqueda del dashboard manda `limit=200` y avisa si hay más; se alineó la clave del resumen a `pendientesActualizacion`. No se agregó ruta nueva ni `esAdmin` a `/buscar` (decisión previa).
- FE-007 (🟢): la URL del documento se arma en `utils/urlDocumento.js` con `apiClient.defaults.baseURL`, la razón social y el nombre; se ignora `documento.url`. Así el `x-token` no puede viajar a un host externo.
- FE-008 (🟢): documentos abiertos con `noopener,noreferrer` y el enlace de `ViewProveedor.vue` con `rel="noopener noreferrer"`.
- FE-009 (🟢, solo UX): `utils/archivoPdf.js` exige un solo `.pdf` en `ViewProveedor.vue`; `ActivarCuenta.vue` sube el mínimo a 12 para coincidir con VULN-016. El control real sigue en el backend (VULN-014/011/016); no se añadieron validadores de NIT/correo en el servidor.
- FE-010 (🟢): se quitaron los logs con token, usuario/rol, razón social, cuerpos y respuestas; los errores se registran solo con `error.message`.
- FE-011 (🔵, solo documento): `docs/cabeceras-seguridad.md` con CSP Report-Only y cabeceras para LiteSpeed; no se activó nada; lo aplica y valida el hosting.
- FE-012 (🟢): interceptor con avisos para 403/404/409/429/500/red; ViewProveedor no falla en silencio si `success` es false; sin función muerta en Login; rechazos de paginación capturados; `errorHandler` global.
- FE-013 (🟢, D6/D7): `axios.js` lee `VITE_API_URL` y conserva la URL actual como respaldo; `ViewProveedor.vue` verifica el token en `GET /api/proveedor/actualizacion/:token` (antes llamaba a `actualizacion-token`, que no existe).
- En todas: un commit fix + un commit docs por VULN, sin push ni merge, sin tocar main. VULN-014 lleva 2 commits fix por pedido del usuario.

## Pendientes del usuario (decisiones y cambios fuera del código)
- VULN-004 (antes de desplegar): verificar que JWT_SECRET exista en producción con 32+ caracteres y rotarlo; al cambiarlo se cierran todas las sesiones. Ver docs/requisitos-despliegue.md.
- VULN-005 (fuera del código): rotar credenciales versionadas en historial Git y purgar con git filter-repo/BFG.
- VULN-006: decidir si las invitaciones sin tokenRegistroExpiracion ni fechaRegistroInicial reciben 15 días desde el despliegue o exigen reenvío.
- VULN-002: desplegar primero el frontend (10fed86) y después el backend (1250208).
- /buscar (VULN-001 adaptada): queda con validarJWT sin esAdmin. Riesgo aceptado; futuro cambio en rama aparte coordinada con FE-004.
- VULN-018 (aceptada): enlaces mágicos en URL, mitigado con expiración/estado + CORS filtrado.
- D2: HttpOnly solo fases 1 y 2; fases 3 y 4 aparcadas hasta probar con sistema real.
- FE-005: Entra ID/MFA como fase futura; solo mitigaciones (rate limit, bloqueo, revocación) en esta ronda.
- FE-011: solo docs/cabeceras-seguridad.md (LiteSpeed + .htaccess + CSP Report-Only); no activar nada. El documento está en el commit 18e3987; falta que el hosting lo aplique y valide los reportes antes de pasar a bloqueo.
- FE-006 (decidido dejar así): quedan 5 moderados solo de desarrollo (`@vue/test-utils` → `js-beautify`/`glob`/`editorconfig`/`minimatch`); sin altas/críticas en npm audit; 22/22 pruebas en verde. Revisar en un futuro si se actualiza `@vue/test-utils`.
- FE-009 / VULN-F01–F05 (UX, NO tocado aún): misma regla solo PDF 10 MB antes de enviar — `accept="application/pdf"`, aviso de tamaño y extensión única; el control real queda en backend (VULN-014).
- VULN-017: revocación/logout real de JWT pendiente (lista o versión por usuario + ruta logout + frontend); con FE-001/FE-005.
- FE-001: al recargar se pierde la sesión (el token queda solo en memoria). Si molesta en el uso real, retomar la cookie HttpOnly (fases 1-2), que toca backend (login/cookie/CORS) y hay que probar cookies de terceros en el sistema real.
- FE-003: las tarjetas de resumen siguen visibles para todos los usuarios internos (pedido del usuario); solo la lista de pre-registros y la campana quedan para admin.
- FE-004: `/buscar` sigue accesible a cualquier usuario interno (sin `esAdmin`) por decisión de negocio; cada petición entrega como máximo 200 registros y ya sin tokens. Si se quiere cerrar del todo, evaluar `esAdmin` o un endpoint de solo lectura por rol en una fase futura.
- FE-009: la validación de formato de NIT y correo en el backend sigue pendiente (hoy se apoya en el formulario); evaluar `express-validator`/Zod en una fase aparte.
- No cubre esta validación: polyglot PDF/HTML, exploits de lector, JS ofuscado fuera de streams ni malware en PDF válido. Opciones AV: Defender for SharePoint, ClamAV propio o escaneo Azure/Cloud (infra pendiente de confirmar en el tenant).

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
| 2026-11-09 | VULN-012 | Hecho | 82e07e6 | — | escapeHtml local en services/emailService.js aplicado a todo valor dinámico en los 8 correos; tests/correos-escape.test.js (5 casos: función + revisión/rechazo/bienvenida/aprobaciones) |
| 2026-11-09 | VULN-013 | Hecho | f8856e5 | — | errores genéricos + requestId (utils/errorResponse.js) en proveedores.js/users.js/app.js; sin campo error ni response.data; tests/errores-genericos.test.js (6 casos: completar/getProveedores/verificarToken/login/cron seguro e interno) |
| 2026-11-09 | VULN-014 | Hecho | 8d6597b + 32c0ff0 | — | solo multer PDF 10MB (config/uploadLimits.js, multer estricto, %-PDF/%%EOF, fail en SharePoint, app 400/413) + rechazo estricto contenido activo con zlib (Completar post-descarga); tests/cargas-validacion.test.js (7) + tests/cargas-disfrazados.test.js (4); Frontend NO tocado |
| 2026-11-09 | VULN-015 | Hecho | 8240a99 | — | helmet@8.3.0 perfil API en app.js (nosniff/frameguard/hsts/referrer, sin CSP/CORP/COEP/COOP); tests/cabeceras.test.js (3: health/preflight/error) |
| 2026-11-09 | VULN-016 | Hecho | 5b78d0f | — | activarCuenta mínimo 12 y mensaje correcto; tests/activar-password.test.js (4: 8/11 rechazan, 12 acepta, no-texto rechaza); login sin validar longitud |
| 2026-11-09 | VULN-017 | Hecho (parcial) | 6eac187 | — | JWT mínimo HS256 + iss/aud en login/validarJWT; tokens viejos inválidos; tests/jwt-claims.test.js (4: login con claims, válido 200, sin iss/aud 401, otro iss 401); revocación pendiente |
| 2026-11-09 | VULN-020 | Cubierta | — | — | Cubierta por VULN-009 + VULN-014 (rate limit + 10 MB x 10); bajar a 2 MB/5 rompería negocio; riesgo residual aceptado por el usuario |
| 2026-11-09 | VULN-021 | Hecho | 9d4904b | — | Fuera crypto/mongoose/cloudinary, node:crypto nativo, nodemon@3.1.14; tests/dependencias-limpias.test.js (4 casos) |
| 2026-11-09 | VULN-008 | Hecho | 81db116 | — | npm audit fix + express/axios/multer/nodemailer última; sin altas/críticas; tests/auditoria-dependencias.test.js (2 casos) |
| 2026-11-09 | FE-001 | Hecho (parcial) | 067f191 | — | `pick: ['usuario']` + limpieza de `auth.store`; token solo en memoria (re-login al recargar); `__tests__/usuario-persist.spec.js` (3 casos) |
| 2026-11-09 | — | Test | 8d80300 | — | `Dashboard.spec.js` arreglado (ref en vi.hoisted + useQuasar); línea base frontend 9/9 |
| 2026-11-09 | FE-002 | Hecho | 4fd6979 | — | `pick: ['razonSocialProveedor']` + limpieza de `proveedor`; token en memoria pero no persistido; `__tests__/proveedor-persist.spec.js` (3 casos) |
| 2026-11-09 | FE-003 | Hecho | 8352609 + 1f079f6 | — | Sin persistencia de usuario/rol; `/resumen` lista solo admin (caché por rol); cron no se pide a no admin; 403 avisado; tests frontend 2 suites + `tests/resumen-admin.test.js` (3) |
| 2026-11-09 | FE-004 | Hecho | 15f6f8b + 376490c | — | Reenvío solo admin y paginado (200 por página); búsqueda con limit 200 + aviso; clave `pendientesActualizacion` alineada; `/buscar` sigue sin esAdmin por decisión; tests `__tests__/reenvio-paginado.spec.js` (2) + Dashboard (1) |
| 2026-11-09 | FE-005 | Cubierta (decisión) | — | — | Solo mitigaciones esta ronda: rate limit y bloqueo temporal de VULN-009; Entra ID/MFA y revocación real de sesión quedan como fase futura (VULN-017) |
| 2026-11-09 | FE-007 | Hecho | 1264965 | — | URL de documento construida con el origen de la API (`utils/urlDocumento.js`); se ignora `documento.url`; tests `__tests__/url-documento.spec.js` (3) |
| 2026-11-09 | FE-008 | Hecho | 783507a | — | `window.open(..., 'noopener,noreferrer')` en Dashboard y `rel="noopener noreferrer"` en ViewProveedor; sin pruebas nuevas (solo atributos) |
| 2026-11-09 | FE-009 | Hecho | 82cf466 | — | `utils/archivoPdf.js` (un solo .pdf) en ViewProveedor; ActivarCuenta mínimo 12; `__tests__/archivo-pdf.spec.js` (3); backend sigue siendo la autoridad |
| 2026-11-09 | FE-010 | Hecho | 3f3336a | — | Fuera logs con token/PII/cuerpos; errores solo con `error.message`; sin pruebas nuevas (limpieza de logs) |
| 2026-11-09 | FE-011 | Hecho (solo documento) | 18e3987 | — | `docs/cabeceras-seguridad.md` con CSP Report-Only + HSTS/nosniff/Referrer-Policy/Permissions-Policy para LiteSpeed; sin activar |
| 2026-11-09 | FE-012 | Hecho | fceebc6 | — | Errores 403/404/409/429/500/red en interceptor; ViewProveedor avisa si `success` false; Login sin código muerto; paginación sin rechazos no capturados; `errorHandler` global |
| 2026-11-09 | FE-013 | Hecho | 9c174f9 | — | `VITE_API_URL` con respaldo; ruta de verificación alineada a `/actualizacion/:token` (corrige 404 del flujo de actualización) |
| 2026-11-09 | FE-006 | Hecho (parcial) | 00c969b, e7028bc | — | `npm audit fix`, `--force` (happy-dom) y `vue@3.5.45` (con confirmación); 22/22 pruebas OK. Quedan 5 moderados dev: `glob`/`js-beautify`/`editorconfig`/`minimatch` vía `@vue/test-utils` |
| 2026-12-11 | H-03 | Hecho | 2a18569 | Iceman Free | `PUT /:token/actualizar-datos-carga-directa` ahora usa `limiteToken` antes de `upload.array`; test `tests/actualizacion-directa-rate-limit.test.js`. Backend 105/105. |
| 2026-12-11 | H-01 | Hecho | 86c9879 | Iceman Free | `AprobarPreRegistro.vue` ya no usa `doc.url`; construye URL con `construirUrlDocumento` y envía JWT solo al origen de la API. Test `src/__tests__/aprobar-url-documento.spec.js`. Frontend 23/23. |
| 2026-12-11 | H-04/H-05 | Hecho | e26d9b4 | Iceman Free | Reemplazo `exceljs` -> `write-excel-file` (quita cadena vulnerable unzipper/glob/uuid en prod) y neutralización de fórmulas Excel (`neutralizarFormulaExcel`). Test `tests/reporte-formula-injection.test.js`. Backend 106/106. Quedan avisos dev (minimatch/ws) fuera de este commit. |
| 2026-12-11 | H-02 | Hecho | 4c5e30c | Iceman Free | `solicitarUrlsCarga`: tope máximo de tamaño y rechazo si la razón social ya pertenece a otro proveedor en pre-registro (IDOR carpeta). `downloadFile`: límite de tamaño de descarga. Test `tests/solicitar-urls-h02.test.js`. Backend 109/109. Nota: commit incluyó cambios previos en `controllers/proveedores.js` (opción 2 del usuario). |
| 2026-12-11 | H-06 | Hecho | cc4533d | Iceman Free | URLs de documentos usan `BACKEND_URL` (sin fallback a `req.get('host')` en producción). Helper `obtenerBaseUrlBackend`. Test `tests/urls-documentos-host.test.js`. Backend 110/110. |
| 2026-12-11 | H-07 | Hecho | d5955c1 | Iceman Free | `JSON.parse(datosProveedor)` malformado devuelve 400; catches 500 directos migrados a `responderError`. Test `tests/datos-proveedor-json-invalido.test.js`. Backend 111/111. |
| 2026-12-11 | H-08 | Hecho | 026f23c | Iceman Free | Se quitaron logs de NIT/email/nombre/rol y cabeceras/data de errores de carga. Test `tests/logs-pii-h08.test.js`. Backend 114/114. |
| 2026-12-11 | H-09 | Hecho | 895870d | Iceman Free | Localhost excluido de CORS cuando `NODE_ENV=production` (confirmado por el usuario). Test `tests/cors-localhost-h09.test.js`. Backend 115/115. |
| 2026-12-11 | H-10 | Hecho | c1a89d9 | Iceman Free | `EMAIL_SECURE` parseado como booleano real (`'false'` ya no queda truthy). Test `tests/email-secure-h10.test.js`. Backend 116/116. |
| 2026-12-11 | H-11 | Hecho | 4c3e001 | Iceman Free | Login valida que `redirect` sea ruta interna relativa antes de `router.push`. Test `src/__tests__/login-redirect.spec.js`. Frontend 24/24 en ese punto. |
| 2026-12-11 | H-12 | Hecho | c8f163b | Iceman Free | Corregido `</tr>` roto en `EvaluacionProveedores.vue` y deshabilitada ruta/enlace de evaluación hasta conectar backend real (según informe). Test `src/__tests__/evaluacion-tr-h12.spec.js`. Frontend 25/25. Nota: commit incluyó archivos de feature en curso por opción 2. |
