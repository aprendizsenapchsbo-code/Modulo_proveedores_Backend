// app.js
import "dotenv/config"
import './tareas/actualizacionMasiva.js';  // Esto dispara la programación autómatica
import './tareas/alertaDebidaDiligencia.js'; // Cron diario: preaviso 30 días / alerta vencidos
import express from 'express';
import cors from "cors";
import morgan from "morgan";
import compression from "compression";
import users from "./routes/users.js";
import proveedores from "./routes/proveedores.js";
import helmet from "helmet";
import { validarEnvJwt } from "./config/jwt.js";
import { limiteGlobal } from "./middlewares/rateLimit.js";
import { responderError } from "./utils/errorResponse.js";

// VULN-004: sin un secreto JWT real (mínimo 32 caracteres) el servidor debe
// negarse a arrancar con un mensaje claro, en vez de usar una clave por defecto.
// Si esto falla en producción, configure JWT_SECRET y reinicie.
validarEnvJwt();

const app = express();
const PORT = process.env.PORT || 3000;

// VULN-015: cabeceras de seguridad para API cross-domain.
// Sin CSP/CORP/COEP/COOP para no romper el frontend en otro origen.
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
  hidePoweredBy: true,
  noSniff: true,
  frameguard: { action: 'sameorigin' },
  hsts: { maxAge: 31536000, includeSubDomains: true },
  referrerPolicy: { policy: 'no-referrer' }
}));

// 1. Lista blanca de orígenes permitidos
const allowedOrigins = [
  process.env.FRONTEND_URL_PRODUCCION,
  process.env.URL_PRUEBAS,
  'https://www.proveedor.pch-sbo.com',
  'https://proveedor.pch-sbo.com',
  ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://localhost:3000'])
].filter(Boolean); // elimina undefined/null/vacíos

console.log('🌐 Orígenes permitidos por CORS:', allowedOrigins);

// 2. Opciones de CORS
const corsOptions = {
  origin: function (origin, callback) {
    // Permitir peticiones sin origin (Postman, curl, apps móviles, same-origin)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    console.log('❌ CORS bloqueado para origin:', origin);
    return callback(new Error('No permitido por CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  // ⚠️ CLAVE: incluir x-token porque es un header personalizado
  allowedHeaders: ['Content-Type', 'Authorization', 'x-token']
};

// 3. Aplicar CORS
app.use(cors(corsOptions));

// Compresión HTTP para reducir tamaño de respuestas JSON.
app.use(compression());

// Parsear JSON
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Logger HTTP
// VULN-007 / VULN-018: con 'combined' se registra la URL completa (con tokens
// de invitación/actualización/activación en la ruta). Se usa un formato sin
// URL ni query.
app.use(morgan(':method :status :response-time ms'));

// VULN-009: límite global de peticiones por IP.
app.use('/api', limiteGlobal);

// Ruta de salud
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    msg: 'Servidor funcionando correctamente',
    timestamp: new Date().toISOString()
  });
});

app.use("/api/usuario", users);
app.use("/api/proveedor", proveedores);

// VULN-014: errores de multer como 400/413 claros, sin detalle interno.
app.use((error, req, res, next) => {
    if (error?.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ success: false, msg: 'El archivo supera los 10 MB permitidos' });
    }
    if (error?.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ success: false, msg: 'Demasiados archivos en una petición' });
    }
    if (error?.message === 'Solo se permiten archivos PDF') {
        return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
    }
    if (error?.code && String(error.code).startsWith('LIMIT_')) {
        return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
    }
    next(error);
});

// VULN-013: manejador global JSON. Sin exponer stack, mensajes ni cuerpo
// de SharePoint/axios; el detalle queda solo en el log del servidor.
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    return responderError(res, error, { msg: 'Error interno del servidor' });
});

// INICIAR SERVIDOR
app.listen(PORT, () => {
  console.log('Servidor Express iniciando');
  console.log('='.repeat(50));
  console.log(`Puerto ${PORT}`);
  console.log(`Base de datos SharePoint`);
  console.log(`CORS activo para: ${allowedOrigins.join(', ')}`);
});


export default app;