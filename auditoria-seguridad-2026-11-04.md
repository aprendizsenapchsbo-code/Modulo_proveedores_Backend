# Informe de auditoría de seguridad: Módulo Proveedores Backend — Enfoque subida de documentos “disfrazados”

| | |
|---|---|
| **Fecha** | 2026-11-04 |
| **Nivel de riesgo general** | **Alto** |
| **Total de hallazgos** | 5 (Críticos: 0 · Altos: 2 · Medios: 2 · Bajos: 1 · Informativos: 0) |
| **Alcance** | Solo subida/descarga de documentos por proveedores (disguise/polyglot, scripts maliciosos, bypass de validación) |
| **Relacionado** | Profundiza el VULN-014 del informe del 2026-11-03 |

---

## 1. Resumen ejecutivo

**Sí, existe vulnerabilidad.** Un proveedor (o quien obtenga su token de invitación/actualización) puede subir un archivo malicioso haciéndolo pasar por PDF. No es necesario saber programar: basta que el archivo tenga la extensión `.pdf` y declare el tipo `application/pdf`, aunque por dentro sea HTML, JavaScript, un ejecutable o un PDF con código incrustado.

Hay dos caminos de subida, y los dos tienen el mismo problema de fondo:

1. **Camino “clásico” con `multer`:** solo se revisa la extensión del nombre y el encabezado de tipo que envía el propio cliente. No se mira el contenido real (los primeros bytes `%PDF-` ni el formato del PDF).
2. **Camino “directo” a SharePoint (`solicitar-urls-carga`):** el servidor entrega una URL de carga directa y el archivo sube sin pasar por el servidor. El backend **no ve nunca el contenido**, por lo que no puede saber qué se subió.

El impacto inmediato **no es ejecución de código en este servidor** (los archivos no se escriben al disco, van en memoria y luego a SharePoint, y el servidor no ejecuta nada subido). El impacto real es **otro**: el archivo malicioso quedaría almacenado en la biblioteca corporativa de SharePoint con apariencia de documento oficial del proveedor, y podría ser abierto por personal interno con el sello de “documento oficial”. Los tipos más peligrosos en este contexto no son `.exe` (SharePoint fuerza la extensión `.pdf`), sino **PDF con JavaScript/enlaces engañosos, HTML/SVG disfrazado de PDF y《polyglot》** (un mismo archivo que es PDF válido y HTML a la vez).

**Qué hacer primero:** dejar de confiar en la extensión y en el `Content-Type` declarado; validar los bytes mágicos de PDF (o un parseo real del PDF) en **ambos** caminos, incluido el directo; no aceptar el registro como válido sin confirmar que los archivos subidos a SharePoint son PDFs reales, de tamaño razonable y sin JavaScript sospechoso; y servir los documentos descargados como `attachment` con cabecera `nosniff`.

> Nota: este informe no incluye exploits funcionales. Los escenarios son conceptuales.

---

## 2. Alcance y metodología

- **Revisado:**
  - Subida vía `multer`: `config/multer.js`, su uso en `routes/proveedores.js:19,27,28`.
  - Subida directa: `controllers/proveedores.js:217-275` (`solicitarUrlsCarga`) + `services/sharePointServices.js:199-217` (`createUploadSession`) + `completarRegistro` (`controllers/proveedores.js:572-704`).
  - Actualización con archivos: `controllers/proveedores.js:706-867` (`actualizarProveedor`, solo admin) y `:870-1041` (`actualizarDatosProveedor`, token de actualización).
  - Descarga: `controllers/proveedores.js:277-303` (`obtenerDocumentos`) + `services/sharePointServices.js:559-578` (`downloadFile`).
  - Almacenamiento: `services/sharePointServices.js:220-287` (`saveSupplierData`).
  - Dependencias: `package.json`, `package-lock.json`, línea base `docs/npm-audit-base.txt`.
  - Pruebas existentes: `tests/app.test.js` (no hay pruebas de subida).
- **No revisado:**
  - El frontend que hace la subida (no está en este repo): no se pudo verificar si filtra por extensión/tamaño en el navegador (eso nunca sustituye a la validación del servidor).
  - La configuración de antivirus de SharePoint / Microsoft Defender for SharePoint y las políticas de la biblioteca (p. ej., si bloquea macros, ZIP, etc.). **Por confirmar** en el tenant.
  - Fuzzing dinámico real con archivos maliciosos en un entorno controlado.
