# Informe de auditoría de seguridad: Módulo Proveedores Backend

| | |
|---|---|
| **Fecha** | 2026-11-03 |
| **Nivel de riesgo general** | **Crítico** |
| **Total de hallazgos** | 22 (Críticos: 5 · Altos: 2 · Medios: 7 · Bajos: 6 · Informativos: 2) |

---

## 1. Resumen ejecutivo

El backend está bien organizado y usa prácticas correctas en varios puntos (contraseñas con bcrypt, tokens aleatorios con `crypto`, CORS con lista blanca, validación de archivos y saneamiento de nombres). Sin embargo, el estado general de seguridad es **crítico** por la combinación de tres problemas: hay endpoints públicos que entregan la base completa de proveedores y sus tokens de invitación; los documentos confidenciales (RUT, certificaciones bancarias, pasaportes, estados financieros) se pueden descargar sin autenticación; y cualquier usuario con sesión puede cambiarse el rol a administrador desde su propio perfil.

Además, el secreto para firmar los JWT tiene un valor por defecto escrito en el código y hubo un archivo `.env` con credenciales reales dentro del historial de Git. Cualquiera de estos fallos, por separado, puede llevar a robo de datos, suplantación de proveedores o toma total del panel administrativo.

**Qué hacer primero:** cerrar los endpoints públicos (`/api/proveedor/buscar` y la descarga de documentos), bloquear la escalada de rol en `PUT /api/usuario/:email`, eliminar el secreto JWT por defecto, rotar todas las credenciales que estuvieron en Git y dejar de imprimir tokens en los logs.

---

## 2. Alcance y metodología

- **Revisado:**
  - Código completo: `app.js`, `api/`, `config/`, `controllers/`, `middlewares/`, `routes/`, `services/`, `tareas/`, `utils/`.
  - Configuración: `package.json`, `package-lock.json`, `.gitignore`, `.deployment`.
  - Dependencias: `npm audit` (solo lectura) sobre el árbol instalado.
  - Historial de Git: búsqueda de secretos y del archivo `.env`.
- **No revisado:**
  - El frontend (no está en este repositorio), por lo que no se pudo verificar dónde se guardan los JWT ni cómo se renderizan los datos.
  - La configuración real de Azure AD, SharePoint, SMTP/Graph, Vercel/Azure App Service y las variables de entorno de producción.
  - Logs reales, respaldos, red perimetral y pruebas de penetración en ejecución.
- **Método:** lectura manual del código, revisión de configuración, revisión de dependencias con `npm audit`, revisión del historial de Git y checklist por categorías OWASP Top 10.
- **Categorías que no aplican:**
  - Inyección SQL/NoSQL: no hay base de datos relacional en uso (Mongoose está instalado pero no se usa).
  - Inyección de comandos del sistema, `eval`, deserialización insegura, XXE, LDAP/XPath y SSTI: no hay superficie de ese tipo en el código.
  - CSRF clásico: la autenticación viaja en el header `x-token`, no en cookies, por lo que el navegador no la envía automáticamente.
  - Frontend (`localStorage`, `v-html`, SRI): no incluido en este repositorio.
  - Webhooks y GraphQL: no existen en este módulo.

---

## 3. Stack detectado

| Capa | Tecnología |
|---|---|
| Backend | Node.js con ES Modules, Express 5, `morgan`, `cors`, `express-validator` (instalado pero sin uso) |
| Autenticación | JWT (`jsonwebtoken`), bcrypt, tokens aleatorios con `crypto.randomBytes` |
| Base de datos | No hay base de datos tradicional: los datos se guardan como archivos JSON y PDF en SharePoint |
| Servicios externos | Microsoft Graph API / SharePoint, Azure AD (client credentials), SMTP o Microsoft Graph para correo, Cloudinary (sin uso) |
| Tareas programadas | `node-cron` (actualización masiva anual) |
| Archivos | `multer` con almacenamiento en memoria |
| Despliegue / CI-CD | `api/index.js` sugiere Vercel; `.deployment` sugiere Azure App Service. **Por confirmar.** No se detectó pipeline de CI/CD en el repositorio |

---

## 4. Tabla resumen de hallazgos

| ID | Título | Severidad | Archivo | Estado |
|---|---|---|---|---|
| VULN-001 | Endpoint público `/buscar` expone todos los proveedores y sus tokens | Crítica | `routes/proveedores.js:10`, `controllers/proveedores.js:127` | Confirmado |
| VULN-002 | Descarga de documentos sin autenticación (y posible path traversal) | Crítica | `routes/proveedores.js:14`, `controllers/proveedores.js:277` | Confirmado / traversal por confirmar |
| VULN-003 | Escalada de privilegios: un usuario puede cambiarse el rol a admin | Crítica | `controllers/users.js:326`, `services/usersServices.js:483` | Confirmado |
| VULN-004 | Secreto JWT por defecto escrito en el código | Crítica | `middlewares/validar-jwt.js:13,38`, `controllers/users.js:78` | Confirmado (verificar entorno) |
| VULN-005 | Credenciales reales en el historial de Git (`.env`) | Crítica | Historial de Git | Confirmado |
| VULN-006 | Tokens de invitación sin expiración, reutilizables y con sobrescritura de fichas | Alta | `services/sharePointServices.js:610`, `controllers/proveedores.js:572` | Confirmado |
| VULN-007 | Tokens y secretos impresos en logs | Alta | `services/authService.js:52`, `services/emailService.js:72`, `services/usersServices.js:463`, `app.js:52` | Confirmado |
| VULN-008 | Dependencias con vulnerabilidades conocidas (21 avisos) | Media | `package.json`, `package-lock.json` | Confirmado |
| VULN-009 | Ausencia de límite de peticiones (fuerza bruta y DoS) | Media | `routes/users.js:8`, `routes/proveedores.js` | Confirmado |
| VULN-010 | El login no verifica que la cuenta esté activa | Media | `controllers/users.js:30` | Confirmado |
| VULN-011 | Mass assignment al completar el registro del proveedor | Media | `controllers/proveedores.js:646` | Confirmado |
| VULN-012 | Inyección HTML en los correos enviados | Media | `services/emailService.js:111,173,260` | Confirmado |
| VULN-013 | Mensajes de error que revelan detalles internos | Media | `controllers/proveedores.js:119`, `controllers/users.js:95` | Confirmado |
| VULN-014 | Carga directa a SharePoint sin validar tipo ni tamaño real | Media | `controllers/proveedores.js:217`, `services/sharePointServices.js:199` | Confirmado |
| VULN-015 | Faltan cabeceras de seguridad HTTP (`helmet`) | Baja | `app.js` | Confirmado |
| VULN-016 | Política de contraseñas débil y mensaje incorrecto | Baja | `controllers/users.js:236` | Confirmado |
| VULN-017 | JWT sin algoritmo/emisor/audiencia fijos y sin invalidación | Baja | `middlewares/validar-jwt.js:38` | Confirmado |
| VULN-018 | Tokens de un solo uso expuestos en URLs | Baja | `services/emailService.js:77,367`, `app.js:52` | Confirmado |
| VULN-019 | Configuración del cron legible por cualquier usuario autenticado | Baja | `routes/proveedores.js:35` | Confirmado |
| VULN-020 | Subida en memoria sin límite global (DoS) | Baja | `config/multer.js:34` | Confirmado |
| VULN-021 | Dependencias obsoletas o sin uso | Informativa | `package.json:20,25,18` | Confirmado |
| VULN-022 | Sin pruebas automatizadas en zonas críticas | Informativa | `package.json:8` | Confirmado |

---

## 5. Hallazgos detallados

