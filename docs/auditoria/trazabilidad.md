# Tabla de trazabilidad — 22 VULN (backend) + 13 FE (frontend) = 35

> No he creado ni modificado ningún archivo (estás en Plan mode). Para guardar esta tabla en `docs/auditoria/trazabilidad.md` necesitas cambiar de agente. Abajo va la tabla completa y el conteo.

## Backend — VULN-001 a VULN-022

| ID | Título corto | Severidad | Tranche / lote | Estado | Depende de |
|---|---|---|---|---|---|
| VULN-001 | `/buscar` público expone proveedores y tokens | Crítica | B1 | **Hecho (parcial, riesgo aceptado)** (commit `bc46446`: `routes/proveedores.js` con `validarJWT` sin `esAdmin` — todos los usuarios internos buscan; sin `limit` formato actual, con `limit` máximo 200 y `hasMore/nextSkipToken`; sin tokens ni enlaces internos; tests `tests/buscar.test.js`) | FE-004 (no romper paginación) |
| VULN-002 | Descarga de documentos sin auth ni contención | Crítica | B1 (al final) | **Hecho** (commit `1250208`: `routes/proveedores.js` con `validarJWT`; `controllers/proveedores.js` valida traversal y `Documentos` del proveedor, sirve `attachment` + `nosniff`; tests `tests/documentos.test.js` 401/200/404/traversal; frontend `10fed86` en `fix/VULN-002-frontend-documentos` con fetch+blob desplegable antes) | FE-007/FE-008 |
| VULN-003 | Escalada: usuario puede ponerse `rol:admin` | Crítica | B2 | **Hecho** (commit `0165c3b`: lista blanca en `updateUser` — no admin solo puede cambiar `nombre`; ignorados `rol`, `activo`, `requiereActivacion`, `tokenActivacion`, `passwordHash`; tests `tests/usuarios-rol.test.js` 5 casos) | FE-003 |
| VULN-004 | Secreto JWT por defecto en código | Crítica | B1 | **Hecho** (commit `3e91ee2`: `config/jwt.js` con mínimo 32 caracteres, sin fallback, validación al arrancar, tests en `tests/jwt-jwt.test.js`; falta rotar `JWT_SECRET` en producción = fuera del código) | 🔵 `JWT_SECRET` real en producción antes de desplegar |
| VULN-005 | Credenciales reales en historial Git (`.env`) | Crítica | — | **Fuera del código** (rotar y purgar historial) | 🔵 TI/infra |
| VULN-006 | Tokens invitación sin expiración, reutilizables, sobrescritura | Alta | B1 | **Hecho** (commit `d5739ed`: `getSupplierByToken` valida expiración 15 días + transición por `fechaRegistroInicial` si no hay fecha; `completarRegistro` rechaza sobrescribir otra razón social; sin invalidar al primer uso; tests `tests/invitaciones.test.js`) | FE-002 |
| VULN-007 | Tokens y secretos impresos en logs | Alta | B2 | **Hecho** (commit `d74a411`: eliminados logs con `accessToken`, invitación, activación, `tokenRegistro/Actualizacion`, `skipToken` y `datos recibidos`; `morgan('combined')` → `:method :status` sin URL; tests `tests/logs-sensibles.test.js`) | FE-010 |
| VULN-008 | Dependencias con vulnerabilidades (21 avisos) | Media | B3 | **Hecho** (commit `81db116`: `npm audit fix` + `express@5.3.0`, `axios@1.21.1`, `multer@2.5.0`, `nodemailer@10.4.0`; `npm audit --audit-level=high` sin altas/críticas; quedan 2 moderadas solo dev vía `nodemon/minimatch`; tests `tests/auditoria-dependencias.test.js` 2 casos) | FE-006 (paralelo) |
| VULN-009 | Sin rate limiting (fuerza bruta/DoS) | Media | B2 | **Hecho** (commit `47beaf6`: `express-rate-limit@8.7.3`; login/activar 10/15 min, global 300/min, búsqueda/token 30/min; tests `tests/limite-peticiones.test.js` con app aislada por test) | FE-005 — **Cubierta por la misma corrección** |
| VULN-010 | Login no verifica cuenta activa | Media | B2 | **Hecho** (commit `4a876f7`: `login` rechaza con 401 genérico si `activo===false`, `requiereActivacion===true` o sin `passwordHash`; no bloquea por ausencia de `activo`; tests `tests/login-activa.test.js` 5 casos) | FE-005 |
| VULN-011 | Mass assignment al completar registro | Media | B2 | **Hecho** (commit `a8355ea`: lista blanca de 24 campos del formulario en `completarRegistro`; tests `tests/completar-lista-blanca.test.js` válido 200 e inyección ignorada) | FE-009 |
| VULN-012 | Inyección HTML en correos | Media | B2 | **Hecho** (commit `82e07e6`: `escapeHtml` local en `services/emailService.js` aplicado a todo valor dinámico en los 8 correos — razón social, representante, NIT/DV, correo, teléfono, comentario, URLs y nombre de bienvenida; tests `tests/correos-escape.test.js` 5 casos) | — |
| VULN-013 | Mensajes de error revelan detalles internos | Media | B2 | **Hecho** (commit `f8856e5`: `utils/errorResponse.js` con genérico + `requestId` (`crypto.randomUUID`), log del detalle solo en servidor; sin campo `error` ni `error.response.data`; `proveedores.js`, `users.js` y manejador global en `app.js`; 400 cron seguro conservado; tests `tests/errores-genericos.test.js` 6 casos) | FE-012 — **Cubierta en coordinación** con FE-012 (mismo commit lógico en ambos repos; frontend después) |
| VULN-014 | Carga directa a SharePoint sin validar tipo/tamaño | Media | B3 | **Hecho** (commits `8d6597b` + `32c0ff0`: `config/uploadLimits.js` único (solo `.pdf`, 10 MB, 10 files); `config/multer.js` estricto; `utils/validacionArchivo.js` con `%PDF-` en 0, `%%EOF` y contenido activo excl. streams `FlateDecode`; `controllers/proveedores.js` valida buffers y manifiesto + post-descarga en completar; `app.js` 400/413 de `multer`; `sharePointServices.js` `conflictBehavior: fail`; tests `tests/cargas-validacion.test.js` 7 + `tests/cargas-disfrazados.test.js` 4) | FE-009 + VULN-F01–F05 |
| VULN-014b (alcance ampliado) | Detección de archivos disfrazados/peligrosos (autorizado por el usuario) | Media | B3 | **Hecho** (rechazo estricto de `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia`, `/OpenAction`, `/AA`; extensión única, sin `..`/rutas, nombre seguro por servidor; `zlib` sin dependencias nuevas; sin guardar rechazados ni loguear contenido; Frontend NO tocado) | FE-009 (UX: `accept="application/pdf"`, aviso 10 MB) + VULN-F01–F05 (misma regla) |
| VULN-015 | Sin cabeceras de seguridad (`helmet`) | Baja | B2 | **Hecho** (commit `8240a99`: `helmet@8.3.0` perfil API en `app.js` — `nosniff`, `frameguard SAMEORIGIN`, `hsts 31536000`, `referrer no-referrer`, sin `X-Powered-By`; sin `CSP`/`CORP`/`COEP`/`COOP` por frontend cross-domain; tests `tests/cabeceras.test.js` 3 casos) | FE-011 (paralelo; FE-011 solo docs/hosting) |
| VULN-016 | Política de contraseñas débil y mensaje incorrecto | Baja | B2 | **Hecho** (commit `5b78d0f`: `controllers/users.js` `activarCuenta` mínimo 12 y mensaje correcto, chequeo de texto; sin complejidad ni HIBP; login no valida longitud; tests `tests/activar-password.test.js` 4 casos) | FE-009 (`ActivarCuenta` pasa a 12 en frontend) |
| VULN-017 | JWT sin algoritmo/emisor/audiencia, sin revocación | Baja | B2 | **Hecho (parcial, revocación pendiente)** (commit `6eac187`: `config/jwt.js` con `HS256` + `modulo-proveedores`/`modulo-proveedores-web`; `controllers/users.js` y `middlewares/validar-jwt.js` firman/verifican con `alg/iss/aud`; tokens viejos se invalidan; tests `tests/jwt-claims.test.js` 4 + helpers actualizados en 7 suites) | FE-001/FE-005 (cookies HttpOnly + logout con revocación real, fase futura) |
| VULN-018 | Tokens de un solo uso expuestos en URLs | Baja | B3 | **Riesgo aceptado** (enlaces mágicos por diseño; se mitiga con expiración/estado, no se eliminan las URLs) | FE-002 |
| VULN-019 | Cron legible por cualquier autenticado | Baja | B1 | **Hecho** (commit `0ef5999`: `routes/proveedores.js` con `validarJWT, esAdmin` en `GET /admin/cron-config`; tests en `tests/cron-config.test.js`: 401 sin token, 403 no admin, 200 admin) | Pieza del frontend que lo pide a todos (FE-003/FE-004) |
| VULN-020 | Subida en memoria sin límite global (DoS) | Baja | B3 | **Hecha (cubierta por VULN-009 + VULN-014)** (rate limiting VULN-009 y límites 10 MB x 10 desde `config/uploadLimits.js` en VULN-014; bajar a 2 MB/5 rompería negocio; riesgo residual aceptado por el usuario) | FE-009 — **Cubierta por la misma corrección** |
| VULN-021 | Dependencias obsoletas o sin uso | Informativa | B3 | **Hecho** (commit `9d4904b`: fuera `crypto`/`mongoose`/`cloudinary`, `node:crypto` nativo, `nodemon@3.1.14`; tests `tests/dependencias-limpias.test.js` 4 casos) | FE-006 |
| VULN-022 | Sin pruebas automatizadas en zonas críticas | Informativa | Lote 0 | **Hecho** (Backend: Vitest+Supertest; Frontend: Vitest existe — la suite rota de Dashboard es línea base, no fallo nuevo) | — |