- **Método:** lectura de código, revisión de configuración y checklist OWASP/CWE de la skill `code-security-audit`, categorías 5, 9 y 11.
- **Categorías que no aplican a este enfoque:** inyección SQL/NoSQL (no hay BD relacional en uso), inyección de comandos / `eval` / deserialización, CSRF clásico (token en `x-token`, no cookie), JWT detallado, criptografía. Fueron auditadas en el informe del 2026-11-03.

---

## 3. Stack detectado

| Capa | Tecnología |
|---|---|
| Backend | Node.js (ES Modules), Express 5, `morgan`, `cors` |
| Subida de archivos | `multer@^2.1.1` instalado (`2.4.0` en `package-lock.json`) con `memoryStorage()` |
| Almacenamiento | Microsoft SharePoint vía Microsoft Graph API (`axios`): carpetas `Proveedor_{RazonSocial}/{anio}/`, JSON `datos_proveedor.json` + PDFs |
| Autorización en subida | Token de registro/actualización por URL (`:token`) para proveedores; JWT `validarJWT` + `esAdmin` para admin |
| Descarga | `GET /api/proveedor/:razonSocial/documentos/:nombre` con `Content-Type: application/pdf` e `inline` |

---

## 4. Tabla resumen de hallazgos

| ID | Título | Severidad | Archivo | Estado |
|---|---|---|---|---|
| VULN-F01 | Bypass total de validación por carga directa a SharePoint (el backend nunca ve el archivo) | Alta | `controllers/proveedores.js:217-275`, `services/sharePointServices.js:199-217` | Confirmado |
| VULN-F02 | `multer` valida solo extensión y `Content-Type` declarado por el cliente (falsificable, sin magic bytes) | Alta | `config/multer.js:7-31` | Confirmado |
| VULN-F03 | `completarRegistro` acepta un manifiesto de archivos sin verificar que existan ni qué son en SharePoint | Media | `controllers/proveedores.js:602-638` | Confirmado |
| VULN-F04 | Descarga sirve con `inline` + `application/pdf` sin `nosniff` ni validación de firma (riesgo de polyglot/XSS inscrito) | Media | `controllers/proveedores.js:277-303` | Confirmado |
| VULN-F05 | Sin antivirus / entubado de PDF (re-codificación, strip JS), sin validación post-subida; límite amplio por request | Baja | `services/sharePointServices.js:249-286`, `config/multer.js:34-40` | Confirmado / Defender **por confirmar** |

---

## 5. Hallazgos detallados

### VULN-F01: Bypass total de validación por carga directa a SharePoint (el backend nunca ve el archivo)

| | |
|---|---|
| **Severidad** | Alta |
| **Categoría** | OWASP A01:2021 Control de acceso roto · CWE-434 Subida sin restricción de tipo peligroso · CWE-367 / CWE-20 |
| **Probabilidad de explotación** | Alta (con token de invitación/actualización válido, filtrable según auditoría del 2026-11-03) |
| **Impacto** | Alto (malware/phishing dentro de la organización) |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
El proveedor no sube el archivo “por el servidor”, sino directamente a SharePoint con una URL temporal. El servidor solo entrega la URL y luego, cuando el proveedor dice “ya subí estos archivos”, le cree sin comprobar que existan ni que sean PDFs. Es como entregar la copia de una llave a una carpeta y después aceptar una lista de documentos sin abrirlos.

**Dónde está:**
`routes/proveedores.js:20` → `controllers/proveedores.js:217-275` → `services/sharePointServices.js:199-217`. Completa en `completarRegistro`.

**Código vulnerable:**
```js
// controllers/proveedores.js:258-268
for (let i = 0; i < archivos.length; i++) {
    const { nombreOriginal, tipo } = archivos[i]; // tipo viene del cliente
    const nombreSeguro = `${uploadTimestamp}-${i}-${sanitizeFileName(nombreOriginal)}`;
    const uploadUrl = await sharePointService.createUploadSession(folderPath, nombreSeguro);
    urls.push({ nombre: nombreSeguro, nombreOriginal, tipo, uploadUrl });
}
// services/sharePointServices.js:208-216
const response = await axios.post(url, {
    "@microsoft.graph.conflictBehavior": "replace"
}, { headers: { Authorization: `Bearer ${token}` } });
return response.data.uploadUrl;  // el cliente sube lo que quiera, directo a Graph
```
`sanitizeFileName` (`controllers/proveedores.js:10-19`) fuerza la terminación `.pdf`, pero **no inspecciona el contenido**. Y `createUploadSession` se hace con `conflictBehavior: replace`, es decir, permite **sobrescribir** un documento ya existente.