### VULN-001: Endpoint público `/buscar` expone todos los proveedores y sus tokens

| | |
|---|---|
| **Severidad** | Crítica |
| **Categoría** | OWASP A01:2021 Control de acceso roto · CWE-306 / CWE-200 / CWE-639 |
| **Probabilidad de explotación** | Alta |
| **Impacto** | Alto |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Cualquier persona en Internet, sin iniciar sesión, puede pedir la lista completa de proveedores. La respuesta no filtra campos: incluye NIT, correo, teléfono, documentos y, sobre todo, los **tokens secretos** que permiten completar o actualizar el registro de cada proveedor. Es como dejar la llave de cada casa junto al nombre en un listado público.

**Dónde está:**
`routes/proveedores.js:10` y `controllers/proveedores.js:127-148`

**Código vulnerable:**
```js
// routes/proveedores.js:10
routes.get('/buscar', httpProveedor.buscarProveedores); // sin validarJWT

// controllers/proveedores.js:135-140
const resultado = await sharePointService.searchSuppliers(filtros);
res.status(200).json({
    success: true,
    data: resultado,      // objetos completos, con tokenRegistro y tokenActualizacion
    count: resultado.length
});
```

El servicio devuelve el JSON completo leído de SharePoint (`services/sharePointServices.js:348`), que contiene `tokenRegistro`, `tokenActualizacion`, `tokenRegistroExpiracion`, `tokenActualizacionExpiracion`, `Documentos`, datos personales y de contacto.

Además, `GET /api/proveedor/` y `GET /api/proveedor/resumen` solo exigen estar autenticado (cualquier rol) y también devuelven los objetos completos con tokens.

**Cómo podría aprovecharse:**
Un atacante sin cuenta consulta el endpoint, guarda la lista y usa los tokens obtenidos para abrir los enlaces mágicos de registro/actualización de cualquier proveedor. También puede usar los datos para campañas de phishing dirigidas o para descargar documentos confidenciales (ver VULN-002).

**Impacto:**
Exposición masiva de datos personales y empresariales (NIT, correos, teléfonos, representantes legales), y control de los flujos de registro/actualización de todos los proveedores. Puede derivar en suplantación, fraude y alteración de datos.

**Solución recomendada:**
Proteger la ruta, limitarla a administradores y devolver solo los campos necesarios. Nunca devolver tokens en listados.

```js
// routes/proveedores.js
routes.get('/buscar', validarJWT, esAdmin, httpProveedor.buscarProveedores);

// controllers/proveedores.js
const sanitizarProveedor = (p) => {
  const {
    tokenRegistro, tokenActualizacion,
    tokenRegistroExpiracion, tokenActualizacionExpiracion,
    ...publico
  } = p;
  return publico;
};

res.status(200).json({
  success: true,
  data: resultado.map(sanitizarProveedor),
  count: resultado.length
});
```

Aplicar el mismo filtro en `getProveedores` y `getResumen`, y considerar una lista explícita de campos permitidos (DTO) en lugar de devolver el objeto completo.

**Referencias:**
- OWASP Top 10 2021 – A01 Broken Access Control
- CWE-306: Missing Authentication for Critical Function
- CWE-200: Exposure of Sensitive Information to an Unauthorized Actor

---

### VULN-002: Descarga de documentos sin autenticación (y posible path traversal)

| | |
|---|---|
| **Severidad** | Crítica |
| **Categoría** | OWASP A01:2021 Control de acceso roto · CWE-306 / CWE-22 / CWE-200 |
| **Probabilidad de explotación** | Alta |
| **Impacto** | Alto |
| **Estado** | Confirmado el acceso público; path traversal **por confirmar** |

**Qué pasa (en simple):**
Los documentos que suben los proveedores (RUT, cámara de comercio, certificación bancaria, pasaporte del representante, estados financieros) se pueden descargar sin iniciar sesión. Basta conocer la razón social y el nombre del archivo; ambos aparecen en la respuesta del endpoint público de búsqueda.

**Dónde está:**
`routes/proveedores.js:14` y `controllers/proveedores.js:277-303`

**Código vulnerable:**
```js
// routes/proveedores.js:14
routes.get("/:razonSocial/documentos/:nombre", /* validarJWT, */ httpProveedor.obtenerDocumentos);

// controllers/proveedores.js:288-294
const { razonSocial, nombre } = req.params;
const fileBuffer = await sharePointService.downloadFile(razonSocial, nombre);
res.setHeader('Content-Disposition', `inline; filename="${nombre}"`);
res.setHeader('Content-Type', 'application/pdf');
res.send(fileBuffer);
```

Dentro del controlador, la comprobación de administrador está comentada (`controllers/proveedores.js:279-285`).

**Cómo podría aprovecharse:**
Sin autenticación, una persona enumera proveedores con `/api/proveedor/buscar`, toma los nombres de archivo del arreglo `Documentos` y descarga cada PDF. Si el nombre no se valida, también podría intentar rutas con `../` para salir de la carpeta del proveedor y alcanzar otros archivos del drive (por ejemplo, los JSON de usuarios). Esto último **requiere confirmación en un entorno controlado**, porque depende de cómo normalice Microsoft Graph los segmentos `..`.

**Impacto:**
Fuga de documentos con datos financieros, bancarios y de identidad. Si el traversal se confirma, también podría exponerse la carpeta `Usuarios` con hashes de contraseñas y datos de las cuentas.

**Solución recomendada:**
Restaurar la autenticación y autorización, y validar estrictamente el nombre del archivo contra la lista de documentos del proveedor.

```js
// routes/proveedores.js
routes.get("/:razonSocial/documentos/:nombre",
  validarJWT, esAdmin, httpProveedor.obtenerDocumentos);

// controllers/proveedores.js
import path from 'node:path';

const nombreSeguro = path.basename(nombre);
if (nombreSeguro !== nombre || nombre.includes('..')) {
  return res.status(400).json({ success: false, msg: 'Nombre no válido' });
}

const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
const doc = (proveedor?.Documentos || []).find(d => d.nombre === nombreSeguro);
if (!doc) {
  return res.status(404).json({ success: false, msg: 'Documento no encontrado' });
}
```

Además, usar `Content-Disposition: attachment`, no confiar en el nombre que envía el cliente y, si es posible, servir los archivos mediante URLs firmadas de corta duración.

**Referencias:**
- OWASP Top 10 2021 – A01 Broken Access Control
- CWE-22: Improper Limitation of a Pathname to a Restricted Directory (Path Traversal)
- CWE-306: Missing Authentication for Critical Function

---

### VULN-003: Escalada de privilegios: un usuario puede cambiarse el rol a admin

| | |
|---|---|
| **Severidad** | Crítica |
| **Categoría** | OWASP A01:2021 Control de acceso roto · CWE-269 / CWE-915 / CWE-639 |
| **Probabilidad de explotación** | Alta |
| **Impacto** | Alto |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
La ruta para actualizar un usuario permite que cada persona edite su propio perfil, pero no limita qué campos puede cambiar. Un usuario normal puede enviar `"rol": "admin"` en el cuerpo de la petición y convertirse en administrador. También podría reemplazar su propio hash de contraseña por uno que él controle.

**Dónde está:**
`routes/users.js:14`, `controllers/users.js:326-360` y `services/usersServices.js:483-535`

**Código vulnerable:**
```js
// routes/users.js:14
routes.put("/:email", validarJWT, httpUser.updateUser); // no exige admin

// controllers/users.js:332-360
if (req.usuario.rol !== 'admin' && req.usuario.email !== email) {
    return res.status(403).json({ success: false, msg: 'No tienes permisos para esta acción' });
}
const datosActualizar = req.body;              // sin lista blanca
const usuarioActualizado = await usersServices.updateUser(email, datosActualizar);

// services/usersServices.js:512-516
const updateUser = {
    ...oldContent.data,
    ...updateData,                              // puede incluir rol, activo, passwordHash
    updateAt: new Date().toISOString()
};
```

