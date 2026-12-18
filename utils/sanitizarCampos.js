const ENIE_MIN = '__ENIE_MIN__';
const ENIE_MAY = '__ENIE_MAY__';

const esVacio = (v) => v === null || v === undefined;
const aTexto = (v) => String(v ?? '');
const protegerEnies = (v) => aTexto(v).replace(/ñ/g, ENIE_MIN).replace(/Ñ/g, ENIE_MAY);
const restaurarEnies = (v) => aTexto(v).replaceAll(ENIE_MIN, 'ñ').replaceAll(ENIE_MAY, 'Ñ');
const quitarDiacriticos = (v) => aTexto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const limpiarEspacios = (v) => aTexto(v).replace(/\s+/g, ' ').trim();

export function sanitizarTextoGeneral(valor) {
    if (esVacio(valor)) return valor;
    let out = restaurarEnies(quitarDiacriticos(protegerEnies(valor)));
    out = out.replace(/[^a-zA-ZñÑ0-9\s]/g, ' ') //quitar comas,puntos,guiones,paréntisis, etc.
    return limpiarEspacios(out);
}

export function sanitizarDireccion(valor) {
    if (esVacio(valor)) return valor;
    let out = restaurarEnies(quitarDiacriticos(protegerEnies(valor)));
    out = out.replace(/[^a-zA-ZñÑ0-9\s#\-]/g, ' ') //conserva # y -
    return limpiarEspacios(out);
}

export function sanitizarNumero(valor) {
    if (esVacio(valor)) return valor;
    return aTexto(valor).replace(/[^0-9]/g, '');
}

export function sanitizarCorreo(valor) {
    if (esVacio(valor)) return valor;
    let out = quitarDiacriticos(aTexto(valor).trim().toLowerCase());
    return out.replace(/[^a-z0-9@._\-]/g, '');
}

// Solo campos de texto libre escritos a mano.
// Los campos de select/lista fija (TipoContribuyente, TipoDocumento, etc.) NO se sanitizan
// porque tienen valores válidos con tildes/formato exacto (ej. "Persona Jurídica").
const CAMPOS_TEXTO = new Set([
    'RazonSocial',
    'NombreComercial',
    'NombreRepresentanteLegal',
    'CargoRepresentanteLegal',
    'NombreContactoTesoreria',
    'CargoContactoTesoreria',
    'PersonaContactoContable',
    'NombreRepresentante',
    'NombreRepresentanteComercial',
    'CargoRepresentanteComercial',
    'NombresApellidosResponsable',
    'CargoResponsableFacturacion',
    'ActividadEconomicaCIIU',
    'Departamento',
    'Ciudad',
    'Pais',
    'Tesoreria_NombreBanco',
    'NombreBanco',
    'Observaciones',
    'RazonSocialNombre',
    'NombrePersonaNatural',
    'EstructuraTitularidadControl',
    'NombreSocio',
    'CiudadPais',
    'OtroTipoProveedor',
    'BeneficiarioFinal',
    'NIT',
    'NumeroIdentificacion',
    'TipoNumeroIdentificacion'
]);

const CAMPOS_DIRECCION = new Set([
    'DireccionNotificacion',
    'Direccion'
]);

const CAMPOS_NUMERO = new Set([
    'DV',
    'Telefono',
    'TelefonoRepresentanteLegal',
    'TelefonoContactoTesoreria',
    'PersonaContactoContableTelefono',
    'TelefonoRepresentante',
    'TelefonoRepresentanteComercial',
    'NumeroCuentaBancaria',
    'Tesoreria_NumeroCuentaBancaria',
    'Participacion',
    'CodigoPais',
    'CodigoDepartamento',
    'CodigoMunicipio'
]);

const CAMPOS_CORREO = new Set([
    'CorreoElectronico',
    'CorreoRepresentanteLegal',
    'CorreoContactoTesoreria',
    'PersonaContactoContableCorreo',
    'CorreoElectronicoRepresentante',
    'CorreoElectronicoRepresentanteComercial','CorreoElectronicoResponsable',
    'CorreoBeneficiarioFinal'
]);

const CAMPOS_PROTEGIDOS = new Set([
    'tokenRegistro',
    'tokenActualizacion',
    'tokenRegistroExpiracion',
    'tokenActualizacionExpiracion',
    '_id',
    'id',
    'estado',
    'estadoProveedor',
    'fechaRegistroInicial',
    'fechaUltimaActualizacion',
    'fechaAprobacion',
    'url',
    'uploadUrl',
    'nombre',
    'nombreOriginal',
    'Documentos',
    'archivosSubidos',
    'motivoRechazo',
    'comentarioAprobacion',
    'aprobadoPor',
    'rechazadoPor',
    'anioActualizacionPendiente',
    'anioPreRegistro',
    'ResponsabilidadesTributariasRUT'
]);

function sanitizarValorPorCampo(campo, valor) {
    if (CAMPOS_PROTEGIDOS.has(campo)) return valor;
    if (CAMPOS_CORREO.has(campo)) return sanitizarCorreo(valor);
    if (CAMPOS_DIRECCION.has(campo)) return sanitizarDireccion(valor);
    if (CAMPOS_NUMERO.has(campo)) return sanitizarNumero(valor);
    if (CAMPOS_TEXTO.has(campo)) return sanitizarTextoGeneral(valor);
    return valor;
}

export function sanitizarObjetoProveedor(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    const salida = { ...obj };

    if (Object.prototype.hasOwnProperty.call(salida, 'ResponsabilidadesTributariasRUT')) {
        const raw = salida.ResponsabilidadesTributariasRUT;
        if (raw === null || raw === undefined || raw === '') {
            salida.ResponsabilidadesTributariasRUT = raw;
        } else {
            const base = Array.isArray(raw) ? raw.join(',') : String(raw);
            const limpio = base.replace(/[^0-9,\s]/g, '');
            const codigos = [...new Set(limpio.split(',').map(s => s.trim()).filter(Boolean))];
            salida.ResponsabilidadesTributariasRUT = codigos.join(', ');
        }
    }

    for (const [campo, valor] of Object.entries(salida)) {
        if (CAMPOS_PROTEGIDOS.has(campo)) continue;

        if (Array.isArray(valor)) {
            salida[campo] = valor.map((item) => {
                if (item && typeof item === 'object' && !Array.isArray(item)) return sanitizarObjetoProveedor(item);
                if (typeof item === 'string') return sanitizarValorPorCampo(campo, item);
                return item;
            });
            continue;
        }

        if (valor && typeof valor === 'object') {
            salida[campo] = valor;  // no tocamos fechas/objetos internos
            continue;
        }
        
        salida[campo] = sanitizarValorPorCampo(campo, valor);
    }
    return salida;
}