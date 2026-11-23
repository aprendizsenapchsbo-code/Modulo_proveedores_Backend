import cron from 'node-cron';
import sharePointService from '../services/sharePointServices.js';
import { enviarCorreoActualizacion, enviarCorreoResumenActualizacion } from '../services/emailService.js';

function normalizarBooleano(valor) {
    return valor === true || valor === 'true' || valor === 1 || valor === '1';
}

function obtenerAnio(fecha) {
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    return Number.isNaN(d.getTime()) ? null : d.getFullYear();
}

function esAbril(fecha = new Date()) {
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    return d.getMonth() === 3; // 0=enero, 3=abril
}

export function obtenerExpresionActualizacionAnual() {
    const cronExp = process.env.CRON_ACTUALIZACION_ANUAL;
    if (cronExp && cron.validate(cronExp)) return cronExp;

    const horaRaw = process.env.ACTUALIZACION_ANUAL_HORA;
    const hora = Number.parseInt(horaRaw, 10);
    const horaFinal = Number.isInteger(hora) && hora >= 0 && hora <= 23 ? hora : 8;

    // Diario durante abril. El control anio_ultima_notificacion_actualizacion evita duplicados.
    return `0 ${horaFinal} * 4 *`;
}

// Compatibilidad con el admin/cron-config existente
export function obtenerExpresion() {
    return expresionGuardada;
}

let tareaProgramada = null;
let expresionGuardada = obtenerExpresionActualizacionAnual();

function programarTarea(expresion) {
    if (tareaProgramada) {
        tareaProgramada.stop();
        tareaProgramada = null;
    }
    if (!cron.validate(expresion)) {
        console.error(`[Actualización anual] Expresión cron inválida: ${expresion}`);
        return false;
    }
    tareaProgramada = cron.schedule(expresion, () => {
        ejecutarActualizacionAnualCampana().catch((error) => {
            console.error('[Actualización anual] Error en ejecución programada:', error?.message || error);
        });
    }, {
        scheduled: true,
        timezone: 'America/Bogota'
    });
    expresionGuardada = expresion;
    console.log(`[Actualización anual] Tarea programada con: ${expresion} (America/Bogota)`);
    return true;
}

async function cargarExpresionInicial() {
    // Prioridad: config guardada por PUT /admin/cron-config > env (respaldo) > default abril
    try {
        const config = await sharePointService.getCronConfig();
        if (config?.expresionCron && cron.validate(config.expresionCron)) {
            return config.expresionCron;
        }
    } catch (error) {
        console.error('[Actualización anual] Error al cargar configuración cron, usando respaldo/env/default:', error?.message || error);
    }

    const envCron = process.env.CRON_ACTUALIZACION_ANUAL;
    if (envCron && cron.validate(envCron)) return envCron;

    const envHora = process.env.ACTUALIZACION_ANUAL_HORA;
    if (envHora !== undefined && envHora !== '') return obtenerExpresionActualizacionAnual();

    return obtenerExpresionActualizacionAnual();
}

(async () => {
    try {
        const expresion = await cargarExpresionInicial();
        programarTarea(expresion);
    } catch (error) {
        console.error('[Actualización anual] Error al iniciar cron, usando por defecto:', error?.message || error);
        programarTarea(obtenerExpresionActualizacionAnual());
    }
})();

export async function cambiarExpresion(nuevaExpresion) {
    if (!cron.validate(nuevaExpresion)) {
        throw new Error('Expresión cron no válida');
    }
    await sharePointService.saveCronConfig({ expresionCron: nuevaExpresion });
    programarTarea(nuevaExpresion);
    return true;
}