**Cómo podría aprovecharse:**
Cualquier cuenta válida (por ejemplo, un usuario con rol `usuario`) envía una petición a su propio correo con `{"rol":"admin","activo":true}`. El archivo JSON del usuario se sobrescribe y, en la siguiente petición, `validarJWT` vuelve a leer el rol desde SharePoint y ya lo trata como administrador. No se necesita ningún otro fallo.

**Impacto:**
Toma completa del panel: crear/eliminar usuarios, aprobar o rechazar proveedores, solicitar actualizaciones masivas, cambiar la programación del cron, ver y modificar todos los proveedores.

**Solución recomendada:**
Lista blanca de campos según quién hace la petición. Solo un administrador puede cambiar `rol` o `activo`; el usuario solo puede cambiar datos personales y, si cambia contraseña, debe aportar la actual.

```js
// controllers/users.js
const esAdmin = req.usuario.rol === 'admin';
if (!esAdmin && req.usuario.email !== email) {
  return res.status(403).json({ success: false, msg: 'No tienes permisos' });
}

const datos = {};
if (typeof req.body.nombre === 'string') datos.nombre = req.body.nombre;

if (esAdmin) {
  if (['usuario', 'admin'].includes(req.body.rol)) datos.rol = req.body.rol;
  if (typeof req.body.activo === 'boolean') datos.activo = req.body.activo;
}

if (req.body.password) {
  const ok = !esAdmin
    ? await bcrypt.compare(req.body.passwordActual || '', req.usuario.passwordHash)
    : true;
  if (!ok) return res.status(403).json({ success: false, msg: 'Contraseña actual incorrecta' });
  datos.passwordHash = await bcrypt.hash(req.body.password, 12);
}

await usersServices.updateUser(email, datos);
```

Nunca aceptar `passwordHash`, `rol`, `activo`, `email` ni `tokenActivacion` desde el cliente sin comprobación de rol.

**Referencias:**
- OWASP Top 10 2021 – A01 Broken Access Control
- CWE-269: Improper Privilege Management
- CWE-915: Improperly Controlled Modification of Dynamically-Determined Object Attributes

---

### VULN-004: Secreto JWT por defecto escrito en el código

| | |
|---|---|
| **Severidad** | Crítica |
| **Categoría** | OWASP A02:2021 Fallas criptográficas / A07:2021 · CWE-798 / CWE-1188 |
| **Probabilidad de explotación** | Alta (si producción no define `JWT_SECRET`) |
| **Impacto** | Alto |
| **Estado** | Confirmado en código; verificar variable en producción |

**Qué pasa (en simple):**
Si la variable de entorno `JWT_SECRET` no está definida, el sistema firma y valida los tokens con una frase fija que está escrita en el código y es visible para cualquiera que tenga el repositorio. Con esa frase se puede fabricar un token válido para cualquier correo de usuario.

**Dónde está:**
`middlewares/validar-jwt.js:13` y `:38`, y `controllers/users.js:78`

**Código vulnerable:**
```js
// middlewares/validar-jwt.js:13
process.env.JWT_SECRET || 'clavesu****segura'

// middlewares/validar-jwt.js:38
const payload = jwt.verify(token, process.env.JWT_SECRET || 'clavesu****segura');

// controllers/users.js:78
process.env.JWT_SECRET || 'clavesu****segura'
```

**Cómo podría aprovecharse:**
Un atacante que conozca el código (o el valor por defecto) genera un JWT con el correo de un administrador y lo envía en `x-token`. `validarJWT` verifica la firma con la misma frase, busca al usuario en SharePoint y le concede acceso. No hace falta conocer la contraseña.

**Impacto:**
Toma total de cualquier cuenta, incluida la de administrador, con todos los permisos asociados.

**Solución recomendada:**
Obligar a que el secreto exista y sea fuerte; fallar al arrancar si no está configurado.

```js
// config/jwt.js
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET no configurado o demasiado corto');
}
export default JWT_SECRET;

// uso
jwt.verify(token, JWT_SECRET, {
  algorithms: ['HS256'],
  issuer: 'modulo-proveedores',
  audience: 'modulo-proveedores-web'
});
```

Rotar el secreto actual, usar al menos 32 bytes aleatorios y no reutilizarlo en otros sistemas.

**Referencias:**
- OWASP Top 10 2021 – A07 Identification and Authentication Failures
- CWE-798: Use of Hard-coded Credentials

---

### VULN-005: Credenciales reales en el historial de Git (`.env`)

| | |
|---|---|
| **Severidad** | Crítica |
| **Categoría** | OWASP A02:2021 / A05:2021 · CWE-798 / CWE-540 |
| **Probabilidad de explotación** | Media (requiere acceso al repositorio o a un clon) |
| **Impacto** | Alto |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
En algún momento se subió al repositorio un archivo `.env` con credenciales reales. Aunque después se borró y se agregó a `.gitignore`, el archivo sigue en el historial: cualquier persona con acceso al repositorio (o a un clon, un fork o una copia de respaldo) puede recuperarlo. El contenido incluía variables de MongoDB, correo, Cloudinary y una llave secreta. Los valores no se reproducen aquí por seguridad.

**Dónde está:**
Historial de Git. Archivo eliminado en el commit `e471f15`; sigue presente en commits anteriores como `56095aa`, `fb184ad`, `a2365d2`, `b16d3c3`, entre otros.

Variables que estuvieron expuestas:
`MONGODB_URI`, `MONGODB_URL`, `LLAVESECRETA`, `EMAIL_USER`, `EMAIL_PASS`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, entre otras.

**Cómo podría aprovecharse:**
Cualquier persona con acceso al historial puede leer la contraseña del correo (para enviar correos suplantando a la empresa), la clave de Cloudinary (para borrar o subir archivos) y la cadena de conexión de MongoDB. Si alguna de esas credenciales sigue vigente, el impacto es directo.

**Impacto:**
Suplantación de correo corporativo, acceso a la cuenta de Cloudinary, acceso a la base de datos si la cadena sigue activa y posible uso de la llave secreta para fabricar tokens si era la misma que se usa hoy.

**Solución recomendada:**
1. **Rotar todas** las credenciales que aparecieron en ese archivo (correo, Cloudinary, MongoDB y cualquier llave secreta).
2. Purgar el archivo del historial con `git filter-repo` o BFG Repo-Cleaner, coordinando con el equipo porque reescribe el historial y obliga a re-clonar.
3. Activar escaneo de secretos en el repositorio (gitleaks/trufflehog) como gancho de pre-commit y en CI.
4. Verificar `.gitignore` (ya incluye `.env`) y usar un gestor de secretos para producción.

```bash
# Ejemplo de purga (coordinar antes con el equipo)
git filter-repo --path .env --invert-paths
git reflog expire --expire=now --all
git gc --prune=now --aggressive
```

**Referencias:**
- OWASP Top 10 2021 – A02 Cryptographic Failures
- CWE-798: Use of Hard-coded Credentials
- CWE-540: Inclusion of Sensitive Information in Source Code

---

### VULN-006: Tokens de invitación sin expiración, reutilizables y con sobrescritura de fichas