**Cómo podría aprovecharse:**
Un atacante con un token de invitación válido (o filtrado; ver VULN-001/VULN-006/VULN-007 del informe del 2026-11-03: tokens expuestos en `/buscar` y en logs) pide varias URLs y sube archivos que por dentro no son PDFs: un HTML con un formulario falso, un SVG con script, un PDF con JavaScript que intenta robar credenciales, un ejecutable renombrado, etc. Como el nombre se guarda con `.pdf`, SharePoint lo presenta como “documento oficial del proveedor”. Cuando un empleado de la empresa lo abre (preview de SharePoint o descarga), lo haría con confianza. El archivo puede además ser de **tamaño ilimitado** (la sesión de Graph no se limita a 5 MB como `multer`), consumiendo cuota de la biblioteca.

**Impacto:**
- Almacenamiento de contenido malicioso en el tenant corporativo y posible propagación interna (phishing, malware) vía SharePoint.
- Consumo de espacio (DoS de cuota) y sobrescritura de documentos legítimos.
- Avance del atacante: acceso futuro a ingeniería social (“el proveedor te envió esto por el portal oficial”).

**Solución recomendada:**
La opción más segura es **eliminar la carga directa** y usar siempre el camino validado por el backend (`multer` corregido, ver VULN-F02). Si por tamaño o UX se mantiene la carga directa, al menos:

```js
// 1. Atar el tipo y tamaño a la sesión, y validar después en el servidor
//    antes de marcar el registro como válido.
// 2. Antes de completarRegistro, descargar/ inspeccionar cada archivo
//    de SharePoint (magic bytes + parseo PDF) y rechazar si no es PDF.
import { fileTypeFromBuffer } from 'file-type';

for (const doc of documentosSubidos) {
    const buf = await sharePointService.downloadFile(razonSocial, doc.nombre);
    const tipo = await fileTypeFromBuffer(buf);
    if (!tipo || tipo.mime !== 'application/pdf') {
        await sharePointService.deleteSupplierFile(razonSocial, doc.nombre);
        return res.status(400).json({ success: false, msg: 'Documento no es un PDF válido' });
    }
}
// 3. No usar replace: preferir 'rename' o 'fail' y auditar sobrescrituras.
```
Además, validar expiración y estado del token en `getSupplierByToken` (hoy no se comprueba, ver auditoría anterior VULN-006) y limitar el número/duración de sesiones por token.

**Referencias:**
- OWASP Top 10 2021 – A01 Broken Access Control
- CWE-434: Unrestricted Upload of File with Dangerous Type

---

### VULN-F02: `multer` valida solo extensión y `Content-Type` declarado por el cliente (falsificable, sin magic bytes)

| | |
|---|---|
| **Severidad** | Alta |
| **Categoría** | OWASP A05:2021 / A04:2021 · CWE-434 / CWE-20 |
| **Probabilidad de explotación** | Alta (con token o sesión de admin) |
| **Impacto** | Alto (contenido malicioso almacenado como “PDF oficial” en SharePoint) |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Para decidir si un archivo es PDF, el servidor mira dos cosas que controla el atacante: el nombre (`documento.pdf`) y un encabezado que dice “soy PDF”. No mira los bytes reales. Si un HTML se llama `documento.pdf` y declara `Content-Type: application/pdf`, pasa.

Además, `multer` con `fileFilter` se ejecuta solo con los encabezados de la parte multipart **antes** de tener el contenido completo, por lo que incluso si se quisiera, ahí no se puede comprobar el contenido. Haría falta una comprobación **segunda**, con el buffer ya recibido.

**Dónde está:**
`config/multer.js:7-31`, aplicado en las tres rutas de subida de `routes/proveedores.js:19,27,28`.

