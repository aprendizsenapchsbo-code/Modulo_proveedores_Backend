/**
 * Secreto JWT de la aplicación (VULN-004).
 *
 * Exigencia: debe venir siempre de una variable de entorno `JWT_SECRET` y
 * tener al menos 32 caracteres. No se permite ningún valor por defecto: si el
 * servidor arranca sin una clave real, lo hace fallar de inmediato en lugar de
 * firmar tokens con un secreto conocido.
 *
 * REQUISITO DE DESPLIEGUE (ver docs/requisitos-despliegue.md):
 * verificar que `JWT_SECRET` exista en producción y tenga 32+ caracteres
 * ANTES de desplegar esta versión, y rotarlo.
 */

const MIN_JWT_SECRET_LENGTH = 32;
const ENTORNO_PRUEBAS = 'test';

// VULN-017: emisor y audiencia fijos para acotar el uso del token.
export const JWT_ISSUER = normalizar(process.env.JWT_ISSUER) || 'modulo-proveedores';
export const JWT_AUDIENCE = normalizar(process.env.JWT_AUDIENCE) || 'modulo-proveedores-web';
export const JWT_ALGORITHM = 'HS256';

function normalizar(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

function exigirOpcionSegura(nombreClave) {
    const clave = normalizar(process.env[nombreClave]);

    if (!clave) {
        throw new Error(
            `Falta la variable de entorno ${nombreClave}. ` +
            `El servidor no puede arrancar sin un secreto real de JWT. ` +
            `Configúrelo en el entorno de despliegue (${nombreClave}) y vuelva a intentar.`
        );
    }

    if (clave.toLowerCase() === 'clavesupersegura') {
        throw new Error(
            `La variable ${nombreClave} todavía contiene el valor por defecto que antes venía en el código. ` +
            `Ese valor es público: rótelo por un secreto aleatorio de al menos ${MIN_JWT_SECRET_LENGTH} caracteres ` +
            `y vuelva a intentar.`
        );
    }

    if (clave.length < MIN_JWT_SECRET_LENGTH) {
        throw new Error(
            `La variable ${nombreClave} es demasiado corta (${clave.length} caracteres). ` +
            `Se exige un mínimo de ${MIN_JWT_SECRET_LENGTH} caracteres. ` +
            `Genere un secreto aleatorio de al menos ${MIN_JWT_SECRET_LENGTH} caracteres y vuelva a intentar.`
        );
    }

    return clave;
}

let secretoCacheado = null;

/**
 * Devuelve el secreto JWT validado. La primera llamada lo comprueba y lo deja
 * en caché; a partir de ahí se reutiliza.
 */
export function getJwtSecret() {
    if (!secretoCacheado) {
        secretoCacheado = exigirOpcionSegura('JWT_SECRET');
    }
    return secretoCacheado;
}

/**
 * Totales por entorno. En entorno de pruebas se permite usar el secreto de
 * prueba aunque de momento sea corto, porque ese entorno usa valores falsos y
 * nunca toca producción.
 */
export function esEntornoPruebas() {
    return normalizar(process.env.NODE_ENV) === ENTORNO_PRUEBAS;
}

/**
 * Comprueba que la configuración de JWT sea válida. Se llama una vez al
 * arrancar; si falla, el proceso termina antes de escuchar peticiones.
 */
export function validarEnvJwt() {
    return exigirOpcionSegura('JWT_SECRET');
}
