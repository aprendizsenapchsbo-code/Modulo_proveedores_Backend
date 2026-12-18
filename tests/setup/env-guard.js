import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

/*
 * Guardia de entorno para pruebas.
 *
 * Carga .env.test con override para que ningún valor de .env (real) se use
 * durante las pruebas. Después verifica que todas las variables sensibles
 * tengan valores claramente falsos. Si detecta algo que parece una credencial
 * real, aborta la ejecución con un mensaje explícito.
 */

const envPath = fileURLToPath(new URL('../../.env.test', import.meta.url));
const loaded = dotenv.config({ path: envPath, override: true, quiet: true });

if (loaded.error) {
  throw new Error(
    `[TEST GUARD] No se pudo cargar .env.test en ${envPath}.\n` +
    'Crea el archivo con valores falsos antes de ejecutar las pruebas.'
  );
}

const rules = [
  { key: 'NODE_ENV', check: (v) => v === 'test', hint: 'debe ser "test"' },
  { key: 'PORT', check: (v) => v === '0', hint: 'debe ser "0" para no abrir un puerto fijo' },

  { key: 'JWT_SECRET', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'LLAVESECRETA', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'CLIENT_ID', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'CLIENT_SECRET', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'TENANT_ID', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  {
    key: 'MICROSOFT_GRAPH_API',
    check: (v) => v.startsWith('http://127.0.0.1:9'),
    hint: 'debe apuntar a http://127.0.0.1:9 (endpoint local falso)'
  },

  { key: 'SHAREPOINT_SITE_NAME', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'SHAREPOINT_ID_SIG', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'SHAREPOINT_DOCUMENTOS_FOLDER', check: (v) => v.startsWith('Test'), hint: 'debe empezar con "Test"' },

  { key: 'EMAIL_PROVIDER', check: (v) => v === 'smtp', hint: 'debe ser "smtp" (nunca "graph")' },
  { key: 'EMAIL_HOST', check: (v) => ['127.0.0.1', 'localhost'].includes(v), hint: 'debe ser local' },
  { key: 'EMAIL_USER', check: (v) => v.endsWith('@example.test'), hint: 'debe terminar en "@example.test"' },
  { key: 'EMAIL_PASS', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  {
    key: 'EMAIL_NOTIFICACION_EMPRESA',
    check: (v) => v.endsWith('@example.test'),
    hint: 'debe terminar en "@example.test"'
  },
  { key: 'ADMIN_EMAIL', check: (v) => v.endsWith('@example.test'), hint: 'debe terminar en "@example.test"' },

  { key: 'FRONTEND_URL_PRODUCCION', check: (v) => v.startsWith('http://localhost:5173'), hint: 'debe ser local' },
  { key: 'URL_PRUEBAS', check: (v) => v.startsWith('http://localhost:5173'), hint: 'debe ser local' },
  { key: 'URL_PRODUCCION', check: (v) => v.startsWith('http://localhost:5173'), hint: 'debe ser local' },
  { key: 'BACKEND_URL', check: (v) => v.startsWith('http://127.0.0.1'), hint: 'debe ser local' },

  { key: 'MONGODB_URI', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'MONGODB_URL', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'CLOUDINARY_CLOUD_NAME', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'CLOUDINARY_API_KEY', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' },
  { key: 'CLOUDINARY_API_SECRET', check: (v) => v.startsWith('test-'), hint: 'debe empezar con "test-"' }
];

const problems = [];

for (const { key, check, hint } of rules) {
  const value = process.env[key];

  if (value === undefined || value === '') {
    problems.push(`${key}: no está definida en .env.test`);
    continue;
  }

  if (!check(value)) {
    problems.push(`${key}: ${hint}. Valor actual rechazado por seguridad`);
  }
}

if (problems.length > 0) {
  throw new Error(
    '\n[TEST GUARD] Entorno de pruebas inseguro. Se abortan las pruebas para no tocar sistemas reales:\n' +
    problems.map((p) => `  - ${p}`).join('\n') +
    '\n\nRevisa .env.test: todos los valores sensibles deben ser falsos (prefijo "test-").\n'
  );
}