| | |
|---|---|
| **Severidad** | Alta |
| **Categoría** | OWASP A01:2021 / A04:2021 · CWE-287 / CWE-613 / CWE-639 |
| **Probabilidad de explotación** | Alta |
| **Impacto** | Alto |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Los enlaces de invitación deberían servir una sola vez y durante 15 días, pero el servidor no revisa ni la expiración ni si el enlace ya se usó al completar el registro. Además, el formulario decide con qué razón social se guarda la ficha, sin comprobar que esa razón social pertenezca a la invitación. Así, un enlace filtrado se puede reutilizar para reemplazar datos una y otra vez, incluso los de otro proveedor.

**Dónde está:**
`services/sharePointServices.js:610-628`, `controllers/proveedores.js:572-704` y `:217-275`

**Código vulnerable:**
```js
// services/sharePointServices.js:610-628
async getSupplierByToken(token) {
  const resultado = await this.getAllSuppliersParallel();
  const all = Array.isArray(resultado) ? resultado : (resultado.data || []);
  const found = all.find(s => s.tokenRegistro === token);
  return found;               // no revisa expiración ni estado
}

// controllers/proveedores.js:646-653
const proveedorCompleto = {
  ...preRegistro,
  ...datos,                   // el cliente elige RazonSocial y otros campos
  estado: 'Invitación_usada',
  estadoProveedor: 'Pre-registro',
  Documentos: documentosGuardados
};
// :667 guarda en la carpeta de la RazonSocial enviada (puede sobrescribir a otro)
```

`verificarToken` sí revisa el estado (`controllers/proveedores.js:317`), pero `solicitarUrlsCarga` y `completarRegistro` no lo hacen.

**Cómo podría aprovecharse:**
Con un token de invitación (por ejemplo, obtenido de VULN-001), una persona completa el registro varias veces, cambia el correo de contacto o envía una razón social existente para sobrescribir la ficha de otro proveedor. También puede pedir URLs de carga para una carpeta ajena y subir archivos arbitrarios. La carpeta temporal se intenta borrar al final, pero el guardado ocurre antes: si el borrado falla, la respuesta es un error 500 aunque los datos ya se hayan sobrescrito.

**Impacto:**
Alteración o pérdida de la información de proveedores existentes, reemplazo de documentos, envío de archivos maliciosos a SharePoint y confusión en el proceso de aprobación.

**Solución recomendada:**
Validar expiración y estado en una sola función, invalidar el token al usarlo, no confiar en la razón social del cliente y comprobar duplicados antes de escribir.

```js
// services/sharePointServices.js
async getSupplierByToken(token) {
  const found = /* búsqueda */;
  if (!found) return null;
  if (found.estado !== 'Invitación_enviada') return null;
  if (!found.tokenRegistroExpiracion) return null;
  if (new Date(found.tokenRegistroExpiracion) < new Date()) return null;
  return found;
}

// controllers/proveedores.js
const razonSocialFinal = preRegistro.RazonSocial || datos.RazonSocial;
const existente = await sharePointService.getSupplierByRazonSocial(razonSocialFinal);
if (existente && existente.tokenRegistro !== token) {
  return res.status(409).json({ success: false, msg: 'La razón social ya está registrada' });
}

const actualizado = {
  ...proveedorCompleto,
  tokenRegistro: null,
  tokenRegistroExpiracion: null
};
```

**Referencias:**
- OWASP Top 10 2021 – A04 Insecure Design
- CWE-613: Insufficient Session Expiration
- CWE-639: Authorization Bypass Through User-Controlled Key

---

### VULN-007: Tokens y secretos impresos en logs

| | |
|---|---|
| **Severidad** | Alta |
| **Categoría** | OWASP A09:2021 Fallas de registro y monitoreo / A02:2021 · CWE-532 / CWE-200 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Alto |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
El sistema escribe en los logs el token de acceso de Azure, los tokens de invitación/actualización de proveedores y los tokens de activación de usuarios. También registra las URLs completas de las peticiones, que llevan esos tokens en la ruta. Quien pueda leer los logs (soporte, proveedor de hosting, una brecha en el recolector de logs) obtiene llaves para actuar como la aplicación o como los proveedores.

**Dónde está:**
`services/authService.js:52`, `services/emailService.js:72`, `services/usersServices.js:463,471`, `app.js:52`

**Código vulnerable:**
```js
// services/authService.js:52
console.log('Token obtenido exitosamente:', this.accessToken);

// services/emailService.js:72
console.log('Token: ', token);

// services/usersServices.js:470-472
const found = all.find(s => {
  console.log(`Comparando con: ${s.tokenActivacion}`); // imprime cada token
  return s.tokenActivacion === token;
});

// app.js:52
app.use(morgan('combined')); // registra la URL completa, con tokens en la ruta
```

**Cómo podría aprovecharse:**
Una persona con acceso a los logs usa el token de Azure para llamar a Microsoft Graph con los permisos de la aplicación (leer/escribir SharePoint) mientras siga vigente, o usa los tokens de invitación para completar/actualizar fichas de proveedores.

**Impacto:**
Acceso no autorizado a SharePoint y a los flujos de proveedores; posible alteración masiva de datos sin necesidad de credenciales de usuario.

**Solución recomendada:**
Eliminar los `console.log` de tokens, aplicar redacción en el logger y evitar los tokens en las URLs.

```js
// authService.js: eliminar la línea que imprime this.accessToken
// emailService.js: eliminar console.log('Token: ', token)
// usersServices.js: eliminar el log dentro del find

// app.js: logger sin query/path sensibles
app.use(morgan(':method :url :status :response-time ms', {
  skip: (req) => /\/(verificar-token|actualizacion|completar-registro|activar)\//.test(req.path)
}));
```

Usar un logger estructurado (pino/winston) con lista de campos redactados (`authorization`, `token`, `password`, `client_secret`).

**Referencias:**
- OWASP Top 10 2021 – A09 Security Logging and Monitoring Failures
- CWE-532: Insertion of Sensitive Information into Log File

---

### VULN-008: Dependencias con vulnerabilidades conocidas

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A06:2021 Componentes vulnerables y desactualizados · CWE-1104 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado (`npm audit`, 2026-11-03) |

**Qué pasa (en simple):**
El proyecto usa 21 versiones de paquetes con avisos de seguridad: 1 crítica, 12 altas y 8 medias. La mayoría son dependencias indirectas, pero hay paquetes directos afectados: `multer` (alta, denegación de servicio), `nodemailer` (media) y `nodemon` (alta, solo desarrollo). También aparece `proxy-addr` como crítica a través de Express, `body-parser` alta y `follow-redirects` alta a través de `axios`.

**Dónde está:**
`package.json` y `package-lock.json`

**Código / versiones relevantes:**
```json
"axios": "^1.16.1",
"express": "^5.2.1",
"multer": "^2.1.1",      // afectado: 2.0.0 - 2.4.0
"nodemailer": "^10.0.15", // afectado: 3.0.0 - 10.1.3
"nodemon": "^1.14.10"     // dev; versión muy antigua (antes era ^3.1.14)
```

**Cómo podría aprovecharse:**
`multer` puede ser usado para provocar denegación de servicio con cargas manipuladas; `body-parser` y `qs` permiten agotar CPU/memoria con cuerpos malformados; `proxy-addr` facilita falsificar la IP si algún día se usa `req.ip` para rate limiting o listas de confianza; `follow-redirects` puede filtrar credenciales en redirecciones.

**Impacto:**
Caída del servicio, agotamiento de recursos y, en el caso de `proxy-addr`, elusión de controles basados en IP si se implementan más adelante.

**Solución recomendada:**
Actualizar dependencias y automatizar la revisión.

```bash
npm audit fix
npm install express@latest axios@latest multer@latest nodemailer@latest
npm install -D nodemon@^3
npm audit --audit-level=high
```

