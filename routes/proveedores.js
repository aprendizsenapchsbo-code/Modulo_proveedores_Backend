import { Router } from "express";
import { validarJWT, esAdmin, puedeAprobarRegistros, puedeConsultarProveedores, bloquearSoloLectura } from "../middlewares/validar-jwt.js";
import httpProveedor from "../controllers/proveedores.js";
import { upload } from "../config/multer.js";
import { limiteBusqueda, limiteToken } from "../middlewares/rateLimit.js";

const routes = Router();

// Rutas Get (lectura: administradores, oficial_cumplimiento, consulta, usuario)
routes.get("/", validarJWT, puedeConsultarProveedores, httpProveedor.getProveedores)
routes.get('/buscar', limiteBusqueda, validarJWT, puedeConsultarProveedores, httpProveedor.buscarProveedores);
routes.get('/resumen', validarJWT, puedeConsultarProveedores, httpProveedor.getResumen);
routes.get("/verificar-token/:token", limiteToken, httpProveedor.verificarToken)
routes.get("/actualizacion/:token", limiteToken, httpProveedor.getProveedorByUpdateToken)
routes.get("/:razonSocial", validarJWT, puedeConsultarProveedores, httpProveedor.getProveedorId)
routes.get("/:razonSocial/documentos/:nombre", validarJWT, puedeConsultarProveedores, httpProveedor.obtenerDocumentos)

// Rutas Post
routes.post("/registro", validarJWT, esAdmin, httpProveedor.registroProveedor)
routes.post("/registro/completar-registro-carga-directa/:token", limiteToken, upload.array('documentos', 10), httpProveedor.completarRegistro)
routes.post("/solicitar-urls-carga/:token", limiteToken, httpProveedor.solicitarUrlsCarga)
routes.post("/aprobar/pre-registro/:razonSocial", validarJWT, puedeAprobarRegistros, upload.single('evaluacion_riesgos'), httpProveedor.aprobarPreRegistro)
routes.post("/solicitar-cambios/pre-registro/:razonSocial", validarJWT, puedeAprobarRegistros, httpProveedor.solicitarCambiosPreRegistro)
routes.post("/rechazar/pre-registro/:razonSocial", validarJWT, puedeAprobarRegistros, httpProveedor.rechazarPreRegistro)
routes.post("/reenviar-correos", validarJWT, esAdmin, httpProveedor.reenviarCorreos)

// Rutas Put
routes.put("/:razonSocial/solicitar-actualizacion", validarJWT, esAdmin, httpProveedor.solicitarActualizacion)
routes.put("/:token/actualizar-datos-carga-directa", limiteToken, upload.array('documentos', 10), httpProveedor.actualizarDatosProveedor)
routes.put("/:RazonSocial", validarJWT, esAdmin, upload.array('documentos', 10), httpProveedor.actualizarProveedor)
routes.put("/inactivar-proveedor/:razonSocial", validarJWT, esAdmin, httpProveedor.inactivarProveedor)

// Rutas Delete
routes.delete("/:razonSocial", validarJWT, esAdmin, httpProveedor.eliminarProveedor)

// Rutas de node-cron y administración (solo administradores)
routes.get('/admin/seguimiento', validarJWT, esAdmin, httpProveedor.getSeguimientoProveedores)
routes.get('/admin/reporte-proveedores-auditoria', validarJWT, esAdmin, httpProveedor.reporteProveedoresAuditoria)
routes.post('/admin/probar-alerta-debida-diligencia', validarJWT, esAdmin, httpProveedor.probarAlertaDebidaDiligencia)
routes.post('/admin/probar-actualizacion-anual', validarJWT, esAdmin, httpProveedor.probarActualizacionAnualCampana)
routes.get('/admin/cron-config', validarJWT, esAdmin, httpProveedor.obtenerConfiguracionCron)
routes.put('/admin/cron-config', validarJWT, esAdmin, httpProveedor.actualizarConfiguracionCron)

export default routes; 