## Frontend — FE-001 a FE-013

| ID | Título corto | Severidad | Tranche / lote | Estado | Depende de |
|---|---|---|---|---|---|
| FE-001 | JWT en `localStorage` por `paths` obsoleto | Alta | F1 (tras B1) | **Hecho (parcial, opción mínima elegida por el usuario)** (commit `067f191`: `paths` → `pick: ['usuario']` y limpieza del `token` viejo de `auth.store` al arrancar; el token vive solo en memoria y al recargar hay que volver a entrar; cookies HttpOnly fases 1-2 no aplicadas; test `__tests__/usuario-persist.spec.js` 3 casos) | VULN-017/004/010 |
| FE-002 | Token de proveedor persistido en `localStorage` | Media | F1 | **Hecho** (commit `4fd6979`: `persist: true` → `pick: ['razonSocialProveedor']` y limpieza del `tokenRegistro` viejo de `proveedor` al arrancar; el token sigue en memoria hasta recargar pero no se guarda; test `__tests__/proveedor-persist.spec.js` 3 casos) | VULN-006 |
| FE-003 | Guards/roles en `localStorage` manipulable | Media | F1 | **Hecho** (commits `8352609` front + `1f079f6` back: `usuario.js` sin persistencia y limpieza de `auth.store`; `Dashboard.vue` no pide el cron a no admin; `axios.js` avisa 403 sin cerrar sesión; `/resumen` entrega totales a todos y la lista de pre-registros solo a admin, con caché que no filtra; tests `__tests__/usuario-persist.spec.js` 3, `__tests__/Dashboard.spec.js` +1 y `tests/resumen-admin.test.js` 3) | VULN-003/019, VULN-001 |
| FE-004 | Descarga lista completa desde `/buscar` y `/resumen` | Media | F2 | **Hecho** (commits `15f6f8b` front + `376490c` back: `/buscar` exige JWT, pagina de verdad con máximo 200 y ya no devuelve tokens — VULN-001; `/resumen` da totales a todos y la lista solo a admin — FE-003; el reenvío de correos queda solo para admin y pide `/buscar` por páginas de 200; la búsqueda se limita a 200 con aviso; se corrigió la clave `pendientesActualizacion`; tests `__tests__/reenvio-paginado.spec.js` 2 y `__tests__/Dashboard.spec.js` +1. Riesgo residual aceptado: `/buscar` sigue sin `esAdmin` por decisión de negocio, cualquier usuario interno puede traer hasta 200 por página) | VULN-001/019 |
| FE-005 | Sin Entra ID/MFA; logout solo cliente | Media | B2 + F2 | **Decisión mía** (D3: solo mitigaciones esta ronda — rate limit, bloqueo, revocación; Entra ID/MFA fase futura) | VULN-009/010/017 — **Cubierta por VULN-009** (no duplicar) |
| FE-006 | Dependencias frontend con vulnerabilidades | Media | F2 | **Decisión mía** (D4: actualizar) | VULN-008 (paralelo) |
| FE-007 | JWT enviado a URL de documento no validada | Baja | F3 | **Hecho** (commit `1264965`: `utils/urlDocumento.js` arma la URL con el origen de la API y el nombre del documento; `Dashboard.vue` ya no usa `documento.url` y no envía el JWT a hosts externos; tests `__tests__/url-documento.spec.js` 3) | VULN-002 |
| FE-008 | Documentos en pestaña nueva sin `noopener` | Baja | F3 (commit separado antes de desplegar VULN-002) | **Hecho** (commit `783507a`: `window.open(..., 'noopener,noreferrer')` en `Dashboard.vue` y `rel="noopener noreferrer"` en el enlace de `ViewProveedor.vue`) | VULN-F04 |
| FE-009 | Validaciones solo en cliente | Baja | F3 / B3 | **Hecho** (commit `82cf466`: `utils/archivoPdf.js` exige un solo `.pdf` y se usa en `ViewProveedor.vue`; `ActivarCuenta.vue` pasa a mínimo 12 y el medidor se alinea; el control real sigue en el backend: VULN-014/011/016; tests `__tests__/archivo-pdf.spec.js` 3) | VULN-011/014/016 |
| FE-010 | Tokens/PII impresos en consola | Baja | F4 | Pendiente | VULN-007 (paralelo) |
| FE-011 | Sin CSP ni cabeceras propias | Baja | F4 (`docs/cabeceras-seguridad.md`, `.htaccess` en carpeta app) | Pendiente | VULN-015 + 🔵 LiteSpeed/WordPress |
| FE-012 | Errores inconsistentes / mensajes internos | Informativa | F4 / B2 | Pendiente | VULN-013 — **Cubierta en coordinación** |
| FE-013 | URL API hardcodeada; ruta actualización desalineada | Informativa | F5 | **Decisión mía** (D6: `VITE_*` por entorno; D7: frontend a `/actualizacion/:token`) | Contrato de rutas backend |