Revisar los cambios de versión mayor, ejecutar pruebas y añadir `npm audit` al pipeline. Mantener el `package-lock.json` versionado (ya lo está).

**Referencias:**
- OWASP Top 10 2021 – A06 Vulnerable and Outdated Components
- CWE-1104: Use of Unmaintained Third Party Components
- Avisos: GHSA-q7qp-rjg7-q26m (multer), GHSA-jqcg-44mw-7w3h (proxy-addr), GHSA-27r3-jxmh-p828 (body-parser)

---

### VULN-009: Ausencia de límite de peticiones (fuerza bruta y DoS)

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A04:2021 / A07:2021 · CWE-307 / CWE-770 |
| **Probabilidad de explotación** | Alta |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
No hay ningún límite de intentos en el login ni en los endpoints que verifican tokens o consultan SharePoint. Se puede probar contraseñas sin parar y también saturar el servidor con peticiones costosas.

**Dónde está:**
`routes/users.js:8`, `routes/proveedores.js:10,15,20,27`, `app.js`

**Código vulnerable:**
```js
// routes/users.js
routes.post("/login", httpUser.login)                 // sin rate limit
routes.post("/activar", httpUser.activarCuenta)       // sin rate limit

// routes/proveedores.js
routes.get('/buscar', httpProveedor.buscarProveedores) // recorre todo SharePoint
routes.get("/verificar-token/:token", httpProveedor.verificarToken)
routes.post("/solicitar-urls-carga/:token", httpProveedor.solicitarUrlsCarga)
```

**Cómo podría aprovecharse:**
Automatizar intentos de contraseña contra cuentas conocidas; llamar repetidamente a `/buscar` (que recorre todas las páginas de SharePoint y lee todos los JSON) para consumir cuota de Microsoft Graph y CPU; o abusar de los endpoints de carga.

**Impacto:**
Fuerza bruta de credenciales, bloqueo o lentitud del servicio y costos por consumo de Graph.

**Solución recomendada:**
Añadir `express-rate-limit` con límites distintos por ruta y bloqueo progresivo por cuenta.

```js
import rateLimit from 'express-rate-limit';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, msg: 'Demasiados intentos, intente más tarde' }
});

routes.post('/login', loginLimiter, httpUser.login);
app.use(rateLimit({ windowMs: 60 * 1000, max: 120 }));
```

Si se despliega detrás de un proxy, configurar `trust proxy` con una IP/subred conocida y no con `true` a ciegas (relacionado con el aviso de `proxy-addr`).

**Referencias:**
- OWASP Top 10 2021 – A07 Identification and Authentication Failures
- CWE-307: Improper Restriction of Excessive Authentication Attempts
- CWE-770: Allocation of Resources Without Limits or Throttling

---

### VULN-010: El login no verifica que la cuenta esté activa

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A07:2021 · CWE-287 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Al iniciar sesión solo se comprueban el correo y la contraseña. No se revisa el campo `activo` ni `requiereActivacion`. Si un administrador desactiva una cuenta (poniendo `activo: false`), esa persona podría seguir entrando mientras conserve su contraseña. Además, una cuenta recién creada y aún no activada (`passwordHash: null`) provoca un error 500 en lugar de un 401 limpio.

**Dónde está:**
`controllers/users.js:30-102`

**Código vulnerable:**
```js
const usuario = await usersServices.getUserByEmail(email);
if (!usuario) { /* 401 */ }

const validarPassword = await bcrypt.compare(password, usuario.passwordHash);
if (!validarPassword) { /* 401 */ }

// falta: if (!usuario.activo || usuario.requiereActivacion) return 401;
```

**Cómo podría aprovecharse:**
Una cuenta desactivada sigue operando; una cuenta invitada que nunca definió contraseña genera errores internos que revelan detalles. No es una toma de cuenta directa, pero rompe el control de acceso esperado.

**Impacto:**
Acceso de cuentas que deberían estar bloqueadas y mensajes internos expuestos.

**Solución recomendada:**
Comprobar el estado antes de comparar y mantener el mensaje genérico.

```js
if (!usuario || !usuario.activo || usuario.requiereActivacion || !usuario.passwordHash) {
  return res.status(401).json({ success: false, msg: 'Email o contraseña incorrectas' });
}
```

Registrar el evento de login fallido (sin la contraseña) para monitoreo.

**Referencias:**
- OWASP Top 10 2021 – A07 Identification and Authentication Failures
- CWE-287: Improper Authentication

---

### VULN-011: Mass assignment al completar el registro del proveedor

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A01:2021 / A04:2021 · CWE-915 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Al completar el registro, el servidor copia **todos** los campos que envía el cliente dentro de la ficha del proveedor. Aunque algunos campos críticos se sobrescriben después, el cliente puede inyectar o modificar otros que deberían ser internos (por ejemplo, fechas, correo, año de registro o el propio token).

**Dónde está:**
`controllers/proveedores.js:572-667`

**Código vulnerable:**
```js
const { archivosSubidos, ...datos } = req.body;

const proveedorCompleto = {
  ...preRegistro,
  ...datos,                    // cualquier campo del cliente entra
  estado: 'Invitación_usada',
  estadoProveedor: 'Pre-registro',
  Documentos: documentosGuardados
};
```

**Cómo podría aprovecharse:**
Un proveedor con enlace válido envía campos no previstos para alterar metadatos de su ficha, saltarse validaciones posteriores o dejar valores inconsistentes que confundan la revisión administrativa.

**Impacto:**
Integridad de los datos y del flujo de aprobación; posibles condiciones inesperadas en procesos posteriores.

**Solución recomendada:**
Definir una lista blanca de campos y validar tipos, longitudes y formatos con `express-validator` (ya está instalado) o un esquema.

```js
const CAMPOS_PERMITIDOS = [
  'Pais', 'NIT', 'DV', 'RazonSocial', 'DireccionNotificacion', 'Telefono',
  'Ciudad', 'CorreoElectronico', 'NombreRepresentante', 'TipoDocumentoRepresentante',
  'NumeroIdentificacion', 'TipoContribuyente', 'TipoProveedor',
  'AutorizaDatosPersonales', 'AutorizaConflictos'
];

const datos = Object.fromEntries(
  Object.entries(req.body).filter(([k]) => CAMPOS_PERMITIDOS.includes(k))
);
```

**Referencias:**
- OWASP Top 10 2021 – A04 Insecure Design
- CWE-915: Improperly Controlled Modification of Dynamically-Determined Object Attributes

---

### VULN-012: Inyección HTML en los correos enviados

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A03:2021 Inyección · CWE-79 / CWE-116 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Los datos que escribe el proveedor (razón social, nombre del representante, NIT) y el comentario del administrador se insertan directamente en el HTML de los correos, sin escapar. Un proveedor puede incluir etiquetas o enlaces maliciosos que se muestran en el correo que recibe el personal interno, lo que facilita phishing con la apariencia de un correo legítimo de la empresa.

**Dónde está:**
`services/emailService.js:111-171`, `:173-216`, `:260-307`, `:366-394`

**Código vulnerable:**
```js
// services/emailService.js:137-149
<td>${RazonSocial || 'N/A'}</td>
<td>${NIT || 'N/A'}-${DV || '0'}</td>
<td>${NombreRepresentante || 'N/A'}</td>
<td>${CorreoElectronico || 'N/A'}</td>

// :284
${comentarioAprobacion || 'No se especificó un motivo...'}
```

**Cómo podría aprovecharse:**
Un proveedor registra una razón social o un nombre con HTML (por ejemplo, un enlace que imita al portal real). El correo de "revisión requerida" llega al administrador con ese contenido y puede inducirlo a hacer clic o a revelar credenciales. No se ejecuta código en el servidor, pero el correo se envía desde el dominio de la empresa y luce legítimo.