**Código vulnerable:**
```js
// config/multer.js:7-31
const fileFilter = (req, file, cb) => {
    const validMimes = ['application/pdf', 'application/x-pdf', 'application/octet-stream']; // definido pero NUNCA usado
    const ext = file.originalname.split('.').pop().toLowerCase();
    const isExtValid = (ext === 'pdf' /* || ... */);                     // solo extensión
    const isMimeValid = (file.mimetype === 'application/pdf' /* || ... */); // mimetype del cliente
    if (isExtValid && isMimeValid) cb(null, true);
    else cb(new Error('Solo se permiten archivos en PDF'), false);
};

// config/multer.js:34-39
export const upload = multer({
    storage: multer.memoryStorage(),  // bien: no escribe a disco
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024 } // bien: 5 MB por archivo
});
```

**Por qué es falsificable (conceptual, sin exploit funcional):**
- `file.originalname` y `file.mimetype` vienen del formulario multipart. Cualquier programa de subida los puede poner a voluntad.
- `split('.').pop()` acepta cualquier cosa antes del último punto: `algo.exe.pdf` pasa (la extensión es `pdf`), aunque por dentro sea otra cosa.
- Un PDF real debe empezar con `%PDF-` (los “bytes mágicos”) y tener estructura interna válida. El código no lo comprueba.
- Un *polyglot* PDF/HTML puede ser válido como PDF y aun así mostrar código cuando se interpreta en otro contexto.

**Impacto:**
Mismo que VULN-F01, por esta vía: contenido HTML/JS/SVG o PDF con scripts queda en SharePoint vinculado al proveedor. El daño no es ejecución en el servidor Node (ver §6), sino uso malicioso posterior por empleados y herramientas internas. Permite también subir hasta 10 archivos de 5 MB por request (50 MB).

**Solución recomendada:**
Mantener `fileFilter` como primer filtro barato, pero añadir **segunda validación con el buffer** en cada controlador (`actualizarProveedor`, `actualizarDatosProveedor` y, si se mantiene, `completarRegistro`). Recomendado:

```js
// utils/validacionArchivo.js
import { fileTypeFromBuffer } from 'file-type';
import { PDFDocument } from 'pdf-lib'; // o inspección equivalente

export async function validarPdfReal(buffer) {
    if (!buffer?.length) return false;
    if (!buffer.subarray(0, 5).toString().includes('%PDF-')) return false; // magic bytes
    const tipo = await fileTypeFromBuffer(buffer);
    if (!tipo || tipo.mime !== 'application/pdf') return false;
    try {
        const doc = await PDFDocument.load(buffer, { throwOnInvalidObject: true });
        return doc.getPageCount() > 0;
    } catch { return false; }
}
```

Y en el controlador, tras `multer`:
```js
for (const file of req.files) {
    if (!(await validarPdfReal(file.buffer))) {
        return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
    }
}
```
Ojo: `file-type` solo mira unos pocos bytes; combinarlo con un parseo real del PDF. Además limitar `upload.array('documentos', 5)` (5 archivos, no 10), añadir un manejador de errores de `multer` (hoy un `Error('Solo se permiten PDF')` sin middleware de errores llega como 500 por defecto) y actualizar `multer` a una versión sin el aviso de DoS (`docs/npm-audit-base.txt:91-95` — GHSA-q7qp-rjg7-q26m; instalado `2.4.0`, `package.json: ^2.1.1`).

**Referencias:**
- OWASP: CWE-434
- CWE-434: Unrestricted Upload of File with Dangerous Type · CWE-20

---

### VULN-F03: `completarRegistro` acepta un manifiesto de archivos sin verificar que existan ni qué son en SharePoint

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A04:2021 Diseño inseguro · CWE-20 / CWE-434 |
| **Probabilidad de explotación** | Alta (con token válido) |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
En el flujo directo, el cliente dice “subí estos archivos” enviando una lista con `tipo` y `nombre`, y el servidor guarda esa lista en la ficha sin descargar ni comprobar nada. Si la carga a SharePoint falló, o si se subió otra cosa, el registro igual queda “completado” y pasa a revisión de la empresa con nombres de archivos que pueden no existir o no ser PDFs.

**Dónde está:**
`controllers/proveedores.js:571-704`, en particular `:602-638` y `:666-667`.

