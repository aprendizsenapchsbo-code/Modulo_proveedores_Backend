import crypto from 'node:crypto';

/*
 * VULN-013: respuestas 500/400 genéricas sin filtrar detalles internos.
 * El detalle del error queda solo en el log del servidor, correlacionado
 * con el requestId que se devuelve al cliente.
 */
export const responderError = (res, error, { status = 500, msg = 'Error interno del servidor' } = {}) => {
    const requestId = crypto.randomUUID();
    console.error(`[${requestId}]`, error);
    return res.status(status).json({
        success: false,
        msg,
        requestId
    });
};