export async function ejecutarActualizacionAnualCampana(opciones = {}) {
    const {
        simularAbril = false,
        enviarCorreos = true,
        fechaReferencia = new Date(),
        usuarioEjecucion = null
    } = opciones;

    const ahora = fechaReferencia instanceof Date ? fechaReferencia : new Date(fechaReferencia);
    const anioCampana = ahora.getFullYear();
    const enAbril = esAbril(ahora) || simularAbril === true;

    console.log(`[Actualización anual] Iniciando campaña. simularAbril=${simularAbril} enviarCorreos=${enviarCorreos} fecha=${ahora.toISOString()}`);

    if (!enAbril) {
        return {
            success: true,
            ejecutada: false,
            motivo: 'La campaña anual solo se ejecuta en abril (o con simulación de abril en desarrollo).',
            anioCampana,
            fechaReferencia: ahora.toISOString(),
            totalEvaluados: 0,
            elegibles: 0,
            enviados: 0,
            omitidos: 0,
            errores: 0,
            detalles: []
        };
    }

    const { elegibles, excluidos, totalEvaluados } = await sharePointService.getProveedoresParaActualizacionAnual({
        anioCampana,
        fechaReferencia: ahora,
        incluirMotivos: true
    });

    let enviados = 0;
    let errores = 0;
    const detalles = [];

    for (const proveedor of elegibles) {
        const razonSocial = proveedor?.RazonSocial;
        const correo = proveedor?.CorreoElectronico;
        try {
            if (!razonSocial) {
                detalles.push({ razonSocial: 'Sin razón social', exito: false, motivo: 'Proveedor sin razón social' });
                errores++;
                continue;
            }
            if (!correo) {
                detalles.push({ razonSocial, exito: false, motivo: 'Proveedor sin correo electrónico' });
                errores++;
                continue;
            }

            const crypto = await import('node:crypto');
            const token = crypto.default.randomBytes(32).toString('hex');
            const expiracion = new Date(ahora.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString();

            await sharePointService.updateSupplier(razonSocial, {
                tokenActualizacion: token,
                tokenActualizacionExpiracion: expiracion,
                estadoProveedor: 'Pendiente Actualización',
                anioActualizacionPendiente: String(anioCampana),
                anio_ultima_notificacion_actualizacion: String(anioCampana),
                fechaUltimaNotificacionActualizacion: ahora.toISOString(),
                notificacionActualizacionEnviadaPor: usuarioEjecucion || 'sistema-cron'
            });

            if (enviarCorreos) {
                await enviarCorreoActualizacion(correo, token);
            }

            enviados++;
            detalles.push({
                razonSocial,
                correo,
                exito: true,
                accion: enviarCorreos ? 'Notificado' : 'Token generado (sin envío de correo)',
                anioCampana: String(anioCampana),
                fechaExpiracionEnlace: expiracion
            });
        } catch (err) {
            errores++;
            detalles.push({
                razonSocial: razonSocial || 'Sin razón social',
                correo: correo || null,
                exito: false,
                motivo: err?.message || 'Error desconocido'
            });
            console.error(`[Actualización anual] Fallo para ${razonSocial || 'sin razón social'}:`, err?.message || err);
        }
    }

    const resumen = {
        success: errores === 0,
        ejecutada: true,
        simulada: simularAbril === true,
        envioCorreos: enviarCorreos === true,
        anioCampana,
        fechaReferencia: ahora.toISOString(),
        totalEvaluados,
        elegibles: elegibles.length,
        excluidos: excluidos.length,
        enviados,
        errores,
        detalles: [
            ...detalles,
            ...excluidos.map((e) => ({ razonSocial: e.razonSocial, exito: false, excluido: true, motivo: e.motivo }))
        ]
    };

    if (enviarCorreos) {
        try {
            await enviarCorreoResumenActualizacion({
                exitos: enviados,
                fallos: errores,
                total: elegibles.length
            });
        } catch (error) {
            console.error('[Actualización anual] No se pudo enviar el correo resumen:', error?.message || error);
        }
    }

    console.log('[Actualización anual] Resumen:', {
        anioCampana,
        totalEvaluados,
        elegibles: elegibles.length,
        excluidos: excluidos.length,
        enviados,
        errores,
        simulada: resumen.simulada,
        envioCorreos: resumen.envioCorreos
    });

    return resumen;
}

// Alias de compatibilidad
export async function ejecutarActualizacionAnual() {
    return ejecutarActualizacionAnualCampana({ simularAbril: false, enviarCorreos: true });
}