**Código vulnerable:**
```js
// 602-619: solo compara nombres de tipo, no contenido
if (!archivosSubidos || !Array.isArray(archivosSubidos) || archivosSubidos.length === 0) { /* 400 */ }
const tiposSubidos = archivosSubidos?.map(a => a.tipo) || [];
const faltantes = tiposRequeridos.filter(t => !tiposSubidos.includes(t));
if (faltantes.length > 0) { /* 400 */ }

// 633-638: confía en nombre/nombreOriginal del cliente para construir URLs
const documentosGuardados = archivosSubidos.map(a => ({
    tipo: a.tipo, nombre: a.nombre, nombreOriginal: a.nombreOriginal,
    url: `.../api/proveedor/${encodeURIComponent(RazonSocial || preRegistro.RazonSocial)}/documentos/${encodeURIComponent(a.nombre)}`
}));

// 666-667: guarda solo el JSON. El chequeo con req.files está comentado (ver 656-664).
await sharePointService.saveSupplierData(proveedorCompleto, null, /* anio */);
```

**Cómo podría aprovecharse:**
Un proveedor puede listar documentos que **nunca subió** (o subir otra cosa por la sesión directa) y completar el registro. El personal de revisión ve una ficha “válida” con enlaces a archivos equivocados o maliciosos. Alternativamente, subir un HTML/SVG disfrazado de PDF confiando en que, como se generó la sesión con un nombre `.pdf`, SharePoint lo aceptará sin que nadie lo revise.

**Impacto:**
Falsos positivos de revisión, pérdida de trazabilidad (qué archivo se subió realmente) y mayor exposición al contenido malicioso (VULN-F01/F02).

**Solución recomendada:**
Verificar en SharePoint cada archivo del manifiesto antes de marcar el registro: que exista, que su tamaño sea razonable y que sea un PDF real (ver snippet de VULN-F01). Cerrar el flujo o rechazar si algo falla; no “pasar” el registro sin validación. Alternativamente, eliminar el manifiesto del cliente y **derivar la lista desde SharePoint** (listar la carpeta del proveedor).

**Referencias:**
- CWE-20: Improper Input Validation

---

### VULN-F04: Descarga sirve con `inline` + `application/pdf` sin `nosniff` ni validación de firma (riesgo de polyglot/XSS inscrito)

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A05:2021 Configuración insegura · CWE-79 / CWE-693 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Cuando se descarga un documento, el servidor dice “es un PDF, muéstralo dentro del navegador” y siempre impone `application/pdf`, diga lo que diga el archivo. No envía la cabecera que prohíbe “adivinar el tipo por el contenido” (`nosniff`) ni obliga a descargarlo como archivo adjunto. Un polyglot PDF/HTML puede, según el navegador/producto que lo abra y su configuración, interpretarse como HTML con scripts, y no como PDF.

**Dónde está:**
`controllers/proveedores.js:277-303`; `services/sharePointServices.js:559-578`.

**Código vulnerable:**
```js
// 288-294
const { razonSocial, nombre } = req.params;
const fileBuffer = await sharePointService.downloadFile(razonSocial, nombre);
res.setHeader('Content-Disposition', `inline; filename="${nombre}"`); // nombre controlado por el cliente
res.setHeader('Content-Type', 'application/pdf');                       // siempre PDF
res.send(fileBuffer);
```
`nombre` no se hace `basename` ni se valida contra la lista de documentos del proveedor (ver también VULN-002 del informe del 2026-11-03 sobre falta de autenticación en esta ruta, que sigue vigente y agrava este punto).

**Impacto:**
XSS almacenado si un lector interprete el contenido como HTML; fuga de información si el archivo es otra cosa; y riesgo de inyección en `Content-Disposition` si el nombre contiene comillas/saltos (Node suele rechazar cabeceras con caracteres inválidos, pero la defensa debe ser explícita).