**Impacto:**
Phishing dirigido a personal interno y daño reputacional. El riesgo aumenta si el cliente de correo permite imágenes o estilos externos.

**Solución recomendada:**
Escapar todo valor dinámico antes de insertarlo en el HTML y validar los campos en la entrada.

```js
import escapeHtml from 'escape-html';

<td>${escapeHtml(RazonSocial || 'N/A')}</td>
<td>${escapeHtml(NombreRepresentante || 'N/A')}</td>
```

O usar un motor de plantillas con autoescape (EJS, Handlebars, Nunjucks) en lugar de concatenar cadenas.

**Referencias:**
- OWASP Top 10 2021 – A03 Injection
- CWE-79: Improper Neutralization of Input During Web Page Generation

---

### VULN-013: Mensajes de error que revelan detalles internos

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A05:2021 Configuración incorrecta / A09:2021 · CWE-209 / CWE-200 |
| **Probabilidad de explotación** | Alta |
| **Impacto** | Bajo/Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Muchas respuestas de error devuelven el mensaje interno tal cual, e incluso el cuerpo completo de la respuesta de SharePoint. Eso revela rutas, nombres de sitios, identificadores y detalles de la infraestructura que ayudan a un atacante a preparar el siguiente paso.

**Dónde está:**
`controllers/proveedores.js:119-123, 417-422, 691-702, 859-865, 1034-1039`, `controllers/users.js:95-101, 215-222, 314-321`

**Código vulnerable:**
```js
// controllers/proveedores.js:694-701
if (error.response) {
  mensaje = `Error de SharePoint: ${error.response.status} - ${JSON.stringify(error.response.data)}`;
} else if (error.message) {
  mensaje = error.message;
}
res.status(500).json({ success: false, msg: mensaje });

// controllers/users.js:97-101
res.status(500).json({ success: false, msg: "Error al iniciar sesión", error: error.message });
```

**Cómo podría aprovecharse:**
Un atacante provoca errores con entradas inválidas y observa las respuestas para mapear rutas internas, el tenant, el sitio de SharePoint y validaciones. No es explotable por sí solo, pero reduce la incertidumbre.

**Impacto:**
Divulgación de información interna y facilitación de ataques posteriores.

**Solución recomendada:**
Responder siempre con un mensaje genérico y un identificador de correlación; registrar el detalle solo en el servidor.

```js
const requestId = crypto.randomUUID();
console.error(`[${requestId}]`, error);

res.status(500).json({
  success: false,
  msg: 'Error interno del servidor',
  requestId
});
```

Añadir un manejador global de errores en `app.js` y no devolver `error.message` ni `error.response.data` al cliente.

**Referencias:**
- OWASP Top 10 2021 – A05 Security Misconfiguration
- CWE-209: Generation of Error Message Containing Sensitive Information

---

### VULN-014: Carga directa a SharePoint sin validar tipo ni tamaño real

| | |
|---|---|
| **Severidad** | Media |
| **Categoría** | OWASP A05:2021 / A04:2021 · CWE-434 / CWE-770 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
El flujo normal de carga pasa por `multer`, que revisa extensión, tipo MIME y tamaño. Pero el endpoint `solicitar-urls-carga` entrega URLs de carga directa a SharePoint, y el cliente sube el archivo sin que el backend revise el contenido real. Con un enlace de invitación válido se puede subir cualquier archivo, no solo PDF, y reemplazar archivos existentes.

**Dónde está:**
`controllers/proveedores.js:217-275` y `services/sharePointServices.js:199-217`

**Código vulnerable:**
```js
// controllers/proveedores.js:260-267
const nombreSeguro = `${uploadTimestamp}-${i}-${sanitizeFileName(nombreOriginal)}`;
const uploadUrl = await sharePointService.createUploadSession(folderPath, nombreSeguro);
urls.push({ nombre: nombreSeguro, nombreOriginal, tipo, uploadUrl });

// services/sharePointServices.js:208-210
const response = await axios.post(url, {
  "@microsoft.graph.conflictBehavior": "replace"
}, ...);
return response.data.uploadUrl; // el cliente sube lo que quiera
```

**Cómo podría aprovecharse:**
Con un token de invitación (o uno filtrado), una persona pide URLs de carga para una carpeta de proveedor y sube ejecutables, HTML o archivos de gran tamaño. Esos archivos quedan en la biblioteca corporativa y podrían ser abiertos por empleados. La validación de `multer` no se aplica a este camino.

**Impacto:**
Almacenamiento de archivos maliciosos en SharePoint, consumo de espacio y posible propagación de malware dentro de la organización.

**Solución recomendada:**
Preferir la carga a través del backend con validación de bytes mágicos (`file-type`), límite de tamaño y análisis antimalware. Si se mantienen las URLs directas, restringir el tipo y tamaño en el cliente y validar los metadatos después.

```js
import { fileTypeFromBuffer } from 'file-type';

const tipo = await fileTypeFromBuffer(file.buffer);
if (!tipo || tipo.mime !== 'application/pdf') {
  return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
}
```

Además, usar `conflictBehavior: 'rename'` en lugar de `replace` y limitar la cantidad de sesiones por token.

**Referencias:**
- OWASP Top 10 2021 – A04 Insecure Design
- CWE-434: Unrestricted Upload of File with Dangerous Type

---

### VULN-015: Faltan cabeceras de seguridad HTTP (`helmet`)

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A05:2021 · CWE-693 |
| **Probabilidad de explotación** | Baja |
| **Impacto** | Bajo |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
La aplicación no envía cabeceras de seguridad como `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security` ni `Referrer-Policy`. Al ser una API JSON el impacto es menor, pero estas cabeceras reducen el riesgo de clickjacking, sniffing de contenido y fuga de URLs con tokens.

**Dónde está:**
`app.js` (no se usa `helmet`)

**Solución recomendada:**
```js
import helmet from 'helmet';
app.use(helmet());
app.disable('x-powered-by');
```

Añadir `Referrer-Policy: no-referrer` para las páginas que manejan tokens y HSTS en el proxy/CDN.

**Referencias:**
- OWASP Top 10 2021 – A05 Security Misconfiguration
- CWE-693: Protection Mechanism Failure

---

### VULN-016: Política de contraseñas débil y mensaje incorrecto

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A07:2021 · CWE-521 / CWE-521 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Bajo |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Solo se exige que la contraseña tenga al menos 8 caracteres, sin requisitos de complejidad ni comprobación de contraseñas filtradas. Además, el mensaje dice "máximo 8 caracteres" cuando en realidad valida un mínimo, lo que confunde al usuario.

**Dónde está:**
`controllers/users.js:236-241`

**Código vulnerable:**
```js
if (password.length < 8) {
    return res.status(400).json({
        success: false,
        msg: 'La contraseña debe tener máximo 8 caracteres'
    });
}
```

**Cómo podría aprovecharse:**
Contraseñas como `12345678` son aceptadas y resisten poco a un ataque de diccionario, especialmente sin rate limiting (VULN-009).

**Solución recomendada:**
Exigir al menos 12 caracteres, comprobar filtraciones conocidas (HIBP por k-anonymity) y corregir el mensaje.

```js
if (typeof password !== 'string' || password.length < 12) {
  return res.status(400).json({
    success: false,
    msg: 'La contraseña debe tener al menos 12 caracteres'
  });
}
```

Usar bcrypt con costo 12 (hoy usa 10, aceptable pero mejorable) y bloquear las contraseñas más comunes.

**Referencias:**
- OWASP Top 10 2021 – A07 Identification and Authentication Failures
- CWE-521: Weak Password Requirements

---

