import sharePointService from '../services/sharePointServices.js';
import { enviarCorreoRegistro, enviarCorreoActualizacion, enviarCorreoRevisionEmpresa, enviarCorreoAprobacion, enviarCorreoAprobacionActualizacion, enviarCorreoRechazar, enviarCorreoSolicitudCambios } from "../services/emailService.js";
import { buffer } from 'stream/consumers';
import { obtenerExpresion, cambiarExpresion, ejecutarActualizacionAnualCampana } from '../tareas/actualizacionMasiva.js';
import { ejecutarAlertasDebidaDiligencia } from '../tareas/alertaDebidaDiligencia.js';
import { responderError } from '../utils/errorResponse.js';
import { validarArchivoMulter, esNombrePdfValido, esBufferPdfReal, contieneContenidoActivo } from '../utils/validacionArchivo.js';
import { MAX_FILES, MIN_FILE_SIZE_KB, MIN_FILE_SIZE_BYTES, MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from '../config/uploadLimits.js';
import {
    DEPARTAMENTOS_COLOMBIA,
    TIPOS_DOCUMENTO_COLOMBIA,
    TIPOS_DOCUMENTO_EXTERIOR,
    TIPOS_CUENTA_BANCARIA,
    esPaisColombia,
    normalizarDepartamento
} from '../utils/catalogos.js';
import { normalizarRol, ROLES } from '../middlewares/validar-jwt.js';
import { generarReporteProveedoresXlsx, obtenerNombreReporteProveedores } from '../utils/reporteVariablesAuditoria.js'
import { sanitizarObjetoProveedor } from '../utils/sanitizarCampos.js';
import { normalizarResponsabilidadesTributariasRUT } from '../utils/responsabilidadesRUT.js';
import { BlockList } from 'node:net';

let cacheResumen = { data: null, timestamp: 0 };
const CACHE_TTL = 60 * 1000;  // 60 segundos
const invalidarCacheResumen = () => {
    cacheResumen = { data: null, timestamp: 0 };
};

// Función auxiliar para limpiar nombres de archivo para SharePoint
const sanitizeFileName = (fileName) => {
    if (!fileName) return 'documento.pdf';
    let clean = fileName
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // Eliminar acentos
        .replace(/[~#%&*{}\\:<>?/|"\s]/g, '_') // Caracteres prohibidos
        .replace(/[^a-zA-Z0-9._-]/g, '');  // Solo alfanumericos, puntos y guiones

    if (!clean.toLowerCase().endsWith('.pdf')) clean += '.pdf';
    return clean.substring(0, 100);
}

// H-06: no confiar en Host header para construir URLs persistidas.
function obtenerBaseUrlBackend(req) {
    const configurada = (process.env.BACKEND_URL || '').trim().replace(/\/+$/, '');
    if (configurada) return configurada;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('BACKEND_URL no está configurada');
    }
    return `${req.protocol}://${req.get('host')}`;
}

function obtenerTiposDocumentosRequeridos(TipoContribuyente, Pais) {
    // Normalizar: convertir a minusculas y eliminar espacios
    const paisNormalizado = Pais?.trim().toLowerCase() || '';
    const esColombia = paisNormalizado === 'colombia';
    
    const docsAutorizacionesFirmadas = [
        'AUTORIZACION TRATAMIENTO DE DATOS PERSONALES FIRMADA',
        'DECLARACION CONFLICTO DE INTERESES FIRMADA'
    ];

    /* PROVEEDOR DEL EXTERIOR */
    if (!esColombia) {
        // Documentos base comunes para ambos tipos
        const documentosBase = [
            'IDENTIFICACION TRIBUTARIA DEL PAIS ORIGEN (EIN, RFC, VAT ID)',
            'CERTIFICACION BANCARIA (Con SWIFT / BIC / IBAN)',
        ];

        if (TipoContribuyente === 'Persona Jurídica') {
            return [
                ...documentosBase,
                'CERTIFICADO DE EXISTENCIA Y REPRESENTACION LEGAL O EQUIVALENTE AL PAIS',
                'COPIA DEL PASAPORTE DEL REPRESENTANTE LEGAL',
                'ESTADOS FINANCIEROS',
                ...docsAutorizacionesFirmadas
            ];
        } else if (TipoContribuyente === 'Persona Natural') {
            return [
                ...documentosBase,
                'COPIA DEL PASAPORTE O DOCUMENTO DE IDENTIDAD',
                'DECLARACIÓN JURADA DE INGRESOS (si aplica)',
                ...docsAutorizacionesFirmadas
            ];
        }
    }
    /* PROVEEDOR NACIONAL */
    if (esColombia) {
        if (TipoContribuyente === 'Persona Jurídica') {
            return [
                'COPIA DE RUT COMPLETO',
                'COPIA DE CAMARA COMERCIO VIGENTE (Menor a 90 días)',
                'COPIA DE DOCUMENTO DE IDENTIFICACION DEL REPRESENTANTE LEGAL',
                'CERTIFICACION BANCARIA',
                '2 CERTIFICADOS COMERCIALES',
                'ESTADOS FINANCIEROS COMPARATIVOS DE LOS (2) ULTIMOS AÑOS',
                ...docsAutorizacionesFirmadas
            ];
        } else if (TipoContribuyente === 'Persona Natural') {
            return [
                'COPIA DE RUT COMPLETO',
                'COPIA DE DOCUMENTO DE IDENTIFICACION DEL REPRESENTANTE LEGAL',
                'CERTIFICACIÓN BANCARIA',
                ...docsAutorizacionesFirmadas
            ];
        }
    }
    return [];
}

// Etiquetas para los mensajes de validación que ve el proveedor.
const ETIQUETAS_CAMPOS = {
    Pais: 'País',
    TipoContribuyente: 'Tipo de contribuyente',
    TipoDocumentoProveedor: 'Tipo de identificación',
    NIT: 'Número de identificación',
    DV: 'Dígito de verificación',
    RazonSocial: 'Razón social',
    NombreComercial: 'Nombre comercial',
    DireccionNotificacion: 'Dirección de notificación',
    Departamento: 'Departamento',
    Ciudad: 'Ciudad',
    Telefono: 'Teléfono',
    PersonaContactoContable: 'Nombre de la persona contable',
    PersonaContactoContableTelefono: 'Teléfono de la persona contable',
    PersonaContactoContableCorreo: 'Correo electrónico de la persona contable',
    CuentaContablePorPagar: 'Cuenta contable por pagar',
    CuentaContablePorCobrar: 'Cuenta contable por cobrar',
    CuentaContablePorAnticipos: 'Cuenta contable por anticipos',
    ActividadEconomicaCIIU: 'Actividad económica (CIIU)',
    Tesoreria_NumeroCuentaBancaria: 'Número de cuenta bancaria',
    Tesoreria_TipoCuentaBancaria: 'Tipo de cuenta bancaria',
    Tesoreria_NombreBanco: 'Nombre del banco',
    Tesoreria_CodigoSwift: 'Código SWIFT',
    Tesoreria_CodigoABA: 'Código ABA',
    TipoEmpresa: 'Tipo de empresa',
    /* BeneficiarioFinal: 'Beneficiario final',
    RetencionRenta: 'Retención de renta',
    TarifaRenta: 'Tarifa de retención de renta',
    RetencionIVA: 'Retención de IVA',
    TarifaIVA: 'Tarifa de retención de IVA',
    RetencionICA: 'Retención de ICA',
    TarifaICA: 'Tarifa de retención de ICA', */
    TieneAccionistas5: 'Accionistas o socios con participación >= 5%',
    AccionistasSocios: 'Accionistas o socios'
};

const TIPOS_EMPRESA = ['Pública', 'Privada', 'Mixta'];

const limpiarTexto = (valor) => String(valor ?? '').trim();

/* function normalizarSiNo(valor) {
    const v = limpiarTexto(valor).toLowerCase();
    if (v === 'sí' || v === 'si' || v === 'true' || v === '1') return 'Sí';
    if (v === 'no' || v === 'false' || v === '0') return 'No';
    return null;
} */

/* function normalizarTarifa(retencion, tarifa) {
    if (retencion !== 'Sí') return null;
    if (tarifa === '' || tarifa === null || tarifa === undefined) return null;
    const n = Number(String(tarifa).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
} */

function normalizarTextoOpcional(valor) {
    const v = limpiarTexto(valor);
    return v || null;
}

function sumarUnAnioExacto(fechaBase = new Date()) {
    const fecha = new Date(fechaBase);
    const copia = new Date(fecha.getTime());
    copia.setFullYear(copia.getFullYear() + 1);
    return copia;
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

function calcularEstadoAlerta(diasParaVencimiento) {
    if (diasParaVencimiento === null || diasParaVencimiento === undefined) return null;
    return diasParaVencimiento <= 0 ? 'Vencido' : 'Vigente';
}

function calcularCicloDebidaDiligencia(fechaBase = new Date()) {
    const fechaDebida = fechaBase instanceof Date ? fechaBase : new Date(fechaBase);
    const proxima = sumarUnAnioExacto(fechaDebida);
    const dias = calcularDiasParaVencimiento(proxima, fechaDebida);
    return {
        fecha_debida_diligencia: fechaDebida.toISOString(),
        proxima_actualizacion: proxima.toISOString(),
        dias_para_vencimiento: dias,
        estado_alerta: calcularEstadoAlerta(dias),
        preaviso_30_dias_enviado: false
    };
}

function recalcularCamposVencimiento(proveedor = {}, ahora = new Date()) {
    const proxima = proveedor.proxima_actualizacion || null;
    const dias = calcularDiasParaVencimiento(proxima, ahora);
    return {
        ...proveedor,
        dias_para_vencimiento: dias,
        estado_alerta: calcularEstadoAlerta(dias)
    };
}

function esSocioPersonaJuridica(socio = {}) {
    const tipo = limpiarTexto(socio.TipoPersonaSocio || socio.tipoPersonaSocio || socio.TipoSocio || socio.tipoSocio).toLowerCase();
    if (tipo.includes('jur')) return true;
    if (tipo.includes('nat')) return false;
    // Heurística de respaldo: si el campo combinado indica jurídica
    const tipoId = limpiarTexto(socio.TipoNumeroIdentificacion || socio.tipoNumeroIdentificacion).toLowerCase();
    return tipoId.includes('jur');
}

function normalizarBeneficiariosFinales(lista, { requerido = false } = {}) {
    if (!Array.isArray(lista)) return requerido ? [] : [];
    return lista.map((b) => ({
        NombrePersonaNatural: limpiarTexto(b?.NombrePersonaNatural || b?.nombrePersonaNatural),
        TipoNumeroIdentificacion: limpiarTexto(b?.TipoNumeroIdentificacion || b?.tipoNumeroIdentificacion),
        EstructuraTitularidadControl: limpiarTexto(b?.EstructuraTitularidadControl || b?.estructuraTitularidadControl),
        Participacion: b?.Participacion === '' || b?.Participacion === null || b?.Participacion === undefined
            ? null
            : Number(String(b.Participacion).replace(',', '.')),
        Direccion: limpiarTexto(b?.Direccion || b?.direccion),
        CiudadPais: limpiarTexto(b?.CiudadPais || b?.ciudadPais)
    }));
}

function normalizarAccionistasSocios(datos = {}, esPJ = false) {
    if (!esPJ) {
        return { TieneAccionistas5: null, AccionistasSocios: [] };
    }
    // Campo deshabilitado por ahora en formulario (cliente indicó que no es necesario diligenciarlo).
    // Se deja comentada la función normalizarSiNo; aquí se normaliza inline para no romper el flujo.
    // const tiene = normalizarSiNo(datos.TieneAccionistas5);
    const vTiene = limpiarTexto(datos.TieneAccionistas5).toLowerCase();
    const tiene = (vTiene === 'sí' || vTiene === 'si' || vTiene === 'true' || vTiene === '1') ? 'Sí'
        : (vTiene === 'no' || vTiene === 'false' || vTiene === '0') ? 'No'
        : null;
    if (tiene !== 'Sí') {
        return { TieneAccionistas5: tiene, AccionistasSocios: [] };
    }
    const lista = Array.isArray(datos.AccionistasSocios) ? datos.AccionistasSocios : [];
    const socios = lista.map((s) => {
        const socio = {
            RazonSocialNombre: limpiarTexto(s?.RazonSocialNombre || s?.razonSocialNombre || s?.Nombre || s?.nombre),
            TipoPersonaSocio: limpiarTexto(s?.TipoPersonaSocio || s?.tipoPersonaSocio),
            TipoNumeroIdentificacion: limpiarTexto(s?.TipoNumeroIdentificacion || s?.tipoNumeroIdentificacion),
            FechaExpedicion: limpiarTexto(s?.FechaExpedicion || s?.fechaExpedicion),
            Participacion: s?.Participacion === '' || s?.Participacion === null || s?.Participacion === undefined
                ? null
                : Number(String(s.Participacion).replace(',', '.')),
            Direccion: limpiarTexto(s?.Direccion || s?.direccion),
            Ciudad: limpiarTexto(s?.Ciudad || s?.ciudad),
        };
        const requiereBeneficiarios = esSocioPersonaJuridica({ ...s, ...socio });
        socio.BeneficiariosFinales = requiereBeneficiarios
            ? normalizarBeneficiariosFinales(s?.BeneficiariosFinales || s?.beneficiariosFinales, { requerido: true })
            : [];
        return socio;
    });
    return { TieneAccionistas5: tiene, AccionistasSocios: socios };
}

function asignarCuentasContablesPorPais(pais) {
    const esColombia = esPaisColombia(pais) || String(pais || '').trim().toLowerCase() === 'colombia';

    if (esColombia) {
        return {
            CuentaContablePorPagar: '2003-01-001',
            CuentaContablePorCobrar: '1002-01-001',
            CuentaContablePorAnticipos: '1006-02-001'
        };
    }

    // Exterior: cualquier país distinto de Colombia
    return {
        CuentaContablePorPagar: '2003-02-001',
        CuentaContablePorCobrar: '1002-02-001',
        CuentaContablePorAnticipos: '1006-02-003'
    };
}

function normalizarDatosProveedor(datos = {}) {
    const esColombia = esPaisColombia(datos.Pais);
    const tipoDocumento = limpiarTexto(datos.TipoDocumentoProveedor);
    const requiereDV = esColombia && tipoDocumento === 'NIT';
    const swift = limpiarTexto(datos.Tesoreria_CodigoSwift).toUpperCase();
    const aba = limpiarTexto(datos.Tesoreria_CodigoABA);
    const tipoContribuyente = limpiarTexto(datos.TipoContribuyente);
    const esPJ = tipoContribuyente === 'Persona Jurídica';
    const razonSocial = limpiarTexto(datos.RazonSocial);

    /* const retencionRenta = normalizarSiNo(datos.RetencionRenta);
    const retencionIVA = normalizarSiNo(datos.RetencionIVA);
    const retencionICA = normalizarSiNo(datos.RetencionICA); */
    const { TieneAccionistas5, AccionistasSocios } = normalizarAccionistasSocios(datos, esPJ);

    const base = {
        Pais: limpiarTexto(datos.Pais),
        CodigoPais: limpiarTexto(datos.CodigoPais),
        TipoContribuyente: tipoContribuyente,
        TipoDocumentoProveedor: tipoDocumento,
        NIT: limpiarTexto(datos.NIT),
        DV: requiereDV ? limpiarTexto(datos.DV) : null,
        RazonSocial: razonSocial,
        NombreComercial: limpiarTexto(datos.NombreComercial),
        DireccionNotificacion: limpiarTexto(datos.DireccionNotificacion),
        Departamento: esColombia ? normalizarDepartamento(datos.Departamento) : null,
        CodigoDepartamento: esColombia ? limpiarTexto(datos.CodigoDepartamento) : '',
        Ciudad: limpiarTexto(datos.Ciudad),
        CodigoMunicipio: esColombia ? limpiarTexto(datos.CodigoMunicipio) : '',
        Telefono: limpiarTexto(datos.Telefono),
        PersonaContactoContable: limpiarTexto(datos.PersonaContactoContable),
        PersonaContactoContableTelefono: limpiarTexto(datos.PersonaContactoContableTelefono),
        PersonaContactoContableCorreo: limpiarTexto(datos.PersonaContactoContableCorreo),
        CuentaContablePorPagar: limpiarTexto(datos.CuentaContablePorPagar),
        CuentaContablePorCobrar: limpiarTexto(datos.CuentaContablePorCobrar),
        CuentaContablePorAnticipos: limpiarTexto(datos.CuentaContablePorAnticipos),
        ActividadEconomicaCIIU: limpiarTexto(datos.ActividadEconomicaCIIU),
        Tesoreria_NumeroCuentaBancaria: limpiarTexto(datos.Tesoreria_NumeroCuentaBancaria),
        Tesoreria_TipoCuentaBancaria: esColombia
            ? limpiarTexto(datos.Tesoreria_TipoCuentaBancaria)
            : null,
        Tesoreria_NombreBanco: limpiarTexto(datos.Tesoreria_NombreBanco),
        Tesoreria_CodigoSwift: esColombia ? null : (swift || null),
        Tesoreria_CodigoABA: esColombia ? null : (aba || null),

        // Req. 2
        TipoEmpresa: esPJ ? limpiarTexto(datos.TipoEmpresa) : null,
        /* BeneficiarioFinal: esPJ
            ? limpiarTexto(datos.BeneficiarioFinal)
            : (limpiarTexto(datos.BeneficiarioFinal) || razonSocial || null),
        RetencionRenta: retencionRenta,
        TarifaRenta: normalizarTarifa(retencionRenta, datos.TarifaRenta),
        RetencionIVA: retencionIVA,
        TarifaIVA: normalizarTarifa(retencionIVA, datos.TarifaIVA),
        RetencionICA: retencionICA,
        TarifaICA: normalizarTarifa(retencionICA, datos.TarifaICA), */

        // Req. 3
        TieneAccionistas5,
        AccionistasSocios
    };

    // Req. 4 (preservar si existen; cálculo/actualización se hace en flujos específicos)
    if (datos.fecha_registro !== undefined) base.fecha_registro = normalizarTextoOpcional(datos.fecha_registro) || datos.fecha_registro;
    if (datos.fecha_debida_diligencia !== undefined) base.fecha_debida_diligencia = normalizarTextoOpcional(datos.fecha_debida_diligencia) || datos.fecha_debida_diligencia;
    if (datos.proxima_actualizacion !== undefined) base.proxima_actualizacion = normalizarTextoOpcional(datos.proxima_actualizacion) || datos.proxima_actualizacion;
    if (datos.dias_para_vencimiento !== undefined) base.dias_para_vencimiento = datos.dias_para_vencimiento;
    if (datos.estado_alerta !== undefined) base.estado_alerta = normalizarTextoOpcional(datos.estado_alerta);
    if (datos.preaviso_30_dias_enviado !== undefined) base.preaviso_30_dias_enviado = datos.preaviso_30_dias_enviado === true || datos.preaviso_30_dias_enviado === 'true';

    return base;
}

// La copia del titular se arma en el servidor; el cliente no la envía.
function derivarTesoreria(datos) {
    const esColombia = esPaisColombia(datos.Pais);
    const requiereDV = esColombia && datos.TipoDocumentoProveedor === 'NIT';

    return {
        Tesoreria_TipoIdentificacion: datos.TipoDocumentoProveedor,
        Tesoreria_NumeroIdentificacion: datos.NIT,
        Tesoreria_DigitoVerificacion: requiereDV ? (datos.DV || null) : null,
        Tesoreria_NombreRazonSocial: datos.RazonSocial,
        Tesoreria_Direccion: datos.DireccionNotificacion,
        Tesoreria_Pais: datos.Pais,
        Tesoreria_Ciudad: datos.Ciudad
    };
}

function validarDatosProveedor(datos, opciones = {}) {
    const esColombia = esPaisColombia(datos.Pais);
    const requiereDV = esColombia && datos.TipoDocumentoProveedor === 'NIT';
    const esPJ = datos.TipoContribuyente === 'Persona Jurídica';
    const faltantes = [];

    const exigir = (campo) => {
        if (!String(datos[campo] ?? '').trim()) {
            faltantes.push(ETIQUETAS_CAMPOS[campo] || campo);
        }
    };

    [
        'Pais', 'TipoContribuyente', 'TipoDocumentoProveedor', 'NIT',
        'RazonSocial', 'NombreComercial', 'DireccionNotificacion', 'Ciudad',
        'Telefono', 'PersonaContactoContable', 'PersonaContactoContableTelefono', 'PersonaContactoContableCorreo',
        'ActividadEconomicaCIIU', 'Tesoreria_NumeroCuentaBancaria',
        'Tesoreria_NombreBanco'
    ].forEach(exigir);

    if (esColombia) {
        ['Departamento', 'Tesoreria_TipoCuentaBancaria'].forEach(exigir);
        if (datos.TipoDocumentoProveedor === 'NIT') {
            exigir('DV');
        }
    } else {
        exigir('Tesoreria_CodigoSwift');
    }

    // Req. 2
    if (esPJ) exigir('TipoEmpresa');
    /* ['RetencionRenta', 'RetencionIVA', 'RetencionICA'].forEach(exigir); */

    // Req. 3
    if (esPJ) exigir('TieneAccionistas5');

    if (faltantes.length > 0) {
        return {
            ok: false,
            msg: `Faltan datos obligatorios: ${faltantes.join(', ')}`
        };
    }

    if (!['Persona Natural', 'Persona Jurídica'].includes(datos.TipoContribuyente)) {
        return { ok: false, msg: 'El tipo de contribuyente no es válido' };
    }

    const tiposDocumento = esColombia
        ? TIPOS_DOCUMENTO_COLOMBIA
        : TIPOS_DOCUMENTO_EXTERIOR;

    if (!tiposDocumento.includes(datos.TipoDocumentoProveedor)) {
        return { ok: false, msg: 'El tipo de identificación no es válido para el país' };
    }

    if (esColombia) {
        const deptoCanonico = normalizarDepartamento(datos.Departamento);
        const claveDepto = (v) => String(v ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        const valido = DEPARTAMENTOS_COLOMBIA.some((d) => claveDepto(d) === claveDepto(deptoCanonico));
        if (!valido) {
            return { ok: false, msg: 'El departamento no es válido' };
        }
        // Mantener nombre enviado (formato seleccionado) para trazabilidad visual
        datos.Departamento = String(datos.Departamento || deptoCanonico).trim();
    }

    if (datos.NIT.length > 40) {
        return { ok: false, msg: 'El número de identificación es demasiado largo' };
    }

    if (esColombia) {
        const tipoDocumento = datos.TipoDocumentoProveedor;
        if (['NIT', 'Cédula de Ciudadanía', 'Cédula de Extranjería'].includes(tipoDocumento)) {
            if (!/^\d{1,10}$/.test(datos.NIT)) {
                return { ok: false, msg: 'El número de identificación debe tener solo dígitos (máximo 10)' };
            }
        } else if (!/^[A-Za-z0-9]{1,40}$/.test(datos.NIT)) {
            return { ok: false, msg: 'El número de identificación debe ser alfanumérico (máximo 40 caracteres)' };
        }
    }

    if (requiereDV && !/^[0-9]$/.test(datos.DV)) {
        return { ok: false, msg: 'El dígito de verificación debe ser un número de 0 a 9' };
    }

    if (datos.RazonSocial.length > 200) {
        return { ok: false, msg: 'La razón social es demasiado larga' };
    }

    if (datos.NombreComercial.length > 150) {
        return { ok: false, msg: 'El nombre comercial es demasiado largo' };
    }

    if (datos.DireccionNotificacion.length > 250) {
        return { ok: false, msg: 'La dirección es demasiado larga' };
    }

    if (datos.Ciudad.length > 120) {
        return { ok: false, msg: 'La ciudad es demasiado larga' };
    }

    if (datos.Telefono.length > 40) {
        return { ok: false, msg: 'El teléfono es demasiado largo' };
    }

    if (datos.PersonaContactoContable.length > 120) {
        return { ok: false, msg: 'El nombre de la persona contable es demasiado largo' };
    }

    if (datos.PersonaContactoContableTelefono.length > 40) {
        return { ok: false, msg: 'El teléfono de la persona contable es demasiado largo' };
    }

    if (!/^[0-9+\-\s()]{7,20}$/.test(datos.PersonaContactoContableTelefono)) {
        return { ok: false, msg: 'El teléfono de la persona contable no tiene un formato válido' };
    }

    if (datos.PersonaContactoContableCorreo.length > 120) {
        return { ok: false, msg: 'El correo de la persona contable es demasiado largo' };
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.PersonaContactoContableCorreo)) {
        return { ok: false, msg: 'El correo de la persona contable no tiene un formato válido' };
    }

    if (!/^\d{4}$/.test(datos.ActividadEconomicaCIIU)) {
        return { ok: false, msg: 'La actividad económica (CIIU) debe tener 4 dígitos' };
    }

    // Req. 1: cuentas contables asignadas automáticamente (formato con guiones)
    const formatoCuenta = /^\d{4}-\d{2}-\d{3}$/;
    for (const campo of ['CuentaContablePorPagar', 'CuentaContablePorCobrar', 'CuentaContablePorAnticipos']) {
        const valor = String(datos[campo] ?? '').trim();
        if (!formatoCuenta.test(valor)) {
            // Compatibilidad con registros antiguos en edición admin: aceptar dígitos si ya venían así
            const esLegacyValido = opciones.permitirCuentasManualesAdmin && /^\d{4,20}$/.test(valor);
            if (!esLegacyValido) {
                return { ok: false, msg: `La ${ETIQUETAS_CAMPOS[campo].toLowerCase()} no tiene un formato válido` };
            }
        }
    }

    if (esColombia) {
        if (!/^\d{6,24}$/.test(datos.Tesoreria_NumeroCuentaBancaria)) {
            return { ok: false, msg: 'La cuenta bancaria debe tener solo dígitos (entre 6 y 24)' };
        }
    } else if (!/^[A-Za-z0-9]{6,34}$/.test(datos.Tesoreria_NumeroCuentaBancaria)) {
        return { ok: false, msg: 'La cuenta bancaria debe tener entre 6 y 34 letras o números' };
    }

    if (!TIPOS_CUENTA_BANCARIA.includes(datos.Tesoreria_TipoCuentaBancaria) && esColombia) {
        return { ok: false, msg: 'El tipo de cuenta bancaria no es válido' };
    }

    if (datos.Tesoreria_NombreBanco.length > 120) {
        return { ok: false, msg: 'El nombre del banco es demasiado largo' };
    }

    if (!esColombia && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(datos.Tesoreria_CodigoSwift)) {
        return { ok: false, msg: 'El código SWIFT debe tener 8 u 11 caracteres alfanuméricos' };
    }

    if (!esColombia && datos.Tesoreria_CodigoABA && !/^\d{9}$/.test(datos.Tesoreria_CodigoABA)) {
        return { ok: false, msg: 'El código ABA debe tener 9 dígitos' };
    }

    // Req. 2
    if (esPJ && !TIPOS_EMPRESA.includes(datos.TipoEmpresa)) {
        return { ok: false, msg: 'El tipo de empresa no es válido' };
    }

    /* const validarRetencion = (campoSiNo, campoTarifa, etiqueta) => {
        const v = datos[campoSiNo];
        if (v !== 'Sí' && v !== 'No') {
            return `El campo ${etiqueta} debe ser Sí o No`;
        }
        if (v === 'Sí') {
            const t = datos[campoTarifa];
            if (t === null || t === undefined || !Number.isFinite(Number(t))) {
                return `La tarifa de ${etiqueta.toLowerCase()} es obligatoria cuando la retención es Sí`;
            }
            const n = Number(t);
            if (n < 0 || n > 100) {
                return `La tarifa de ${etiqueta.toLowerCase()} debe estar entre 0 y 100`;
            }
        }
        return null;
    };
    for (const [c, t, e] of [
        ['RetencionRenta', 'TarifaRenta', 'retención de renta'],
        ['RetencionIVA', 'TarifaIVA', 'retención de IVA'],
        ['RetencionICA', 'TarifaICA', 'retención de ICA'],
    ]) {
        const err = validarRetencion(c, t, e);
        if (err) return { ok: false, msg: err };
    } */

    // Req. 3
    if (esPJ) {
        if (datos.TieneAccionistas5 !== 'Sí' && datos.TieneAccionistas5 !== 'No') {
            return { ok: false, msg: 'Debe indicar si tiene accionistas o socios con participación >= 5%' };
        }
        const socios = Array.isArray(datos.AccionistasSocios) ? datos.AccionistasSocios : [];
        if (datos.TieneAccionistas5 === 'No' && socios.length > 0) {
            return { ok: false, msg: 'No debe registrar accionistas cuando indicó que no tiene socios con participación >= 5%' };
        }
        if (datos.TieneAccionistas5 === 'Sí') {
            if (socios.length < 1) {
                return { ok: false, msg: 'Debe registrar al menos un accionista o socio' };
            }
            let suma = 0;
            for (let i = 0; i < socios.length; i++) {
                const s = socios[i];
                const idx = i + 1;
                if (!limpiarTexto(s.RazonSocialNombre)) return { ok: false, msg: `El socio ${idx} debe tener razón social o nombre` };
                if (!limpiarTexto(s.TipoNumeroIdentificacion)) return { ok: false, msg: `El socio ${idx} debe tener tipo y número de identificación` };
                if (!limpiarTexto(s.FechaExpedicion)) return { ok: false, msg: `El socio ${idx} debe tener fecha de expedición` };
                if (!limpiarTexto(s.Direccion)) return { ok: false, msg: `El socio ${idx} debe tener dirección` };
                if (!limpiarTexto(s.Ciudad)) return { ok: false, msg: `El socio ${idx} debe tener ciudad` };
                const p = Number(s.Participacion);
                if (!Number.isFinite(p) || p < 5) {
                    return { ok: false, msg: `La participación del socio ${idx} debe ser mayor o igual a 5%` };
                }
                suma += p;

                if (esSocioPersonaJuridica(s)) {
                    const bfs = Array.isArray(s.BeneficiariosFinales) ? s.BeneficiariosFinales : [];
                    if (bfs.length < 1) {
                        return { ok: false, msg: `Debe registrar al menos un beneficiario final para el socio ${idx} (persona jurídica)` };
                    }
                    for (let j = 0; j < bfs.length; j++) {
                        const b = bfs[j];
                        const jdx = j + 1;
                        if (!limpiarTexto(b.NombrePersonaNatural)) return { ok: false, msg: `El beneficiario final ${jdx} del socio ${idx} debe tener nombre` };
                        if (!limpiarTexto(b.TipoNumeroIdentificacion)) return { ok: false, msg: `El beneficiario final ${jdx} del socio ${idx} debe tener tipo y número de identificación` };
                        if (!limpiarTexto(b.EstructuraTitularidadControl)) return { ok: false, msg: `El beneficiario final ${jdx} del socio ${idx} debe tener estructura de titularidad y control` };
                        if (!limpiarTexto(b.Direccion)) return { ok: false, msg: `El beneficiario final ${jdx} del socio ${idx} debe tener dirección` };
                        if (!limpiarTexto(b.CiudadPais)) return { ok: false, msg: `El beneficiario final ${jdx} del socio ${idx} debe tener ciudad/país` };
                        const bp = Number(b.Participacion);
                        if (!Number.isFinite(bp) || bp < 0 || bp > 100) {
                            return { ok: false, msg: `La participación del beneficiario final ${jdx} del socio ${idx} debe estar entre 0 y 100` };
                        }
                    }
                }
            }
            if (suma > 100) {
                return { ok: false, msg: 'La suma de las participaciones de los socios no puede superar el 100%' };
            }
        }
    } else {
        // Persona Natural: no debe traer datos de socios/beneficiarios
        if (Array.isArray(datos.AccionistasSocios) && datos.AccionistasSocios.length > 0) {
            return { ok: false, msg: 'Los accionistas o socios solo aplican para persona jurídica' };
        }
    }

    return { ok: true };
}

function prepararDatosProveedor(datos = {}, opciones = { permitirCuentasManualesAdmin: false }) {
    const normalizado = normalizarDatosProveedor(datos);
    const cuentasAuto = asignarCuentasContablesPorPais(normalizado.Pais);

    const forzarAuto = !opciones.permitirCuentasManualesAdmin;
    const datosPreparados = {
        ...normalizado,
        CuentaContablePorPagar: forzarAuto ? cuentasAuto.CuentaContablePorPagar : (normalizado.CuentaContablePorPagar || cuentasAuto.CuentaContablePorPagar),
        CuentaContablePorCobrar: forzarAuto ? cuentasAuto.CuentaContablePorCobrar : (normalizado.CuentaContablePorCobrar || cuentasAuto.CuentaContablePorCobrar),
        CuentaContablePorAnticipos: forzarAuto ? cuentasAuto.CuentaContablePorAnticipos : (normalizado.CuentaContablePorAnticipos || cuentasAuto.CuentaContablePorAnticipos),
    };

    const validacion = validarDatosProveedor(datosPreparados, opciones);
    if (!validacion.ok) return validacion;

    return {
        ok: true,
        datos: {
            ...datosPreparados,
            ...derivarTesoreria(datosPreparados)
        }
    };
}

function esDocumentoEvaluacionRiesgos(doc = {}) {
    const tipo = String(doc?.tipo || '').trim().toUpperCase();
    const nombre = String(doc?.nombre || '').trim().toLowerCase();
    return tipo === 'EVALUACIÓN DE RIESGOS'
        || tipo === 'EVALUACION DE RIESGOS'
        || nombre.startsWith('evaluacion-riesgos-')
}

function filtrarProveedorParaRol(proveedor, rol) {
    if (!proveedor || normalizarRol(rol) !== ROLES.CONSULTA) return proveedor;
    const copia = {...proveedor};
    if (Array.isArray(copia.Documentos)) {
        copia.Documentos = copia.Documentos.filter((d) => !esDocumentoEvaluacionRiesgos(d));
    }
    if (copia.evaluacionRiesgos && typeof copia.evaluacionRiesgos === 'object') {
        copia.evaluacionRiesgos = null;
    }
    return copia;
}

const httpProveedor = {
    /* Funciones para la actualización masiva de proveedores con node-cron */
    obtenerConfiguracionCron: async (req, res) => {
        try {
            const expresion = obtenerExpresion();
            res.json({ success: true, expresion });
        } catch (error) {
            // VULN-013: sin filtrar el detalle interno al cliente.
            return responderError(res, error, { msg: 'Error al obtener la configuración' });
        }
    },

    actualizarConfiguracionCron: async (req, res) => {
        try {
            if (normalizarRol(req.usuario?.rol) !== ROLES.ADMINISTRADORES) {
                return res.status(403).json({ success: false, msg: 'No autorizado' });
            }

            const { expresion } = req.body;
            await cambiarExpresion(expresion);
            res.json({ success: true, msg: 'Expresión actualizada' });
        } catch (error) {
            // VULN-013: solo el mensaje de validación seguro del servidor
            // se devuelve tal cual; cualquier otro error es genérico.
            if (error.message === 'Expresión cron no válida') {
                return res.status(400).json({ success: false, msg: error.message });
            }
            return responderError(res, error, { status: 400, msg: 'No se pudo actualizar la configuración' });
        }
    },

    reporteProveedoresAuditoria: async (req, res) => {
        try {
            if (normalizarRol(req.usuario?.rol) !== ROLES.ADMINISTRADORES) {
                return res.status(403).json({ success: false, msg: 'No autorizado' });
            }

            // Trae todos los proveedores desde caché/SharePoint.
            // getAllSuppliersCached() devuelve un arreglo con todos los proveedores
            const proveedores = await sharePointService.getAllSuppliersCached();

            const buffer = await generarReporteProveedoresXlsx(proveedores || []);
            const filename = obtenerNombreReporteProveedores();

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            return res.status(200).send(Buffer.from(buffer));
        } catch (error) {
            return responderError(res, error, { msg: 'Error al generar el reporte de proveedores' });
        }
    },

    getProveedores: async (req, res) => {
        try {
            console.log('🔍 [GET /api/proveedor] - Iniciando petición');
            const limit = parseInt(req.query.limit) || 0;
            const skipToken = req.query.skipToken || null;

            const resultado = await sharePointService.getAllSuppliers(limit, skipToken);
            console.log('📋 Buscando proveedores en SharePoint...');

            const data = (resultado.data || []).map((p) => filtrarProveedorParaRol(p, req.usuario?.rol));

            res.status(200).json({
                success: true,
                data,
                count: data.length,
                hasMore: resultado.hasMore,
                nextSkipToken: resultado.nextSkipToken,  // Solo el token
                mensaje: 'Búsqueda en SharePoint en desarrollo'
            });

        } catch (error) {
            // VULN-013: sin campo `error` con el detalle interno.
            return responderError(res, error, { msg: 'Error al buscar los proveedores' });
        }
    },

    buscarProveedores: async (req, res) => {
        try {
            const { search, estadoProveedor, tipoProveedor, limit, skipToken } = req.query;
            const filtros = {};
            if (search) filtros.search = search;
            if (estadoProveedor) filtros.estadoProveedor = estadoProveedor;
            if (tipoProveedor) filtros.tipoProveedor = tipoProveedor;

            const resultado = await sharePointService.searchSuppliers(filtros);

            // VULN-001: la búsqueda ahora exige sesión (validarJWT en la ruta).
            // Por decisión de negocio NO lleva esAdmin: todos los usuarios
            // internos deben buscar proveedores. Se mantiene como riesgo
            // aceptado parcial documentado en trazabilidad.md.
            // Nunca se devuelven tokens ni enlaces internos (tokens de
            // registro/actualización y sus expiraciones).
            const proyectarParaBusqueda = (proveedor) => {
                const {
                    tokenRegistro,
                    tokenActualizacion,
                    tokenRegistroExpiracion,
                    tokenActualizacionExpiracion,
                    ...publico
                } = proveedor;
                return filtrarProveedorParaRol(publico, req.usuario?.rol);
            };

            const total = resultado.length;

            // Paginación compatible hacia atrás: solo se pagina cuando la
            // petición trae "limit". Sin "limit", la respuesta es igual que
            // antes (lista completa filtrada, sin paginación).
            const limitRaw = limit !== undefined ? parseInt(limit, 10) : NaN;
            const tieneLimit = Number.isInteger(limitRaw) && limitRaw > 0;

            if (!tieneLimit) {
                const data = resultado.map(proyectarParaBusqueda);
                return res.status(200).json({
                    success: true,
                    data,
                    count: data.length
                });
            }

            const limitPaginado = Math.min(limitRaw, 200);
            const desde = Number.isInteger(parseInt(skipToken, 10))
                ? Math.max(0, parseInt(skipToken, 10))
                : 0;
            const pagina = resultado
                .slice(desde, desde + limitPaginado)
                .map(proyectarParaBusqueda);
            const hasta = desde + pagina.length;
            const hasMore = hasta < total;
            const nextSkipToken = hasMore ? String(hasta) : null;

            return res.status(200).json({
                success: true,
                data: pagina,
                count: pagina.length,
                hasMore,
                nextSkipToken
            });
        } catch (error) {
            return responderError(res, error, { msg: 'Error al buscar proveedores' });
        }
    },

    getResumen: async (req, res) => {
        try {
            const ahora = Date.now();
            const rolUsuario = normalizarRol(req.usuario?.rol);
            const esAdminUsuario = rolUsuario === ROLES.ADMINISTRADORES || rolUsuario === ROLES.OFICIAL_CUMPLIMIENTO;

            let datos = cacheResumen.data;
            if (!datos || (ahora - cacheResumen.timestamp) >= CACHE_TTL) {
                // Reutilizamos la función paralela
                const todos = await sharePointService.searchSuppliers({});

                datos = {
                    total: todos.length,
                    preRegistroLista: todos.filter(p => p.estadoProveedor === 'Pre-registro'),
                    pendientes: todos.filter(p => p.estadoProveedor === 'Pendiente Actualización').length
                };

                cacheResumen = { data: datos, timestamp: ahora };
            }

            // FE-003: los totales son para todos los usuarios internos, pero la
            // lista de pre-registros (con datos personales) solo para admin.
            // La respuesta se arma por petición para que el caché no la filtre.
            res.json({
                success: true,
                total: datos.total,
                pendientesActualizacion: datos.pendientes,
                ...(esAdminUsuario
                    ? {
                        preRegistro: {
                            count: datos.preRegistroLista.length,
                            lista: datos.preRegistroLista
                        }
                    }
                    : {})
            });
        } catch (error) {
            return responderError(res, error, { msg: 'Error al obtener las notificaciones' });
        }
    },

    getSeguimientoProveedores: async (req, res) => {
        try {
            const todos = await sharePointService.searchSuppliers({});
            const ahora = new Date();

            const data = (todos || [])
                .filter((p) => p && (p.RazonSocial || p.NIT || p.NumeroIdentificacion))
                .map((p) => {
                    const proxima = p.proxima_actualizacion || null;
                    const dias = proxima ? calcularDiasParaVencimiento(proxima, ahora) : null;
                    const estado = proxima ? calcularEstadoAlerta(dias) : (p.estado_alerta ?? null);

                    const identificacion = [p.TipoDocumentoProveedor || null, p.NIT || p.NumeroIdentificacion || null]
                        .filter(Boolean)
                        .join(' ');
                    const direccion = p.DireccionNotificacion || p.Tesoreria_Direccion || p.Direccion || null;
                    const representante = p.NombreRepresentante || p.Tesoreria_NombreRazonSocial || null;
                    const personaContacto = p.PersonaContactoContable || p.NombresApellidosResponsable || p.CorreoElectronico || null;

                    return {
                        RazonSocial: p.RazonSocial || null,
                        Identificacion: identificacion || null,
                        DireccionDomicilio: direccion,
                        BeneficiarioFinal: p.BeneficiarioFinal || null,
                        RepresentanteLegal: representante,
                        PersonaContacto: personaContacto,
                        FechaRegistro: p.fecha_registro || p.fechaRegistroCompleto || p.fechaRegistroInicial || null,
                        FechaDebidaDiligencia: p.fecha_debida_diligencia || p.fechaAprobacion || null,
                        ProximaActualizacion: proxima,
                        DiasParaVencimiento: dias,
                        EstadoAlerta: estado
                    };
                });

            return res.status(200).json({ success: true, data });
        } catch (error) {
            return responderError(res, error, { msg: 'Error al obtener el seguimiento de proveedores' });
        }
    },

    probarAlertaDebidaDiligencia: async (req, res) => {
        try {
            if (process.env.NODE_ENV === 'production') {
                return res.status(403).json({
                    success: false,
                    msg: 'Endpoint de prueba no disponible en producción'
                });
            }

            const resumen = await ejecutarAlertasDebidaDiligencia();
            return res.status(200).json({
                success: true,
                msg: 'Ejecución de alertas de debida diligencia completada (modo prueba/dev)',
                data: resumen
            });
        } catch (error) {
            return responderError(res, error, { msg: 'Error al ejecutar la prueba de alertas de debida diligencia' });
        }
    },

    probarActualizacionAnualCampana: async (req, res) => {
        try {
            if (process.env.NODE_ENV === 'production') {
                return res.status(403).json({
                    success: false,
                    msg: 'Endpoint de prueba no disponible en producción'
                });
            }

            const resumen = await ejecutarActualizacionAnualCampana({
                simularAbril: true,
                enviarCorreos: false,
                fechaReferencia: new Date(),
                usuarioEjecucion: req.usuario?.email || req.usuario?.nombre || 'dev-manual'
            });

            return res.status(200).json({
                success: true,
                msg: 'Ejecución de campaña anual de actualización simulada (abril, sin envío de correos)',
                data: resumen
            });
        } catch (error) {
            return responderError(res, error, { msg: 'Error al ejecutar la prueba de la campaña anual de actualización' });
        }
    },

    getProveedorId: async (req, res) => {
        try {
            const { razonSocial } = req.params; // Se espera que el id sea el la Razón Social

            const razonSocialLimpia = razonSocial ? razonSocial.trim() : '';
            console.log('Buscando proveedor con razón social: ', razonSocialLimpia)

            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocialLimpia);
            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: 'Proveedor no encontrando'
                });
            }

            return res.status(200).json({
                success: true,
                data: filtrarProveedorParaRol(proveedor, req.usuario?.rol),
                mensaje: 'Búsqueda en SharePoint en desarrollo'
            });

        } catch (error) {
            return responderError(res, error, { msg: "Error al encontrar el proveedor" });
        }
    },

    solicitarUrlsCarga: async (req, res) => {
        try {
            const { token } = req.params;
            const { archivos, razonSocial } = req.body;  // [{ nombreOriginal, tipo }]

            // Validar token (usar el mismo método que en completarRegistro), el formulario de actualización también usa esta ruta para preprarar la carga de documentos nuevos
            let proveedor = await sharePointService.getSupplierByToken(token);
            let esTokenActualizacion = false;

            if (!proveedor) {
                const resultado = typeof sharePointService.validarTokenActualizacion === 'function'
                    ? await sharePointService.validarTokenActualizacion(token)
                    : await (async () => {
                        const p = await sharePointService.getSupplierByUpdateToken(token);
                        return p
                            ? { valido: true, proveedor: p }
                            : { valido: false };
                    })();

                if (resultado?.valido && resultado.proveedor) {
                    proveedor = resultado.proveedor;
                    esTokenActualizacion = true;
                }
            }

            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: "Token inválido o expirado"
                });
            }

            // Validar que el número de archivos coincida
            if (!archivos || archivos.length === 0) {
                return res.status(400).json({
                    success: false,
                    msg: "Debe enviar al menos un archivo"
                });
            }
            if (archivos.length > MAX_FILES) {
                return res.status(400).json({
                    success: false,
                    msg: 'Demasiados archivos en una petición'
                });
            }
            // VULN-014: solo nombre PDF estricto y tamaño mínimo/máximo en la carga directa.
            for (const a of archivos) {
                if (!esNombrePdfValido(a.nombreOriginal)) {
                    return res.status(400).json({
                        success: false,
                        msg: 'El archivo no es un PDF válido'
                    });
                }
                const tamano = Number(a.tamanio ?? a.size ?? a.tamano);
                if (!Number.isFinite(tamano) || tamano < MIN_FILE_SIZE_BYTES || tamano > MAX_FILE_SIZE_BYTES) {
                    return res.status(400).json({
                        success: false,
                        msg: `El archivo "${a.nombreOriginal}" tiene un tamaño no permitido (mínimo ${MIN_FILE_SIZE_KB} KB, máximo ${MAX_FILE_SIZE_MB} MB).`
                    });
                }
            }

            /*  // Validar que los tipos enviados coincidan con los requeridos (según índice)
 
             for (let i = 0; i < tiposRequeridos.length; i++) {
                 if (archivos[i].tipo !== tiposRequeridos[i]) {
                     return res.status(400).json({
                         success: false,
                         msg: `El archivo #${i + 1} debe ser de tipo: ${tiposRequeridos[i]}`
                     });
                 }
             } */

            // H-02: en pre-registro no permitir usar la carpeta de otro proveedor ya registrado.
            if (!esTokenActualizacion && razonSocial?.trim() && razonSocial.trim() !== proveedor.RazonSocial) {
                const otroProveedor = await sharePointService.getSupplierByRazonSocial(razonSocial.trim());
                if (otroProveedor) {
                    return res.status(400).json({ success: false, msg: 'La Razón Social ya está registrada por otro proveedor' });
                }
            }

            // Preparar carpeta del proveedor
            const identificador = esTokenActualizacion
                ? (proveedor.RazonSocial || razonSocial?.trim())
                : (razonSocial?.trim() || proveedor.tokenRegistro);
            
            const folderPath = sharePointService.getSupplierFolderPath(identificador);
            await sharePointService.ensureFolder(folderPath);

            // General URLs de carga y nombres seguros
            const uploadTimestamp = Date.now();
            const urls = [];
            for (let i = 0; i < archivos.length; i++) {
                const { nombreOriginal, tipo } = archivos[i];
                const nombreSeguro = `${uploadTimestamp}-${i}-${sanitizeFileName(nombreOriginal)}`;
                const uploadUrl = await sharePointService.createUploadSession(folderPath, nombreSeguro);
                urls.push({
                    nombre: nombreSeguro,
                    nombreOriginal,
                    tipo,
                    uploadUrl
                });
            }

            res.json({ success: true, urls, folderPath });
        } catch (error) {
            // VULN-013: sin filtrar el detalle interno al cliente.
            return responderError(res, error, { msg: 'Error al solicitar las URLs de carga' });
        }
    },

    obtenerDocumentos: async (req, res) => {
        try {
            // VULN-002: exige sesión (validarJWT en la ruta, sin esAdmin porque
            // el dashboard de cualquier usuario interno ve documentos; la
            // escritura sigue protegida con esAdmin).
            const { razonSocial, nombre } = req.params;
            if (!razonSocial || !nombre) {
                return res.status(404).json({
                    success: false,
                    msg: "Documento no encontrado"
                });
            }

            // VULN-002: contención del nombre y validación contra la lista del
            // proveedor (no se acepta traversal ni archivos ajenos).
            let nombreDecodificado;
            try {
                nombreDecodificado = decodeURIComponent(nombre);
            } catch {
                return res.status(400).json({
                    success: false,
                    msg: "Nombre de documento inválido"
                });
            }
            const nombreBase = String(nombreDecodificado).split('/').pop().split('\\').pop();
            const traeTraversal = nombreDecodificado.includes('..')
                || nombreDecodificado.includes('/')
                || nombreDecodificado.includes('\\');
            if (traeTraversal || !nombreBase) {
                return res.status(400).json({
                    success: false,
                    msg: "Nombre de documento inválido"
                });
            }

            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            const documentos = proveedor?.Documentos || [];
            const docSolicitado = documentos.find((doc) =>
                doc?.nombre === nombreBase || doc?.nombre === nombreDecodificado
            );
            if (!proveedor || !docSolicitado) {
                return res.status(404).json({
                    success: false,
                    msg: "Documento no encontrado"
                });
            }

            // El documento de Evaluación de Riesgos no es accesible para el rol consulta
            if (normalizarRol(req.usuario?.rol) === ROLES.CONSULTA && esDocumentoEvaluacionRiesgos(docSolicitado)) {
                return res.status(403).json({
                    success: false,
                    msg: 'No tienes permisos para acceder a este documento'
                });
            }

            const fileBuffer = await sharePointService.downloadFile(razonSocial, nombreBase);
            if (!fileBuffer) {
                return res.status(404).json({
                    success: false,
                    msg: "Documento no encontrado"
                });
            }

            // VULN-002 / VULN-F04: descarga como adjunto con nosniff.
            res.setHeader('Content-Disposition', `attachment; filename="${nombreBase}"`);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.send(fileBuffer);

        } catch (error) {
            console.error('Error al obtener el documento:', error.message)
            res.status(404).json({
                success: false,
                msg: "Documento no encontrado"
            });
        }
    },

    verificarToken: async (req, res) => {
        try {
            const { token } = req.params;
            const preRegistro = await sharePointService.getSupplierByToken(token);
            if (!preRegistro) {
                return res.status(404).json({
                    success: false,
                    msg: "Token inválido o expirado"
                });
            }

            // Verificar si ya fue utilizado (si el estado no es 'Invitación_enviada')
            if (preRegistro.estado !== 'Invitación_enviada') {
                return res.status(404).json({
                    success: false,
                    msg: "Este enlace ya fue utilizado"
                });
            }
            return res.json({
                success: true,
                msg: "Token válido"
            });
        } catch (error) {
            // VULN-013: sin filtrar el detalle interno al cliente.
            return responderError(res, error, { msg: 'Error al verificar el token' });
        }
    },

    getProveedorByUpdateToken: async (req, res) => {
        try {
            const { token } = req.params;

            const resultado = typeof sharePointService.validarTokenActualizacion === 'function'
                ? await sharePointService.validarTokenActualizacion(token)
                : (() => null)();
            const resultadoToken = resultado || await (async () => {
                const p = await sharePointService.getSupplierByUpdateToken(token);
                return p
                    ? { valido: true, proveedor: p, motivo: 'valido', mensaje: 'Token válido' }
                    : { valido: false, motivo: 'invalido_o_usado', mensaje: 'El enlace de actualización es inválido, ya fue utilizado o ha expirado. Los enlaces de actualización son válidos por 15 días calendario desde su envío.' };
            })();

            if (!resultadoToken.valido) {
                return res.status(404).json({
                    success: false,
                    motivo: resultadoToken.motivo,
                    msg: resultadoToken.mensaje
                });
            }

            res.json({
                success: true,
                data: resultadoToken.proveedor
            })
        } catch (error) {
            // VULN-013: sin filtrar el detalle interno al cliente.
            return responderError(res, error, { msg: 'Error al obtener el proveedor' });
        }
    },

    // Enviar correo al proveedor
    registroProveedor: async (req, res) => {
        try {
            const { CorreoElectronico, ccEmail } = req.body;

            const correoNormalizado = String(CorreoElectronico || '').trim();
            if (!correoNormalizado) {
                return res.status(400).json({
                    success: false,
                    msg: "El correo electronico es obligatorio"
                });
            }

            // Validar que el correo no esté registrado/invitado por otro proveedor
            const existente = await sharePointService.getSupplierByEmail(correoNormalizado);
            if (existente) {
                const esInvitacionPendiente = String(existente.estado || '').toLowerCase() === 'invitación_enviada'
                    || String(existente.estadoProveedor || '').toLowerCase() === 'invitacion enviada';
                const esActualizacionPendiente = ['pendiente actualización', 'pendiente actualizacion']
                    .includes(String(existente.estadoProveedor || '').toLowerCase());

                let msg = 'Ya existe un proveedor o una invitación registrada con este correo.';
                if (esInvitacionPendiente || esActualizacionPendiente) {
                    msg = 'Ya existe una invitación o solicitud pendiente con este correo. Usa la opción de reenviar correo.';
                }

                return res.status(400).json({
                    success: false,
                    msg
                });
            }

            console.log('Nuevo Pre-registro de proveedor');

            // Generar el token unico
            const crypto = await import('node:crypto');
            const token = crypto.default.randomBytes(32).toString('hex');
            console.log('Token de invitación generado');

            // Prepara datos iniciales para subir al SharePoint
            const supplierData = {
                CorreoElectronico: correoNormalizado,
                ccEmail,
                fechaRegistroInicial: new Date().toISOString(),
                estado: 'Invitación_enviada',
                tokenRegistro: token,
                tokenRegistroExpiracion: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString()
            };
            const anioPreRegistro = new Date().getFullYear().toString();

            // Guardar el registro inicial en el SharePoint
            await sharePointService.saveSupplierData(supplierData, null, anioPreRegistro);
            console.log('Registro inicial guardado en SharePoint');

            // Enviando correo de pre-registro
            await enviarCorreoRegistro(correoNormalizado, token, ccEmail || null);
            /* try {
                console.log('Correo de pre-registro enviado al proveedor');
            } catch (emailError) {
                console.error('Error al enviar el correo: ', emailError.message);
                return res.status(500).json({
                    success: false,
                    msg: 'Error al enviar el correo de pre-registro',
                    error: emailError.message
                });
            } */

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: {
                    CorreoElectronico: correoNormalizado,
                    token
                },
                msg: "Se ha enviado un correo de pre-registro."
            })

        } catch (error) {
            // VULN-013: sin campo `error` con el detalle interno.
            return responderError(res, error, { msg: 'Error al enviar el correo de registro' });
        }
    },

    // Reenviar correos a uno o varios proveedores sin duplicar carpetas y conservando el estado original
    reenviarCorreos: async (req, res) => {
        try {
            let listaCorreos = [];
            if (Array.isArray(req.body.correos)) {
                listaCorreos = req.body.correos;
            } else if (req.body.correo) {
                listaCorreos = [req.body.correo];
            } else if (typeof req.body.correos === 'string') {
                listaCorreos = [req.body.correos];
            }

            if (listaCorreos.length === 0) {
                return res.status(400).json({
                    success: false,
                    msg: "Debe proporcionar al menos un correo electrónico para reenviar"
                });
            }

            const todos = await sharePointService.searchSuppliers({});
            const anioActual = new Date().getFullYear().toString();
            const detalles = [];

            for (const email of listaCorreos) {
                const normalized = (email || '').trim().toLowerCase();
                if (!normalized) continue;

                const proveedor = todos.find(p => p.CorreoElectronico?.toLowerCase() === normalized);

                if (!proveedor) {
                    detalles.push({
                        correo: email,
                        exito: false,
                        motivo: 'No se encontró ningún registro con este correo'
                    });
                    continue;
                }

                const esInvitacion = (proveedor.estado === 'Invitación_enviada') ||
                    (proveedor.estadoProveedor && proveedor.estadoProveedor.toLowerCase() === 'Invitacion enviada');

                const esActualizacion = proveedor.estadoProveedor &&
                    (proveedor.estadoProveedor === 'Pendiente Actualización' ||
                        proveedor.estadoProveedor.toLowerCase() === 'pendiente actualizacion');

                if (!esInvitacion && !esActualizacion) {
                    detalles.push({
                        correo: email,
                        exito: false,
                        motivo: `El estado actual es '${proveedor.estadoProveedor || proveedor.estado}', no aplica para reenvío`
                    });
                    continue;
                }

                try {
                    if (esInvitacion) {
                        // CASO INVITACIÓN: Conservar estado 'Invitación_enviada' (NO cambiar a reenviado)
                        // Sobrescribe en la misma carpeta existente con el mismo tokenRegistro
                        const token = proveedor.tokenRegistro;
                        if (!token) {
                            detalles.push({
                                correo: email,
                                exito: false,
                                motivo: 'La invitación no contiene un token válido'
                            });
                            continue;
                        }

                        const updateData = {
                            ...proveedor,
                            tokenRegistroExpiracion: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
                            fechaUltimoReenvio: new Date().toISOString()
                        };

                        const anio = proveedor.anioRegistro || anioActual;
                        await sharePointService.saveSupplierData(updateData, null, anio);
                        await enviarCorreoRegistro(proveedor.CorreoElectronico, token, proveedor.ccEmail || null);

                        detalles.push({
                            correo: email,
                            exito: true,
                            tipo: 'Invitación Pre-registro',
                            estado: proveedor.estado
                        });

                    } else if (esActualizacion) {
                        // CASO ACTUALIZACIÓN: Conservar estado 'Pendiente Actualización' (NO cambiar a reenviado)
                        // Sobrescribe en la misma carpeta de la Razón Social existente
                        let tokenActualizacion = proveedor.tokenActualizacion;
                        if (!tokenActualizacion) {
                            const crypto = await import('node:crypto');
                            tokenActualizacion = crypto.default.randomBytes(32).toString('hex');
                        }

                        const updateData = {
                            tokenActualizacion,
                            tokenActualizacionExpiracion: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
                            fechaUltimoReenvio: new Date().toISOString(),
                            anioActualizacionPendiente: proveedor.anioActualizacionPendiente || anioActual
                        };

                        await sharePointService.updateSupplier(proveedor.RazonSocial, updateData);
                        await enviarCorreoActualizacion(proveedor.CorreoElectronico, tokenActualizacion);

                        detalles.push({
                            correo: email,
                            exito: true,
                            tipo: 'Actualización de Datos',
                            estado: proveedor.estadoProveedor
                        });
                    }
                } catch (errIndividual) {
                    console.error(`Error reenviando a ${email}:`, errIndividual);
                    detalles.push({
                        correo: email,
                        exito: false,
                        motivo: 'Error al procesar el reenvío'
                    });
                }
            }

            const exitosos = detalles.filter(d => d.exito).length;
            const fallidos = detalles.filter(d => !d.exito).length;

            res.status(200).json({
                success: exitosos > 0,
                resumen: {
                    total: listaCorreos.length,
                    exitosos,
                    fallidos
                },
                detalles,
                msg: `${exitosos} de ${listaCorreos.length} correo(s) reenviado(s) exitosamente`
            });

        } catch (error) {
            // VULN-013: sin campo `error` con el detalle interno.
            return responderError(res, error, { msg: 'Error al procesar el reenvío de correos' });
        }
    },

    // Completar registro del proveedor
    completarRegistro: async (req, res) => {
        try {
            const { token } = req.params;
            const {
                archivosSubidos,
                ...datosCrudos
            } = req.body;

            // VULN-011: lista blanca de campos del formulario (los que envía
            // ViewProveedor.vue). Cualquier otro campo del cliente (tokens,
            // estados, fechas, año, etc.) se ignora y no entra en la ficha.
            const CAMPOS_PERMITIDOS = [
                'Pais', 'NIT', 'DV', 'RazonSocial', 'DireccionNotificacion',
                'Telefono', 'Ciudad',
                'CodigoPais', 'CodigoDepartamento', 'CodigoMunicipio',
                'NombreRepresentante', 'TipoDocumentoRepresentante',
                'NumeroIdentificacion', 'TelefonoRepresentante',
                'CorreoElectronicoRepresentante',
                'NombreRepresentanteComercial', 'CargoRepresentanteComercial',
                'TelefonoRepresentanteComercial', 'CorreoElectronicoRepresentanteComercial',
                'NombresApellidosResponsable', 'CargoResponsableFacturacion',
                'CorreoElectronicoResponsable',
                'TipoContribuyente', 'TipoProveedor', 'OtroTipoProveedor',
                'TipoDocumentoProveedor', 'NombreComercial', 'Departamento',
                'PersonaContactoContable', 'PersonaContactoContableTelefono', 'PersonaContactoContableCorreo',
                'ActividadEconomicaCIIU',
                'Tesoreria_NumeroCuentaBancaria', 'Tesoreria_TipoCuentaBancaria',
                'Tesoreria_NombreBanco', 'Tesoreria_CodigoSwift', 'Tesoreria_CodigoABA',
                // Req. 2 y 3
                'ResponsabilidadesTributariasRUT',
                'TipoEmpresa', /* 'BeneficiarioFinal',
                'RetencionRenta', 'TarifaRenta',
                'ResponsableIVA',
                'RetencionIVA', 'TarifaIVA',
                'RetencionICA', 'TarifaICA', */
                'TieneAccionistas5', 'AccionistasSocios',
                'AutorizaDatosPersonales', 'AutorizaConflictos'
            ];
            const datos = sanitizarObjetoProveedor(Object.fromEntries(
                Object.entries(datosCrudos || {}).filter(([k]) => CAMPOS_PERMITIDOS.includes(k))
            ));

            const rutResp = normalizarResponsabilidadesTributariasRUT(datos.ResponsabilidadesTributariasRUT);
            if (!rutResp.ok) return res.status(400).json({ success: false, msg: rutResp.msg });
            datos.ResponsabilidadesTributariasRUT = rutResp.value; // "05, 48, 52" o null

            // VULN-007: no se registran los datos ni el token.
            console.log('Completando registro:');

            const preRegistro = await sharePointService.getSupplierByToken(token);
            if (!preRegistro) {
                return res.status(404).json({
                    success: false,
                    msg: "Token inválido o expirado"
                });
            }

            // Validar autorizaciones
            const autorizaDatos = datos.AutorizaDatosPersonales === true || datos.AutorizaDatosPersonales === 'true';
            const autorizaConflictos = datos.AutorizaConflictos === true || datos.AutorizaConflictos === 'true';
            if (!autorizaDatos || !autorizaConflictos) {
                return res.status(400).json({
                    success: false,
                    msg: 'Debe autorizar los terminos'
                });
            }

            // Validar que archivosSubidos tenga contenido
            if (!archivosSubidos || !Array.isArray(archivosSubidos) || archivosSubidos.length === 0) {
                return res.status(400).json({ success: false, msg: 'Debes subir al menos un documento' });
            }
            // VULN-014: validar buffers por multer cuando vienen archivos.
            if (req.files && req.files.length > 0) {
                for (const file of req.files) {
                    const motivo = validarArchivoMulter(file);
                    if (motivo === 'tamano') {
                        return res.status(413).json({ success: false, msg: 'El archivo supera los 10 MB permitidos' });
                    }
                    if (motivo === 'tamano_minimo') {
                        return res.status(400).json({ success: false, msg: `El archivo es demasiado pequeño (mínimo ${MIN_FILE_SIZE_KB} KB). Verifica que no esté vacío o dañado.` });
                    }
                    if (motivo === 'activo') {
                        return res.status(400).json({ success: false, msg: 'El archivo contiene contenido no permitido' });
                    }
                    if (motivo) {
                        return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
                    }
                }
            }
            if (archivosSubidos && archivosSubidos.length > MAX_FILES) {
                return res.status(400).json({ success: false, msg: 'Demasiados archivos en una petición' });
            }
            // VULN-014: nombres del manifiesto solo PDF estricto.
            for (const a of archivosSubidos) {
                if (!esNombrePdfValido(a.nombreOriginal) || !esNombrePdfValido(a.nombre)) {
                    return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
                }
            }

            // VULN-006: no permitir sobrescribir la ficha de otro proveedor.
            // Si la razón social enviada pertenece a un proveedor distinto al
            // titular del token, se rechaza.
            const razonEnviada = String(datos.RazonSocial || '').trim();
            if (razonEnviada && razonEnviada !== preRegistro.RazonSocial) {
                const otroProveedor = await sharePointService.getSupplierByRazonSocial(razonEnviada);
                if (otroProveedor) {
                    return res.status(400).json({
                        success: false,
                        msg: 'La Razón Social ya está registrada por otro proveedor'
                    });
                }
            }

            // Validar y normalizar los datos del proveedor (incluye la
            // información contable y de tesorería) antes de tocar archivos.
            const preparado = prepararDatosProveedor({ ...preRegistro, ...datos });
            if (!preparado.ok) {
                return res.status(400).json({ success: false, msg: preparado.msg });
            }
            const datosFinales = preparado.datos;
            const { TipoContribuyente, Pais, RazonSocial } = datosFinales;

            // Obtener tipos de documentos según tipo de contribuyente
            const tiposRequeridos = obtenerTiposDocumentosRequeridos(TipoContribuyente, Pais);

            // Verificar que se hayan subido los mismos tipos
            const tiposSubidos = archivosSubidos?.map(a => a.tipo) || [];
            const faltantes = tiposRequeridos.filter(t => !tiposSubidos.includes(t));
            if (faltantes.length > 0) {
                return res.status(400).json({
                    success: false,
                    msg: `Faltan documentos: ${faltantes.join(', ')}`
                });
            }

            /* // Validar que los documentos sean PDF
            for (const file of req.files) {
                if (file.mimetype !== 'application/pdf') {
                    return res.status(400).json({
                        success: false,
                        msg: 'Todos los documentos deben ser PDF'
                    });
                }
            } */

            // VULN-014: validar en SharePoint cada archivo del manifiesto antes
            // de marcar el registro como válido (carga directa no ve bytes).
            const razonParaDescarga = RazonSocial || preRegistro.RazonSocial;
            const resultadosValidacion = await Promise.all(archivosSubidos.map(async(a) => {
                const descarga = await sharePointService.downloadFile(razonParaDescarga, a.nombre);
                if (!descarga) {
                    return { status: 400, msg: 'El archivo no es un PDF válido' };
                }
                const bufferDescargado = Buffer.isBuffer(descarga) ? descarga: Buffer.from(descarga);
                if (!esBufferPdfReal(bufferDescargado)) {
                    return { status: 400, msg: 'El archivo no es un PDF válido' };
                }
                if (contieneContenidoActivo(bufferDescargado)) {
                    return { status: 400, msg: 'El archivo contiene contenido no permitido' };
                }
                return null;
            }));

            const errorArchivo = resultadosValidacion.find(Boolean);
            if (errorArchivo) {
                return res.status(errorArchivo.status).json({
                    success: false,
                    msg: errorArchivo.msg
                });
            }

            const uploadTimestamp = Date.now();

            const documentosGuardados = archivosSubidos.map(a => ({
                tipo: a.tipo,
                nombre: a.nombre,
                nombreOriginal: a.nombreOriginal,
                url: `${obtenerBaseUrlBackend(req)}/api/proveedor/${encodeURIComponent(RazonSocial || preRegistro.RazonSocial)}/documentos/${encodeURIComponent(a.nombre)}`
            }));


            // Construir el objeto del proveedor
            // y mantener el estado como Pre-registro hasta que la empresa lo verifique
            const fechaRegistro = new Date().toISOString();
            const proveedorCompleto = {
                ...preRegistro,
                ...datos,
                ...datosFinales,
                estado: 'Invitación_usada',
                estadoProveedor: 'Pre-registro',
                fechaRegistroCompleto: fechaRegistro,
                fecha_registro: fechaRegistro,
                fecha_debida_diligencia: null,
                proxima_actualizacion: null,
                dias_para_vencimiento: null,
                estado_alerta: null,
                preaviso_30_dias_enviado: false,
                Documentos: documentosGuardados
            };

            /* // Actualizar en SharePoint (usuando NIT como identificador)
            const filesWithBuffers = req.files.map((f, index) => ({
                buffer: f.buffer,
                originalname: f.originalname,
                savedName: documentosGuardados[index].nombre  // Usar nombre ya sanitizado
            })); */
            /* const anioPreRegistro = new Date().getFullYear().toString();

            await sharePointService.saveSupplierData(proveedorCompleto, filesWithBuffers, anioPreRegistro);
            console.log('Datos guardados en SharePoint'); */

            // Guardar en SharePoint (sin archivos, solo el JSON)
            await sharePointService.saveSupplierData(proveedorCompleto, null, new Date().getFullYear().toString());

            // Eliminar carpeta temporal
            await sharePointService.deleteSupplierBaseFolder(token);

            // Enviar correo a la empresa para revisión
            try {
                await enviarCorreoRevisionEmpresa(proveedorCompleto);
                console.log('Correo de revisión enviado a la empresa')
            } catch (emailError) {
                console.error('Error al notificar a la empresa:', emailError);
            }

            // Respuesta exitosa
            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: {
                    RazonSocial: RazonSocial || preRegistro.RazonSocial,
                    CorreoElectronico: proveedorCompleto.CorreoElectronico,
                    estadoProveedor: 'Pre-registro'
                },
                msg: "Registro completado exitosamente"
            });

        } catch (error) {
            // VULN-013: sin filtrar status/body de SharePoint ni error.message.
            return responderError(res, error, { msg: 'Error interno al guardar los datos' });
        }
    },

    // Actualizar datos del proveedor (Admin/Asistente)
    actualizarProveedor: async (req, res) => {
        try {
            const { RazonSocial } = req.params;
            // let  datosActualizar  = req.body;
            let datosActualizar = req.body;

            /* if(req.body.datosProveedor) {
                try {
                    datosActualizar = JSON.parse(req.body.datosProveedor);
                } catch (e) {
                    console.warn('Error al parsear datosProveedor:', e);
                }
            } */

            // Manejo flexible de datos (JSON o FormData)
            if (req.headers['content-type']?.includes('multipart/form-data')) {
                if (req.body.datosProveedor) {
                    try {
                        datosActualizar = JSON.parse(req.body.datosProveedor);
                    } catch (e) {
                        console.warn('Error parseando datosProveedor en FormData', e);
                        datosActualizar = req.body;
                    }
                } else {
                    datosActualizar = req.body;
                }
            } else {
                datosActualizar = req.body;
            }

            // Validar que el administrador esté autenticado
            if (normalizarRol(req.usuario?.rol) !== ROLES.ADMINISTRADORES) {
                return res.status(403).json({
                    success: false,
                    msg: 'No tienes permisos para esta acción'
                });
            }

            const razonSocialLimpia = RazonSocial.trim();
            console.log(`Actualizando proveedor en SharePoint: ${razonSocialLimpia}`);
            // console.log(`Razón Social ${RazonSocial}`)

            // Validar que el proveedor exista
            const proveedorExistente = await sharePointService.getSupplierByRazonSocial(RazonSocial);
            if (!proveedorExistente) {
                return res.status(404).json({
                    success: false,
                    msg: "Proveedor no encontrado"
                });
            }

            // Validar que la RazonSocial no esté registrado por otro proveedor
            if (datosActualizar.RazonSocial && datosActualizar.RazonSocial !== RazonSocial) {
                const nitExistente = await sharePointService.getSupplierByRazonSocial(datosActualizar.RazonSocial);
                if (nitExistente) {
                    return res.status(400).json({
                        success: false,
                        msg: "La Razón Social ya está registrada por otro proveedor"
                    });
                }
            }

            // Validar que el correo no esté registrado por otro proveedor
            if (datosActualizar.CorreoElectronico && datosActualizar.CorreoElectronico !== proveedorExistente.CorreoElectronico) {
                const correoExistente = await sharePointService.getSupplierByEmail(datosActualizar.CorreoElectronico);
                if (correoExistente && correoExistente.RazonSocial !== razonSocial) {
                    return res.status(400).json({
                        success: false,
                        msg: "El correo ya está registrado por otro proveedor"
                    });
                }
            }

            // Validar los datos obligatorios (incluye contables y tesorería)
            // sobre la ficha existente, para que una edición parcial no borre
            // información ya guardada. El admin puede ajustar cuentas manualmente.
            const preparado = prepararDatosProveedor(
                { ...proveedorExistente, ...datosActualizar },
                { permitirCuentasManualesAdmin: true }
            );
            if (!preparado.ok) {
                return res.status(400).json({ success: false, msg: preparado.msg });
            }

            if (datosActualizar.ResponsabilidadesTributariasRUT !== undefined) {
                const rutResp = normalizarResponsabilidadesTributariasRUT(datosActualizar.ResponsabilidadesTributariasRUT);
                if (!rutResp.ok) return res.status(400).json({ success: false, msg: rutResp.msg });
                datosActualizar.ResponsabilidadesTributariasRUT = rutResp.value;
            }

            // Preparar objeto de actualización
            const updateData = sanitizarObjetoProveedor({
                ...datosActualizar,
                ...preparado.datos,
                updateAt: new Date().toISOString()
            });

            //Procesar archivos si se enviaron
            /*let filesWithBuffers = null;
             if (req.files && req.files.length > 0) {
                const uploadTimestamp = Date.now();

                filesWithBuffers = req.files.map((file, index) => {
                    const nombreGuardado = `${uploadTimestamp}-admin-${index}-${file.originalname}`;
                    return {
                        buffer: file.buffer,
                        originalname: file.originalname,
                        savedName: nombreGuardado
                    };
                });

                // Crear el array de Documentos (reemplaza los existentes)
                const nuevosDocs = filesWithBuffers.map((f, i) => ({
                    tipo: req.body.tiposDocumentos?.[i] || 'Documento adjunto',
                    nombre: f.savedName,
                    nombreOriginal: f.originalname,
                    url: `${obtenerBaseUrlBackend(req)}/api/proveedor/${encodeURIComponent(datosActualizar.RazonSocial || RazonSocial)}/documentos/${encodeURIComponent(f.savedName)}`
                }));

                const docsExistentes = proveedorExistente.Documentos || [];
                updateData.Documentos = [...docsExistentes, ...nuevosDocs];
            } */

            // Procesamiento de Archivos (si existen)
            let filesWithBuffers = null;
            if (req.files && req.files.length > 0) {
                // VULN-014: validar tipo/tamaño/contenido real antes de guardar.
                for (const file of req.files) {
                    const motivo = validarArchivoMulter(file);
                    if (motivo === 'tamano') {
                        return res.status(413).json({ success: false, msg: 'El archivo supera los 10 MB permitidos' });
                    }
                    if (motivo === 'tamano_minimo') {
                        return res.status(400).json({ success: false, msg: `El archivo es demasiado pequeño (mínimo ${MIN_FILE_SIZE_KB} KB). Verifica que no esté vacío o dañado.` });
                    }
                    if (motivo === 'activo') {
                        return res.status(400).json({ success: false, msg: 'El archivo contiene contenido no permitido' });
                    }
                    if (motivo) {
                        return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
                    }
                }
                const uploadTimestamp = Date.now();

                filesWithBuffers = req.files.map((file, index) => {
                    const nombreSeguro = sanitizeFileName(file.originalname);
                    return {
                        buffer: file.buffer,
                        originalname: file.originalname,
                        savedName: `${uploadTimestamp}-admin-${index}-${nombreSeguro}`
                    };
                });

                // Actualizar array de documentos en el JSON
                const docsExistentes = proveedorExistente.Documentos || [];
                const nuevosDocs = filesWithBuffers.map(f => ({
                    tipo: 'Documento Adicional (Admin)',
                    nombre: f.savedName,
                    nombreOriginal: f.originalname,
                    url: `${obtenerBaseUrlBackend(req)}/api/proveedor/${encodeURIComponent(proveedorExistente.RazonSocial)}/documentos/${encodeURIComponent(f.savedName)}`
                }));

                updateData.Documentos = [...docsExistentes, ...nuevosDocs];
            }

            // Actualizar el proveedor en SharePoint
            await sharePointService.updateSupplier(razonSocialLimpia, updateData, filesWithBuffers);

            // Obtener el proveedor actualizado (el NIT pudo haber cambiado)
            const nuevoNit = datosActualizar.RazonSocial || razonSocialLimpia;
            const proveedorActualizado = await sharePointService.getSupplierByRazonSocial(nuevoNit);

            /* if (updateData.estadoProveedor === 'Registrado') {
                try {
                    await enviarCorreoAprobacion(proveedorActualizado)
                } catch (correoError) {
                    console.error('Error al enviar correo de aprobación:', correoError);
                }
            } */

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: proveedorActualizado,
                msg: "Proveedor actualizado exitosamente"
            });

        } catch (error) {
            // VULN-013: sin campo `error` con el detalle interno.
            return responderError(res, error, { msg: 'Error interno al actualizar' });
        }
    },

    // Actualizar datos del proveedor (El proveedor se actualiza a sí mismo desde el formulario)
    actualizarDatosProveedor: async (req, res) => {
        try {
            const { token } = req.params;
            let proveedorData = req.body;

            // Si los datos vienen como JSON string en 'datosProveedor'
            if (req.body.datosProveedor) {
                try {
                    proveedorData = JSON.parse(req.body.datosProveedor);
                } catch {
                    return res.status(400).json({ success: false, msg: 'Formato de datos inválido' });
                }
            }

            // Buscar proveedor por token de actualización
            const resultadoToken = typeof sharePointService.validarTokenActualizacion === 'function'
                ? await sharePointService.validarTokenActualizacion(token)
                : await (async () => {
                    const p = await sharePointService.getSupplierByUpdateToken(token);
                    return p
                        ? { valido: true, proveedor: p, motivo: 'valido', mensaje: 'Token válido' }
                        : { valido: false, motivo: 'invalido_o_usado', mensaje: 'El enlace de actualización es inválido, ya fue utilizado o ha expirado. Los enlaces de actualización son válidos por 15 días calendario desde su envío.' };
                })();
            if (!resultadoToken.valido) {
                return res.status(404).json({
                    success: false,
                    motivo: resultadoToken.motivo,
                    msg: resultadoToken.mensaje
                });
            }
            const proveedor = resultadoToken.proveedor;
            const anioObjetivo = proveedor.anioActualizacionPendiente || new Date().getFullYear().toString();

            const existingDocs = proveedor.Documentos || [];

            // Leer tiposDocumentos del body (si existe)
            let tiposDocumentos = [];
            if (req.body.tiposDocumentos) {
                try {
                    tiposDocumentos = JSON.parse(req.body.tiposDocumentos);
                } catch (e) {
                    console.warn('Error al parsear tiposDocumentos:', e)
                }
            }

            const {
                Pais,
                NIT,
                DV,
                RazonSocial: nuevaRazonSocial, // nueva razón social si cambia
                DireccionNotificacion,
                Telefono,
                Ciudad,
                CorreoElectronico,
                NombreRepresentante,
                TipoDocumentoRepresentante,
                NumeroIdentificacion,
                TelefonoRepresentante,
                CorreoElectronicoRepresentante,
                NombreRepresentanteComercial,
                CargoRepresentanteComercial,
                TelefonoRepresentanteComercial,
                CorreoElectronicoRepresentanteComercial,
                NombresApellidosResponsable,
                CargoResponsableFacturacion,
                CorreoElectronicoResponsable,
                TipoContribuyente,
                TipoProveedor,
            } = proveedorData;

            proveedorData = sanitizarObjetoProveedor(proveedorData);

            let responsabilidadesTributariasRUTFinal = proveedor.ResponsabilidadesTributariasRUT ?? null;
            if (proveedorData.ResponsabilidadesTributariasRUT !== undefined) {
                const rutResp = normalizarResponsabilidadesTributariasRUT(proveedorData.ResponsabilidadesTributariasRUT);
                if (!rutResp.ok) return res.status(400).json({ success: false, msg: rutResp.msg });
                responsabilidadesTributariasRUTFinal = rutResp.value;
            }

            // Usar la razón social actual si no se envía una nueva
            const razonSocialFinal = nuevaRazonSocial || proveedor.RazonSocial;

            // Validar que la Razón Social no esté registrada por otro proveedor
            if (nuevaRazonSocial && nuevaRazonSocial !== proveedor.RazonSocial) {
                const otroProveedor = await sharePointService.getSupplierByRazonSocial(nuevaRazonSocial);
                if (otroProveedor) {
                    return res.status(400).json({
                        success: false,
                        msg: "La Razón Social ya está registrada por otro proveedor"
                    });
                }
            }

            // Validar que el correo no esté registrado por otro proveedor
            if (CorreoElectronico && CorreoElectronico !== proveedor.CorreoElectronico) {
                const correoExistente = await sharePointService.getSupplierByEmail(CorreoElectronico);
                if (correoExistente && correoExistente.RazonSocial !== proveedor.RazonSocial) {
                    return res.status(400).json({
                        success: false,
                        msg: "El correo ya está registrado por otro proveedor"
                    });
                }
            }

            // Validar y normalizar sobre la ficha actual: si el formulario no
            // envía un campo, se conserva el valor existente.
            const preparado = prepararDatosProveedor({ ...proveedor, ...proveedorData });
            if (!preparado.ok) {
                return res.status(400).json({ success: false, msg: preparado.msg });
            }
            const datosFinales = preparado.datos;

            // Procesar nuevos archivos subidos
            const uploadTimestamp = Date.now();
            const nuevosDocs = [];

            // 1) Carga directa: el frontend sube los PDF a SharePoint y envía
            //    el manifiesto en `archivosSubidos` (JSON).
            let archivosSubidos = [];
            if (Array.isArray(req.body.archivosSubidos)) {
                archivosSubidos = req.body.archivosSubidos;
            } else if (typeof req.body.archivosSubidos === 'string') {
                try {
                    const parsed = JSON.parse(req.body.archivosSubidos);
                    archivosSubidos = Array.isArray(parsed) ? parsed : [];
                } catch {
                    return res.status(400).json({
                        success: false,
                        msg: 'Manifiesto de documentos inválido'
                    });
                }
            }

            if (archivosSubidos.length > MAX_FILES) {
                return res.status(400).json({
                    success: false,
                    msg: 'Demasiados archivos en una petición'
                });
            }

            for (const a of archivosSubidos) {
                if (!esNombrePdfValido(a?.nombre) || !esNombrePdfValido(a?.nombreOriginal)) {
                    return res.status(400).json({
                        success: false,
                        msg: 'El archivo no es un PDF válido'
                    });
                }
            }

            if (archivosSubidos.length > 0) {
                // VULN-014: validar el contenido real de cada PDF ya subido.
                const resultadosValidacion = await Promise.all(archivosSubidos.map(async (a) => {
                    const descarga = await sharePointService.downloadFile(proveedor.RazonSocial, a.nombre);

                    if (!descarga) {
                        return { status: 400, msg: 'El archivo no es un PDF válido' };
                    }
                    const buffer = Buffer.isBuffer(descarga) ? descarga : Buffer.from(descarga);
                    if (!esBufferPdfReal(buffer)) {
                        return { status: 400, msg: 'El archivo no es un PDF válido' };
                    }
                    if (contieneContenidoActivo(buffer)) {
                        return { status: 400, msg: 'El archivo contiene contenido no permitido' };
                    }
                    return null;
                }))
                const errorArchivo = resultadosValidacion.find(Boolean);
                if (errorArchivo) {
                    return res.status(errorArchivo.status).json({
                        success: false,
                        msg: errorArchivo.msg
                    });
                }

                nuevosDocs.push(...archivosSubidos.map((a) => ({
                    tipo: a.tipo || 'Documento adjunto',
                    nombre: a.nombre,
                    nombreOriginal: a.nombreOriginal,
                    url: `${obtenerBaseUrlBackend(req)}/api/proveedor/${encodeURIComponent(proveedor.RazonSocial)}/documentos/${encodeURIComponent(a.nombre)}`
                })));
            }

            // 2) Multipart: se mantiene el soporte existente.
            if (req.files && req.files.length > 0) {
                // VULN-014: validar tipo/tamaño/contenido real antes de guardar.
                for (const file of req.files) {
                    const motivo = validarArchivoMulter(file);
                    if (motivo === 'tamano') {
                        return res.status(413).json({ success: false, msg: 'El archivo supera los 10 MB permitidos' });
                    }
                    if (motivo === 'tamano_minimo') {
                        return res.status(400).json({ success: false, msg: `El archivo es demasiado pequeño (mínimo ${MIN_FILE_SIZE_KB} KB). Verifica que no esté vacío o dañado.` });
                    }
                    if (motivo === 'activo') {
                        return res.status(400).json({ success: false, msg: 'El archivo contiene contenido no permitido' });
                    }
                    if (motivo) {
                        return res.status(400).json({ success: false, msg: 'El archivo no es un PDF válido' });
                    }
                }

                nuevosDocs.push(...req.files.map((file, index) => {
                    const nombreSeguro = sanitizeFileName(file.originalname);
                    const nombreGuardado = `${uploadTimestamp}-${index}-${nombreSeguro}`;
                    // Buscar el tipo correspondiente en tiposDocumentos según el indice
                    const tipoInfo = tiposDocumentos.find(t => t.index === index);
                    const tipo = tipoInfo ? tipoInfo.tipo : 'Documento adjunto';
                    return {
                        tipo: tipo,
                        nombre: nombreGuardado,
                        nombreOriginal: file.originalname,
                        url: `${obtenerBaseUrlBackend(req)}/api/proveedor/${encodeURIComponent(proveedor.RazonSocial)}/documentos/${encodeURIComponent(nombreGuardado)}`
                    };
                }));
            }

            // Combinar documentos existentes + nuevos
            const tiposNuevos = new Set(nuevosDocs.map((doc) => doc.tipo));
            const todosDocs = [
                ...existingDocs.filter((doc) => !tiposNuevos.has(doc.tipo)),
                ...nuevosDocs
            ];

            // Actualizar el proveedor y dejarlo pendiente de revisión del oficial.
            // Solo aprobarPreRegistro cambia el estado a "Actualizado".
            const updateData = {
                ...datosFinales,
                CorreoElectronico,
                NombreRepresentante,
                TipoDocumentoRepresentante,
                NumeroIdentificacion,
                TelefonoRepresentante,
                CorreoElectronicoRepresentante,
                NombreRepresentanteComercial,
                CargoRepresentanteComercial,
                TelefonoRepresentanteComercial,
                CorreoElectronicoRepresentanteComercial,
                NombresApellidosResponsable,
                CargoResponsableFacturacion,
                CorreoElectronicoResponsable,
                TipoProveedor,
                ResponsabilidadesTributariasRUT: responsabilidadesTributariasRUTFinal,
                Documentos: todosDocs,
                estadoProveedor: proveedor.estadoProveedor === 'Pre-registro' ? 'Pre-registro' : 'Pendiente Actualización',
                tokenActualizacion: null, // Eliminar token (uso único)
                tokenActualizacionExpiracion: null,
                fechaActualización: new Date().toISOString()
            };
            // Elimnar campos undefined
            Object.keys(updateData).forEach(key => {
                if (updateData[key] === undefined) delete updateData[key];
            });

            const filesWithBuffers = req.files ? req.files.map((f, idx) => ({
                buffer: f.buffer,
                originalname: f.originalname,
                savedName: nuevosDocs[idx]?.nombre // usamos el nombre generado
            })) : null;
            // Actualizar en SharePoint
            await sharePointService.updateSupplier(proveedor.RazonSocial, updateData, filesWithBuffers, anioObjetivo);

            // Obtener el proveedor actualizado
            const proveedorActualizado = await sharePointService.getSupplierByRazonSocial(razonSocialFinal);

            // Enviar correo a la empresa para revisión
            try {
                await enviarCorreoRevisionEmpresa(proveedorActualizado);
                console.log('Correo de revisión enviado a la empresa')
            } catch (emailError) {
                console.error('Error al notificar a la empresa:', emailError);
            }

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: proveedorActualizado,
                msg: "Datos enviados para revisión del oficial de cumplimiento"
            });

        } catch (error) {
            return responderError(res, error, { msg: "Error al actualizar los datos" });
        }
    },

    // Función para solicitar actualización al proveedor por medio de correo
    solicitarActualizacion: async (req, res) => {
        try {
            const { razonSocial } = req.params;

            // Validar que el proveedor exista
            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: "Proveedor no encontrado"
                });
            }

            const anioObjetivo = new Date().getFullYear().toString(); // o el año siguiente
            // Generar token único
            const crypto = await import('node:crypto');
            const tokenActualizacion = crypto.default.randomBytes(32).toString('hex');


            // Actualizar el estado del proveedor a "Pendiente Actualización" y guardar el token único con expiración
            await sharePointService.updateSupplier(razonSocial, {
                tokenActualizacion: tokenActualizacion,
                estadoProveedor: "Pendiente Actualización",
                tokenActualizacionExpiracion: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(), // 15 días
                anioActualizacionPendiente: anioObjetivo
            });

            // Obtener el proveedor actualizado
            const proveedorActualizado = await sharePointService.getSupplierByRazonSocial(razonSocial);

            // Enviar correo de actualización con el enlace que incluya el token y el año
            await enviarCorreoActualizacion(proveedorActualizado.CorreoElectronico, tokenActualizacion);

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: proveedorActualizado,
                msg: "Correo de actualización enviado exitosamente"
            });

        } catch (error) {
            return responderError(res, error, { msg: "Error al solicitar la actualización" });
        }
    },

    aprobarPreRegistro: async (req, res) => {
        try {
            const { razonSocial } = req.params;
            const { comentario } = req.body;

            // Validar que el usuario tenga permiso de aprobación
            const rolAprobador = normalizarRol(req.usuario?.rol);
            if (![ROLES.ADMINISTRADORES, ROLES.OFICIAL_CUMPLIMIENTO].includes(rolAprobador)) {
                return res.status(403).json({
                    success: false,
                    msg: 'No tienes permisos para esta acción'
                });
            }

            // Validar que el proveedor exista
            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: "Proveedor no encontrado"
                });
            }

            // Validar que el proveedor esté en estado "Pre-registro" o "Pendiente Actualización"
            if (proveedor.estadoProveedor !== "Pre-registro" && proveedor.estadoProveedor !== 'Pendiente Actualización') {
                return res.status(400).json({
                    success: false,
                    msg: "Este proveedor no está en estado de Pre-registro o de Actualización pendiente"
                });
            }

            const comentarioTexto = String(comentario ?? '').trim().slice(0, 1000);
            const archivoEvaluacion = req.file;

            if (!archivoEvaluacion) {
                return res.status(400).json({
                    success: false,
                    msg: 'Debe adjuntar el archivo "Evaluación de Riesgos" para aprobar el registro'
                });
            }

            const motivoArchivo = validarArchivoMulter(archivoEvaluacion);
            if (motivoArchivo === 'tamano') {
                return res.status(413).json({ success: false, msg: 'El archivo supera los 10 MB permitidos' });
            }
            if (motivoArchivo === 'tamano_minimo') {
                return res.status(400).json({ success: false, msg: `El archivo es demasiado pequeño (mínimo ${MIN_FILE_SIZE_KB} KB). Verifica que no esté vacío o dañado.` });
            }
            if (motivoArchivo === 'activo') {
                return res.status(400).json({ success: false, msg: 'El archivo contiene contenido no permitido' });
            }
            if (motivoArchivo) {
                return res.status(400).json({ success: false, msg: 'El archivo de Evaluación de Riesgos no es un PDF válido' });
            }

            // Determinar el nuevo estado según el caso
            const esPreRegistro = proveedor.estadoProveedor === "Pre-registro";
            const nuevoEstado = esPreRegistro ? "Registrado" : "Actualizado";
            const cicloDebidaDiligencia = calcularCicloDebidaDiligencia(new Date());

            const timestamp = Date.now();
            const nombreSeguro = sanitizeFileName(archivoEvaluacion.originalname);
            const nombreGuardado = `evaluacion-riesgos-${timestamp}-${nombreSeguro}`;
            const docsExistentes = Array.isArray(proveedor.Documentos) ? proveedor.Documentos : [];
            const documentoEvaluacion = {
                tipo: 'EVALUACIÓN DE RIESGOS',
                nombre: nombreGuardado,
                nombreOriginal: archivoEvaluacion.originalname,
                url: `${obtenerBaseUrlBackend(req)}/api/proveedor/${encodeURIComponent(proveedor.RazonSocial)}/documentos/${encodeURIComponent(nombreGuardado)}`,
                fechaCarga: new Date().toISOString(),
                cargadoPor: req.usuario?.email || req.usuario?.nombre || null
            };

            // Actualizar el estado del proveedor, ciclo de debida diligencia y documento de evaluación
            await sharePointService.updateSupplier(razonSocial, {
                estadoProveedor: nuevoEstado,
                comentarioAprobacion: comentarioTexto || null,
                fechaAprobacion: new Date(cicloDebidaDiligencia.fecha_debida_diligencia),
                aprobadoPor: req.usuario.nombre,
                evaluacionRiesgos: {
                    nombre: nombreGuardado,
                    nombreOriginal: archivoEvaluacion.originalname,
                    url: documentoEvaluacion.url,
                    fecha: new Date(cicloDebidaDiligencia.fecha_debida_diligencia).toISOString(),
                    usuario: req.usuario?.email || req.usuario?.nombre || null,
                    comentario: comentarioTexto || null
                },
                Documentos: [...docsExistentes, documentoEvaluacion],
                ...cicloDebidaDiligencia
            }, [{
                buffer: archivoEvaluacion.buffer,
                originalname: archivoEvaluacion.originalname,
                savedName: nombreGuardado
            }]);

            // Obtener el proveedor actualizado despúes del cambio
            const proveedorActualizado = await sharePointService.getSupplierByRazonSocial(razonSocial);

            // Enviar correo de según el caso
            if (esPreRegistro) {
                await enviarCorreoAprobacion(proveedorActualizado)
            } else {
                await enviarCorreoAprobacionActualizacion(proveedorActualizado);
            }

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: proveedorActualizado,
                msg: esPreRegistro ? "Pre-registro aprobado exitosamente" : "Actualización aprobada exitosamente"
            });

        } catch (error) {
            return responderError(res, error, { msg: "Error al aprobar" });
        }
    },

    rechazarPreRegistro: async (req, res) => {
        try {
            const { razonSocial } = req.params;
            const { comentario } = req.body;

            // Validar que el usuario tenga permiso de aprobación/rechazo
            const rolAprobador = normalizarRol(req.usuario?.rol);
            if (![ROLES.ADMINISTRADORES, ROLES.OFICIAL_CUMPLIMIENTO].includes(rolAprobador)) {
                return res.status(403).json({
                    success: false,
                    msg: 'No tienes permisos para esta acción'
                });
            }

            // Validar que el proveedor exista
            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: "Proveedor no encontrado"
                });
            }

            // Validar que el proveedor esté en estado "Pre-registro" o "Pendiente Actualización"
            if (proveedor.estadoProveedor !== "Pre-registro" && proveedor.estadoProveedor !== "Pendiente Actualización") {
                return res.status(400).json({
                    success: false,
                    msg: "Este proveedor no está en estado de Pre-registro o Pendiente Actualización"
                });
            }

            const comentarioTexto = String(comentario ?? '').trim().slice(0, 1000);

            // Actualizar el estado del proveedor a "Inactivo"
            await sharePointService.updateSupplier(razonSocial, {
                estadoProveedor: "Inactivo",
                comentarioAprobacion: comentarioTexto || null,
                fechaAprobacion: new Date(),
                aprobadoPor: req.usuario?.nombre || req.usuario?.email || null
            });

            // Obtener el proveedor actualizado despúes del cambio
            const proveedorActualizado = await sharePointService.getSupplierByRazonSocial(razonSocial);

            // Enviar correo de rechazo al proveedor
            /* try {
                await enviarCorreoRechazar(proveedorActualizado);
            } catch (mailError) {
                console.warn('Falló el envío del correo de rechazo:', mailError);
            } */

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: proveedorActualizado,
                msg: "Pre-registro rechazado"
            });

        } catch (error) {
            return responderError(res, error, { msg: "Error al rechazar el pre-registro" });
        }
    },

    solicitarCambiosPreRegistro: async (req, res) => {
        try {
            const { razonSocial } = req.params;
            const { comentario } = req.body;

            const rolAprobador = normalizarRol(req.usuario?.rol);
            if (![ROLES.ADMINISTRADORES, ROLES.OFICIAL_CUMPLIMIENTO].includes(rolAprobador)) {
                return res.status(403).json({
                    success: false,
                    msg: 'No tienes permisos para esta acción'
                });
            }

            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: "Proveedor no encontrado"
                });
            }

            if (proveedor.estadoProveedor !== "Pre-registro" && proveedor.estadoProveedor !== "Pendiente Actualización") {
                return res.status(400).json({
                    success: false,
                    msg: "Solo se pueden solicitar cambios a proveedores en pre-registro o pendiente actualización"
                });
            }

            const comentarioTexto = String(comentario ?? '').trim().slice(0, 1000);
            if (!comentarioTexto) {
                return res.status(400).json({
                    success: false,
                    msg: "Debe ingresar un comentario para solicitar cambios"
                });
            }

            // Reutiliza mecanismo de token de actualización: nuevo token con vencimiento (sobrescribe al anterior).
            const crypto = await import('node:crypto');
            const tokenActualizacion = crypto.default.randomBytes(32).toString('hex');
            const expiracion = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();

            // Mantiene el estado actual (Pre-registro / Pendiente Actualización).
            await sharePointService.updateSupplier(razonSocial, {
                comentarioAprobacion: comentarioTexto,
                revisorAprobacion: req.usuario.email || req.usuario.nombre || "Sistema",
                fechaAprobacion: new Date().toISOString(),
                tokenActualizacion,
                tokenActualizacionExpiracion: expiracion
            });

            const proveedorActualizado = await sharePointService.getSupplierByRazonSocial(razonSocial);

            try {
                await enviarCorreoSolicitudCambios(proveedorActualizado, tokenActualizacion);
            } catch (mailError) {
                console.warn("Falló el envío del correo de solicitud de cambios:", mailError);
            }

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: proveedorActualizado,
                msg: "Solicitud de cambios enviada al proveedor"
            });

        } catch (error) {
            return responderError(res, error, { msg: "Error al solicitar cambios" });
        }
    },

    // Función para inactivar un proveedor en lugar de eliminar
    inactivarProveedor: async (req, res) => {
        try {
            const { razonSocial } = req.params;

            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            if (!proveedor) {
                return res.status(404).json({
                    success: false,
                    msg: "Razón Social no encontrada"
                });
            }

            await sharePointService.updateSupplier(razonSocial, {
                estadoProveedor: "Inactivo",
                fechaActualización: new Date(),
            })

            const estadoActualizado = await sharePointService.getSupplierByRazonSocial(razonSocial);

            invalidarCacheResumen();
            res.status(200).json({
                success: true,
                data: estadoActualizado,
                msg: 'Estado actualizado a "Inactivo"'
            })

        } catch (error) {
            return responderError(res, error, { msg: "Error al actualizar el estado" });
        }
    },

    eliminarProveedor: async (req, res) => {
        try {
            if (normalizarRol(req.usuario?.rol) !== ROLES.ADMINISTRADORES) {
                return res.status(403).json({ success: false, msg: 'No tienes permisos para esta acción' });
            }

            const razonSocial = String(req.params.razonSocial || '').trim();
            if (!razonSocial) {
                return res.status(400).json({ success: false, msg: 'La razón social es obligatoria' });
            }

            const proveedor = await sharePointService.getSupplierByRazonSocial(razonSocial);
            if (!proveedor) {   
                return res.status(404).json({ success: false, msg: 'Proveedor no encontrado' });
            }

            await sharePointService.deleteSupplierBaseFolder(razonSocial);
            invalidarCacheResumen();

            console.log(`Proveedor eliminado por admin: ${razonSocial}`);
            return res.status(200).json({
                success: true,
                msg: 'Proveedor eliminado exitosamente'
            });
        } catch (error) {
            return responderError(res, error, { msg: 'Error al eliminar el proveedor' });
        }
    }
}

export default httpProveedor;