## VULN-F01–F05 (informe 2026-11-04, fuera del conteo 22+13)

No los incluyo en el total de 35, pero quedan asignados para que no se pierdan: el control real de archivos está en VULN-014 (más VULN-011/016) y VULN-F04 se cierra con VULN-002 + FE-008. La parte de UX de FE-009 quedó hecha (PDF 10 MB, extensión única, contraseña 12).

## Conteo final (35 IDs)

| Estado | Cantidad |
|---|---|
| **Hechas** | **27** (VULN-001, 002, 003, 004, 006, 007, 008, 009, 010, 011, 012, 013, 014, 015, 016, 017, 019, 020, 021, 022 + FE-001 parcial + FE-002 + FE-003 + FE-004 + FE-007 + FE-008 + FE-009) |
| **En curso** | **0** |
| **Pendientes** | **3** |
| **Riesgo aceptado** | **1** (VULN-018) |
| **Decisión mía** | **3** (FE-005, FE-006, FE-013) |
| **Fuera del código** | **1** (VULN-005) |
| **Total** | **35 = 22 + 13** ✅ |

**Verificación:** ningún ID quedó sin fila y ninguna sin lote asignado (en rojo: 0). Las dependencias cruzadas ya resueltas para no duplicar trabajo son **VULN-009 ↔ FE-005** y **VULN-013 ↔ FE-012**.