### VULN-017: JWT sin algoritmo/emisor/audiencia fijos y sin invalidación

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A02:2021 / A07:2021 · CWE-347 / CWE-613 |
| **Probabilidad de explotación** | Baja |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
`jwt.verify` no fija el algoritmo permitido, ni el emisor, ni la audiencia. Tampoco existe un mecanismo para invalidar un token antes de que expire (no hay logout real). Si un token se filtra, sigue siendo válido hasta una hora aunque se cambie la contraseña.

**Dónde está:**
`middlewares/validar-jwt.js:38` y `controllers/users.js:71-80`

**Código vulnerable:**
```js
const payload = jwt.verify(token, process.env.JWT_SECRET || 'clavesu****segura');
// falta: { algorithms: ['HS256'], issuer, audience }
```

**Cómo podría aprovecharse**
Un token robado se reutiliza hasta su expiración. Fijar el algoritmo evita ataques de confusión de algoritmo si en el futuro se usan claves públicas.

**Impacto**
Ventana de uso de tokens robados y menor control sobre la sesión.

**Solución recomendada:**
Fijar algoritmo, emisor y audiencia; agregar una versión de token por usuario o una lista de revocación para logout y cambio de contraseña.

```js
jwt.verify(token, JWT_SECRET, {
  algorithms: ['HS256'],
  issuer: 'modulo-proveedores',
  audience: 'modulo-proveedores-web'
});
```

**Referencias:**
- OWASP Top 10 2021 – A02 Cryptographic Failures
- CWE-347: Improper Verification of Cryptographic Signature

---

### VULN-018: Tokens de un solo uso expuestos en URLs

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A02:2021 / A09:2021 · CWE-598 / CWE-532 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Los tokens de invitación, actualización y activación viajan en la ruta o en el query string del enlace. Eso hace que queden en el historial del navegador, en el `Referer` si la página carga recursos externos, en proxies y en los logs de acceso (morgan). Un enlace mágico es, en la práctica, una contraseña temporal.

**Dónde está:**
`services/emailService.js:77`, `:318`, `:367`, `controllers/proveedores.js:637`, `app.js:52`

**Código vulnerable:**
```js
// emailService.js:77
const urlFormulario = getUrlFrontend(`formulario-proveedor/${token}`);

// emailService.js:367
const url = getUrlFrontend(`activar-cuenta?token=${tokenActivacion}`);
```

**Cómo podría aprovecharse:**
Si la página del formulario carga una imagen, un script o una fuente de un tercero, el token puede filtrarse en la cabecera `Referer`. También queda en logs y en la barra de direcciones compartida por el usuario.

**Impacto:**
Uso no autorizado de enlaces de registro/actualización/activación.

**Solución recomendada:**
Mantener el token fuera de la URL: enviarlo en el cuerpo de un POST o intercambiar un código corto de un solo uso por el token real. En el frontend, usar `Referrer-Policy: no-referrer`, no cargar recursos de terceros en esas páginas y limpiar la URL después de leer el token.

**Referencias:**
- OWASP Top 10 2021 – A02 Cryptographic Failures
- CWE-598: Use of GET Request Method With Sensitive Query Strings

---

### VULN-019: Configuración del cron legible por cualquier usuario autenticado

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A01:2021 · CWE-200 |
| **Probabilidad de explotación** | Baja |
| **Impacto** | Bajo |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
La ruta que devuelve la expresión del cron solo exige estar autenticado, no ser administrador. Cualquier usuario puede saber cuándo se ejecuta la actualización masiva anual.

**Dónde está:**
`routes/proveedores.js:35`

**Código vulnerable:**
```js
routes.get('/admin/cron-config', validarJWT, httpProveedor.obtenerConfiguracionCron)
```

**Solución recomendada:**
```js
routes.get('/admin/cron-config', validarJWT, esAdmin, httpProveedor.obtenerConfiguracionCron)
```

**Referencias:**
- OWASP Top 10 2021 – A01 Broken Access Control
- CWE-200: Exposure of Sensitive Information

---

### VULN-020: Subida en memoria sin límite global (DoS)

| | |
|---|---|
| **Severidad** | Baja |
| **Categoría** | OWASP A04:2021 · CWE-770 / CWE-400 |
| **Probabilidad de explotación** | Media |
| **Impacto** | Medio |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
`multer` guarda los archivos en memoria y permite hasta 10 archivos de 5 MB por petición. Son 50 MB por solicitud, multiplicados por las peticiones simultáneas. Sin límite de peticiones ni de concurrencia, un atacante puede agotar la memoria del proceso.

**Dónde está:**
`config/multer.js:34-39` y `routes/proveedores.js:19,27,28`

**Código vulnerable:**
```js
export const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }
});
// upload.array('documentos', 10) en tres rutas
```

**Solución recomendada:**
Bajar el límite (por ejemplo, 2 MB y 5 archivos), limitar la concurrencia y añadir rate limiting. Para archivos grandes, usar almacenamiento temporal en disco con limpieza y límites del proxy inverso.

**Referencias:**
- OWASP Top 10 2021 – A04 Insecure Design
- CWE-770: Allocation of Resources Without Limits or Throttling

---

### VULN-021: Dependencias obsoletas o sin uso

| | |
|---|---|
| **Severidad** | Informativa |
| **Categoría** | OWASP A06:2021 · CWE-1104 |
| **Probabilidad de explotación** | Baja |
| **Impacto** | Bajo |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
Se instalaron paquetes que no se usan o que están obsoletos: `crypto` de npm (un paquete antiguo que no es el módulo nativo de Node), `mongoose` (no hay MongoDB en uso) y `cloudinary` (no se encontró uso). `nodemon` fue bajado a la versión 1.x, muy antigua y con varios avisos de seguridad, aunque solo afecta al entorno de desarrollo.

**Dónde está:**
`package.json:16-29`

**Solución recomendada:**
- Importar `crypto` desde `node:crypto` y quitar el paquete `crypto` de npm.
- Eliminar `mongoose` y `cloudinary` si no se usan.
- Volver a `nodemon@^3` y mantener las dependencias de desarrollo actualizadas.

```bash
npm uninstall crypto mongoose cloudinary
npm install -D nodemon@^3
```

**Referencias:**
- OWASP Top 10 2021 – A06 Vulnerable and Outdated Components

---

### VULN-022: Sin pruebas automatizadas en zonas críticas

| | |
|---|---|
| **Severidad** | Informativa |
| **Categoría** | Calidad / OWASP A04:2021 · CWE-1059 |
| **Probabilidad de explotación** | Baja |
| **Impacto** | Medio (a largo plazo) |
| **Estado** | Confirmado |

**Qué pasa (en simple):**
El script de pruebas solo imprime un error y termina. No hay pruebas de autenticación, autorización, validación ni de los flujos de tokens, que son justamente donde están los fallos críticos. Cualquier cambio futuro puede reintroducir estos problemas sin que nadie lo note.

**Dónde está:**
`package.json:8`

**Código vulnerable:**
```json
"test": "echo \"Error: no test specified\" && exit 1"
```

**Solución recomendada:**
Añadir Jest/Vitest + Supertest con pruebas de matriz de roles y de ciclo de vida de tokens (ver sección 8).

**Referencias:**
- OWASP ASVS v4 – Sección 14 (Testing)

---

## 6. Buenas prácticas ya implementadas