**Solución recomendada:**
```js
res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(nombre)}"`);
res.setHeader('Content-Type', 'application/pdf');
res.setHeader('X-Content-Type-Options', 'nosniff');
res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
```
Validar `nombre` (sin `../`, sin path, solo el nombre del manifiesto) y exigir JWT/admin como indica el informe anterior. La opción `attachment` fuerza la descarga (el usuario decide abrirla con un lector PDF), que es lo más seguro para documentos sensibles.

**Referencias:**
- CWE-79 / CWE-693: Protection Mechanism Failure

---

### VULN-F05: Sin antivirus / entubado de PDF, sin validación post-subida; límite amplio por request

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A05:2021 · CWE-434 / CWE-770 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Bajo (defensa en profundidad) |
| **Estado** | Confirmado (Defender for SharePoint **por confirmar**) |

**Qué pasa (en simple):**
No se pasa el PDF por ningún antivirus ni se “limpia” (quitar JavaScript, acciones, enlaces externos). Tampoco se vuelve a revisar el archivo una vez guardado en SharePoint. Y `multer` permite 10 archivos de 5 MB por request (50 MB) sin límite global, más la subida directa sin límite (VULN-F01).

**Dónde está:**
`config/multer.js:34-40`; `services/sharePointServices.js:249-286` (sube el `buffer` tal cual con `Content-Type: application/octet-stream`).

**Solución recomendada:**
- Activar y verificar **Microsoft Defender for SharePoint** (antimalware para archivos en reposo) y las políticas de biblioteca (bloquear macros, tipos ejecutables) — **por confirmar** en el tenant.
- Incorporar un escaneo (ClamAV / servicio cloud) como paso previo a marcar el registro como válido.
- Re-codificar los PDFs (abrir y guardar de nuevo, eliminar `/JavaScript`, `/OpenAction`, `/Launch`) para producir un PDF “limpio”. O, como mínimo, rechazar PDFs con JavaScript embebido si el negocio no lo necesita.
- Bajar a 5 archivos de 2–5 MB conforme a los tipos de documento requeridos, añadir rate limiting global y `express.json({ limit })` en `app.js:48`.

**Referencias:**
- OWASP Top 10 2021 – A05 Security Misconfiguration
- CWE-770: Allocation of Resources Without Limits

---

## 6. Buenas prácticas ya implementadas (frente a “archivo disfrazado”)

No todo está mal. Esto **reduce** el riesgo de ejecución en el servidor y en SharePoint:

- **No escribe a disco:** `multer.memoryStorage()` (`config/multer.js:4`) evita path traversal, ejecución desde el servidor y acumulación de archivos en disco. Los buffers se envían a Graph y se liberan con el request.
- **Límite por archivo:** `fileSize: 5 * 1024 * 1024` (`config/multer.js:38`) evita archivos gigantes por esta vía.
- **Superficie reducida:** solo PDF; `xlsx`/`xls` están comentados (`config/multer.js:17,19-21`), lo que evita macros de Excel.
- **Saneamiento de nombre sólido:** `sanitizeFileName` (`controllers/proveedores.js:10-19`) elimina acentos, caracteres prohibidos (`~#%&*{}\\:<>?/|"` y espacios) y **fuerza** `.pdf`, más prefijo `timestamp-índice-` (`:260, :822, :958`). Esto neutraliza `../../etc`, `archivo.exe`, `archivo.pdf.exe` **en el nombre almacenado** (no en el contenido).
- **Nombres algorítmicos de carpeta:** `getSupplierFolderPath` sanitiza con `[^a-zA-Z0-9]` (`services/sharePointServices.js:154-158`), evitando inyección de rutas.
- **Almacenamiento en SharePoint privado**, no en directorio web público ni `static`: no hay URL directa a un `.exe` en el servidor Node.
- **`completarRegistro` no usa `req.files` para guardar** (código comentado `:656-664`): en la práctica ese camino hoy es solo JSON y el archivo ya subió por la sesión directa (lo que es, paradójicamente, el camino sin validación, VULN-F01).

Lo que **falta** es la comprobación del contenido (magic bytes + parseo + antivirus + entubado) en ambos caminos.

---

## 7. Plan de remediación priorizado

### Urgente (esta semana)
- [ ] **VULN-F02:** añadir validación de bytes mágicos + parseo PDF real tras `multer` en `actualizarProveedor` y `actualizarDatosProveedor` (y `completarRegistro` si se mantiene), usando `file-type` + `pdf-lib` como en §5.
- [ ] **VULN-F01/F03:** no marcar el registro como completo sin verificar cada archivo en SharePoint (existe, tamaño, magic bytes, parseo). Si no se puede verificar, desactivar `solicitar-urls-carga` temporalmente y usar solo el camino con `multer`.
- [ ] **VULN-F04:** cambiar descarga a `attachment` + `nosniff` + `CSP: sandbox`, validar `nombre` y restaurar `validarJWT, esAdmin` (ver informe 2026-11-03).

