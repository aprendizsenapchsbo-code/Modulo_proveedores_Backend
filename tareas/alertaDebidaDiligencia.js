import cron from 'node-cron';
import sharePointService from '../services/sharePointServices.js';
import {
    enviarCorreoPreavisoDebidaDiligencia,
    enviarCorreoVencimientoDebidaDiligencia
} from '../services/emailService.js';

function normalizarBooleano(valor) {
    return valor === true || valor === 'true' || valor === 1 || valor === '1';
}

function calcularDiasParaVencimiento(proximaActualizacion, ahora = new Date()) {
    if (!proximaActualizacion) return null;
    const limite = new Date(proximaActualizacion);
    if (Number.isNaN(limite.getTime())) return null;

    const inicioHoy = new Date(ahora);
    inicioHoy.setHours(0, 0, 0, 0);
    const inicioLimite = new Date(limite);
    inicioLimite.setHours(0, 0, 0, 0);

    const msPorDia = 24 * 60 * 60 * 1000;
    return Math.ceil((inicioLimite.getTime() - inicioHoy.getTime()) / msPorDia);
}

function obtenerExpresionCron() {
    // Prioridad: cron completo por env; si no, hora por env; si no, default 08:00 AM diario.
    const cronExp = process.env.CRON_ALERTA_DEBIDA_DILIGENCIA || process.env.ALERTA_DEBIDA_DILIGENCIA_CRON;
    if (cronExp && cron.validate(cronExp)) return cronExp;

    const horaRaw = process.env.ALERTA_DEBIDA_DILIGENCIA_HORA;
    const hora = Number.parseInt(horaRaw, 10);
    if (Number.isInteger(hora) && hora >= 0 && hora <= 23) {
        return `0 ${hora} * * *`;
    }

    return '0 8 * * *';
}

export async function ejecutarAlertasDebidaDiligencia() {
    console.log('[Debida diligencia] Iniciando verificación diaria de alertas...');
    const ahora = new Date();
    const proveedores = await sharePointService.searchSuppliers({});
    let preavisos = 0;
    let vencidos = 0;
    let omitidos = 0;
    let errores = 0;

    for (const proveedor of proveedores || []) {
        try {
            const razonSocial = proveedor?.RazonSocial;
            const correo = proveedor?.CorreoElectronico;
            const proxima = proveedor?.proxima_actualizacion;

            if (!razonSocial || !correo || !proxima) {
                omitidos++;
                continue;
            }

            const dias = calcularDiasParaVencimiento(proxima, ahora);
            if (dias === null) {
                omitidos++;
                continue;
            }

            const preavisoEnviado = normalizarBooleano(proveedor?.preaviso_30_dias_enviado);

            if (dias <= 0) {
                // Vencido: alerta diaria
                await enviarCorreoVencimientoDebidaDiligencia(proveedor);
                await sharePointService.updateSupplier(razonSocial, {
                    dias_para_vencimiento: dias,
                    estado_alerta: 'Vencido'
                });
                vencidos++;
                continue;
            }

            // Vigente
            if (dias <= 30 && !preavisoEnviado) {
                await enviarCorreoPreavisoDebidaDiligencia(proveedor);
                await sharePointService.updateSupplier(razonSocial, {
                    dias_para_vencimiento: dias,
                    estado_alerta: 'Vigente',
                    preaviso_30_dias_enviado: true
                });
                preavisos++;
                continue;
            }

            // Mantener campos de seguimiento actualizados sin enviar correo
            await sharePointService.updateSupplier(razonSocial, {
                dias_para_vencimiento: dias,
                estado_alerta: 'Vigente'
            });
        } catch (error) {
            errores++;
            console.error(`[Debida diligencia] Error procesando ${proveedor?.RazonSocial || 'proveedor desconocido'}:`, error?.message || error);
        }
    }

    const resumen = {
        total: (proveedores || []).length,
        preavisos,
        vencidos,
        omitidos,
        errores,
        fecha: ahora.toISOString()
    };

    console.log('[Debida diligencia] Resumen:', resumen);
    return resumen;
}

let tareaAlertaDebidaDiligencia = null;

export function iniciarAlertaDebidaDiligencia() {
    const expresion = obtenerExpresionCron();
    if (tareaAlertaDebidaDiligencia) {
        tareaAlertaDebidaDiligencia.stop();
    }

    tareaAlertaDebidaDiligencia = cron.schedule(expresion, () => {
        ejecutarAlertasDebidaDiligencia().catch((error) => {
            console.error('[Debida diligencia] Error en ejecución programada:', error?.message || error);
        });
    }, {
        scheduled: true,
        timezone: 'America/Bogota'
    });

    console.log(`[Debida diligencia] Cron programado: ${expresion} (America/Bogota)`);
    return expresion;
}

export function obtenerExpresionAlertaDebidaDiligencia() {
    return obtenerExpresionCron();
}

// Iniciar al cargar el módulo
try {
    iniciarAlertaDebidaDiligencia();
} catch (error) {
    console.error('[Debida diligencia] No se pudo iniciar el cron:', error?.message || error);
}
