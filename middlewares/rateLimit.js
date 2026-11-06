import rateLimit from 'express-rate-limit';

/*
 * VULN-009: límites de peticiones.
 *
 * Se usa la librería express-rate-limit. El límite se aplica por IP
 * (comportamiento por defecto). No se activa `trust proxy` a ciegas: si el
 * servicio está detrás de un proxy, la IP vista es la del proxy y hay que
 * configurarlo a una IP/subred conocida (ver auditoría VULN-008/VULN-009).
 */

function respuestaLimite(msg) {
    return (req, res) => {
        res.status(429).json({ success: false, msg });
    };
}

// Global: frena abusos generales de la API.
export const limiteGlobal = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    handler: respuestaLimite('Demasiadas peticiones, intente más tarde')
});

// Login: 10 intentos fallidos cada 15 min por IP.
// skipSuccessfulRequests: un login correcto no consume el cupo.
export const limiteLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: respuestaLimite('Demasiados intentos de inicio de sesión, intente más tarde')
});

// Activación de cuenta: mismo ritmo que login (es un endpoint público con token).
export const limiteActivar = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: respuestaLimite('Demasiados intentos, intente más tarde')
});

// Endpoints caros o sensibles (recorren SharePoint o emiten enlaces).
export const limiteBusqueda = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: respuestaLimite('Demasiadas búsquedas, intente más tarde')
});

export const limiteToken = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: respuestaLimite('Demasiadas peticiones, intente más tarde')
});