### Corto plazo (1 a 4 semanas)
- [ ] Bajar a 5 archivos, añadir rate-limiting y límite global de body; manejar errores de `multer` con middleware dedicado.
- [ ] Actualizar `multer` y correr `npm audit fix` (aviso DoS GHSA-q7qp-rjg7-q26m en `docs/npm-audit-base.txt:91-95`, `package-lock.json` en `2.4.0`).
- [ ] Activar/verificar Defender for SharePoint + políticas de biblioteca; incorporar ClamAV o servicio antimalware; re-codificar PDFs y rechazar JavaScript embebido.

### Largo plazo (mejora continua)
- [ ] Mantener la carga directa solo si se validan tipo, tamaño y antigüedad de la sesión, y se firma/huella cada archivo subido (hash SHA-256 guardado en `datos_proveedor.json`).
- [ ] Registro de auditoría de subidas (quién, cuándo, hash, resultado de validación) y alertas de archivos rechazados.
- [ ] Firmado de PDF de origen (para evitar sustitución silenciosa) si el flujo lo permite.

---

## 8. Pruebas recomendadas

- **Test de “disfraz” (positivo):** un HTML (`<!DOCTYPE html>...`) guardado como `documento.pdf` con `Content-Type: application/pdf` **debe ser rechazado** (hoy sería aceptado).
- **Test de polyglot:** un archivo que empieza con `%PDF-` pero contiene HTML/SVG después **debe ser rechazado o re-codificado** (o al menos no servido como `inline`).
- **Test de doble extensión:** `algo.exe.pdf` / `algo.pdf.exe` → el nombre guardado debe terminar en `.pdf` y el contenido debe validar como PDF.
- **Test de contenido no-PDF:** un `.txt`, `.exe`, `.zip` renombrado a `.pdf` debe ser rechazado por magic bytes.
- **Test de bypass directo:** pedir URL de carga y subir un no-PDF; `completarRegistro` debe **fracasar** y no marcar el registro como válido.
- **Test de tamaño:** >5 MB por `multer` rechazado; sesión directa de >tamaño permitido rechazada o al menos validada después.
- **Test de PDF con JS:** PDF con `/JavaScript` debe ser detectado como sospechoso (rechazar o limpiar).
- **Test de descarga:** una respuesta de descarga debe llevar `attachment`, `nosniff` y `CSP sandbox`; el `filename` no debe permitir `../` ni comillas.
- **Test de regresión:** PDF legítimo con `%PDF-` y páginas válidas debe pasar (falsos positivos = 0).

---

## 9. Checklist OWASP aplicado (categorías relevantes)

| Categoría | Estado |
|---|---|
| 9. Validación de archivos (CWE-434/22) | ❌ Vulnerable (VULN-F01, F02) |
| 9. Path traversal (`../`) en nombres | ✅ Correcto (saneamiento fuerza `.pdf`, prefijo, `replace` de caracteres) |
| 9. Tamaño máximo | ⚠️ Parcial (5 MB en `multer`, sin límite en carga directa) |
| 5. Cabeceras de seguridad en descarga | ❌ Vulnerable (VULN-F04, falta `nosniff`/CSP) |
| 6. Dependencias (`multer` DoS) | ❌ Vulnerable (GHSA-q7qp-rjg7-q26m) |
| 11. Límite de peticiones / tamaño body | ❌ Vulnerable (sin rate limit, `express.json()` sin límite) |
| 1. Inyección, 2. Autenticación, 3. Autorización — detalle completo | ➖ No aplica a este enfoque (ver informe 2026-11-03) |

---

## 10. Limitaciones

- Esta auditoría es revisión de código; no se envió ningún archivo malicioso a un entorno real ni se probó en producción.
- **Por confirmar:** si Defender for SharePoint escanea en reposo en el tenant de la empresa; si las políticas de la biblioteca bloquean macros, ZIP o tipos ejecutables; y si el frontend limita MIME/tamaño (eso no sustituye la validación del servidor).
- Puede haber vulnerabilidades no detectadas. Este informe **no garantiza** la ausencia de fallos y no sustituye a pruebas de penetración en un entorno controlado.
- Si el proyecto se audita por módulos, lo que queda pendiente de este enfoque es el frontend de carga, el tenant de SharePoint/Graph y los logs de auditoría de subidas.