- **CORS con lista blanca:** no se usa `*`; se validan orígenes explícitos y se permiten credenciales solo para ellos (`app.js:14-42`). Correcto.
- **Contraseñas con bcrypt:** no se guardan en texto plano y se comparan con `bcrypt.compare` (`controllers/users.js:60,257`).
- **Tokens aleatorios fuertes:** se usa `crypto.randomBytes(32)` en lugar de `Math.random()` (`controllers/users.js:173`, `controllers/proveedores.js:376,1060`, `tareas/actualizacionMasiva.js:21`).
- **Tokens de actualización de un solo uso:** se anulan al completar la actualización y se verifica su expiración (`controllers/proveedores.js:1000-1001`, `services/sharePointServices.js:643-646`).
- **Activación de cuentas con expiración:** token de 24 horas y limpieza después de usarlo (`controllers/users.js:173-174,250-265`).
- **Mensajes de login genéricos:** no se revela si el correo existe o si la contraseña es incorrecta (`controllers/users.js:53-56,64-67`).
- **Validación de archivos:** filtro por extensión y MIME, límite de 5 MB y almacenamiento en memoria (`config/multer.js`).
- **Saneamiento de nombres:** se eliminan acentos, caracteres prohibidos y se limita la longitud (`controllers/proveedores.js:10-19`).
- **Saneamiento de rutas:** razón social y correo se convierten a caracteres alfanuméricos antes de formar rutas de SharePoint, y cada segmento se codifica con `encodeURIComponent` (`services/sharePointServices.js:16-18,154-167`, `services/usersServices.js:349,394`).
- **Controles de rol en la mayoría de rutas sensibles:** crear/eliminar usuarios, aprobar/rechazar, reenviar correos y cambiar el cron exigen `esAdmin`.
- **Sin superficie de inyección clásica:** no hay SQL, ni `eval`, ni ejecución de comandos, ni deserialización insegura. Las llamadas a Graph usan plantillas con segmentos codificados.
- **`.gitignore` correcto:** incluye `node_modules/`, `.env`, `.vscode` y `.deployment`; hoy no hay `.env` versionado (aunque sí en el historial, ver VULN-005).

---

## 7. Plan de remediación priorizado

### Urgente (esta semana)

- [ ] **VULN-001:** proteger `/buscar` con `validarJWT` + `esAdmin` y dejar de devolver tokens en cualquier listado (`/`, `/resumen`, `/buscar`).
- [ ] **VULN-002:** restaurar autenticación y autorización en la descarga de documentos; validar el nombre contra el arreglo `Documentos` y rechazar `..`.
- [ ] **VULN-003:** lista blanca de campos en `PUT /api/usuario/:email`; solo admin puede cambiar `rol`, `activo` y `passwordHash`.
- [ ] **VULN-004:** eliminar el fallback `'clavesu****segura'`; fallar al arrancar si `JWT_SECRET` no existe y rotarlo.
- [ ] **VULN-005:** rotar correo, Cloudinary, MongoDB y llaves secretas; purgar `.env` del historial con `git filter-repo`/BFG.
- [ ] **VULN-006:** validar expiración y estado del token de invitación; invalidarlo al usarlo; no permitir sobrescribir otra razón social.
- [ ] **VULN-007:** quitar los logs de tokens (Azure, invitación, activación) y filtrar las URLs de morgan.

### Corto plazo (1 a 4 semanas)

- [ ] **VULN-008:** actualizar `express`, `axios`, `multer`, `nodemailer` y `nodemon`; añadir `npm audit --audit-level=high` al CI.
- [ ] **VULN-009:** añadir `express-rate-limit` en login, activación, verificación de tokens y búsqueda; bloqueo progresivo.
- [ ] **VULN-010:** comprobar `activo`, `requiereActivacion` y `passwordHash` antes de permitir el login.
- [ ] **VULN-011:** validar el cuerpo de `completarRegistro` con lista blanca y `express-validator`.
- [ ] **VULN-012:** escapar HTML en todos los correos (`escape-html` o motor con autoescape).
- [ ] **VULN-013:** manejador global de errores con mensaje genérico e ID de correlación.
- [ ] **VULN-014:** validar bytes mágicos y tamaño en las cargas; usar `conflictBehavior: 'rename'`.
- [ ] **VULN-015:** añadir `helmet` y `Referrer-Policy: no-referrer`.
- [ ] **VULN-016:** política de contraseña de 12+ caracteres y mensaje correcto.

### Largo plazo (mejora continua)

- [ ] **VULN-017:** fijar `algorithms`, `issuer` y `audience`; implementar revocación/logout real.
- [ ] **VULN-018:** sacar los tokens de las URLs (POST o código de intercambio de un solo uso).
- [ ] **VULN-019:** exigir `esAdmin` para leer la configuración del cron.
- [ ] **VULN-020:** reducir límites de subida y añadir control de concurrencia.
- [ ] **VULN-021:** limpiar dependencias sin uso y volver a `nodemon@^3`.
- [ ] **VULN-022:** crear suite de pruebas de autenticación/autorización y ejecutarla en CI.
- [ ] Escaneo de secretos (gitleaks/trufflehog) en pre-commit y CI.
- [ ] SAST (Semgrep/CodeQL) y revisión de dependencias automática.
- [ ] Monitoreo y alertas de eventos de seguridad (logins fallidos, accesos 403, descargas masivas).
- [ ] Revisar permisos de la aplicación en Azure AD (mínimo privilegio; evitar permisos de escritura total si no son necesarios).
- [ ] Definir retención y respaldo de los datos en SharePoint, y probar la restauración.

---

## 8. Pruebas recomendadas

- **Matriz de autorización:** para cada ruta, probar sin token, con token de rol `usuario` y con token de rol `admin`; verificar 401/403 donde corresponda. Incluir `/buscar`, descarga de documentos, `/resumen`, `PUT /api/usuario/:email`, cron y aprobaciones.
- **Respuestas sin secretos:** comprobar que ningún listado devuelve `tokenRegistro`, `tokenActualizacion` ni `passwordHash`.
- **Ciclo de vida de tokens:** token expirado, token ya usado y token de otro proveedor deben ser rechazados; completar el registro con una razón social existente debe devolver 409 sin sobrescribir.
- **Mass assignment:** enviar `rol: "admin"` y `passwordHash` en el propio perfil y verificar que no cambian.
- **Rate limiting:** superar el número de intentos y comprobar el bloqueo temporal.
- **Archivos:** subir un PDF falso (renombrado), un archivo de más de 5 MB y uno con nombre `../../x.pdf`; todos deben rechazarse.
- **Descarga:** intentar descargar un documento sin token y con un usuario que no es administrador; debe fallar. Intentar `../` en el nombre y verificar que se rechaza.
- **Inyección en correos:** registrar un proveedor con `<a href="...">` en la razón social y revisar que el correo lo muestra escapado.
- **Dependencias:** ejecutar `npm audit --audit-level=high` en cada PR.
- **Secretos:** ejecutar gitleaks en pre-commit y en CI; fallar si aparece una credencial.

---

## 9. Limitaciones

- Esta auditoría se basa en revisión de código y configuración; **no incluye pruebas de penetración en un entorno en ejecución**.
- No se revisó el frontend, por lo que no se pudo verificar el almacenamiento de JWT, el renderizado de datos ni el manejo de los enlaces mágicos en el navegador.
- No se verificó la configuración real de producción (variables de entorno, permisos de Azure AD, SharePoint, correo, proxy/CDN). Algunos hallazgos dependen de esa configuración, en particular VULN-004.
- El path traversal de VULN-002 está marcado como **por confirmar**; requiere una prueba controlada contra Microsoft Graph.
- `npm audit` refleja el estado del árbol de dependencias al 2026-11-03; pueden aparecer avisos nuevos después.
- No se revisaron logs reales, respaldos ni la infraestructura de despliegue.
- Puede haber vulnerabilidades que no se detectaron. Este informe no garantiza la ausencia de fallos.
