import writeXlsxFile from 'write-excel-file/node';

// Función de calculo para dias y estado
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
  return diasParaVencimiento <= 0 ? 'Vencido' : 'Vigente'
}


// Neutraliza prefijos de fórmula para mitigar Excel Formula Injection (CWE-1236).
export function neutralizarFormulaExcel(valor = '') {
  const texto = String(valor ?? '');
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

// Convertimos las fechas (Date, ISO string, timestamp) a texto legible en Excel.
function formatearFecha(valor) {
  if (!valor) return '';
  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(fecha.getTime())) return neutralizarFormulaExcel(valor);
  return neutralizarFormulaExcel(fecha.toLocaleString('es-CO', { timeZone: 'America/Bogota' }));
}


// Convertimos booleanos/valores varios a texto legible.
function formatearValor(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) return valor.length ? neutralizarFormulaExcel(JSON.stringify(valor)) : '';
  if (typeof valor === 'object') return neutralizarFormulaExcel(JSON.stringify(valor));
  return neutralizarFormulaExcel(valor);
}

// Convertimos un arreglo de documentos a texto legible para una celda.
function formatearDocumentos(documentos) {
  if (!Array.isArray(documentos) || documentos.length === 0) return '';
  const resumen = documentos.map((doc, i) => {
    const tipo = doc?.tipo || 'Documento';
    const nombre = doc?.nombreOriginal || doc?.nombre || 'Sin nombre';
    const fecha = formatearFecha(doc?.fechaCarga);
    return `${i + 1}. ${tipo}: ${nombre}${fecha ? ` (${fecha})` : ''}`;
  }).join(' | ');
  return neutralizarFormulaExcel(resumen);
}

// Convertimos accionistas/socios a texto legible para una celda (resumen).
function formatearAccionistas(accionistas) {
  if (!Array.isArray(accionistas) || accionistas.length === 0) return '';
  const resumen = accionistas.map((s, i) => {
    const nombre = s?.RazonSocialNombre || 'Sin nombre';
    const tipo = s?.TipoPersonaSocio || '';
    const id = s?.TipoNumeroIdentificacion || '';
    const part = s?.Participacion ?? '';
    const bfs = Array.isArray(s?.BeneficiariosFinales) ? s.BeneficiariosFinales.length : 0;
    return `${i + 1}. ${nombre}${tipo ? ` [${tipo}]` : ''}${id ? ` - ${id}` : ''}${part !== '' ? ` - ${part}%` : ''}${bfs ? ` - BF: ${bfs}` : ''}`;
  }).join(' | ');
  return neutralizarFormulaExcel(resumen);
}

function construirHoja(sheetName, columnas, registros) {
  const filaEncabezado = columnas.map((col) => ({
    value: col.header,
    type: String,
    fontWeight: 'bold',
    textColor: '#FFFFFF',
    backgroundColor: '#3454D1',
    align: 'center',
    alignVertical: 'center',
    wrap: true,
    height: 22,
  }));

  const filasDatos = registros.map((reg) =>
    columnas.map((col) => {
      const val = reg[col.key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        return { value: val, type: Number, alignVertical: 'top', wrap: true };
      }
      return { value: String(val ?? ''), type: String, alignVertical: 'top', wrap: true };
    })
  );

  return {
    sheet: sheetName,
    data: [filaEncabezado, ...filasDatos],
    columns: columnas.map((c) => ({ width: c.width })),
    stickyRowsCount: 1,
    autoFilter: {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columnas.length },
    },
  };
}

const COLUMNAS_PROVEEDORES = [
  { header: 'Razón Social', key: 'RazonSocial', width: 35 },
  { header: 'Nombre Comercial', key: 'NombreComercial', width: 30 },
  { header: 'Tipo de Contribuyente', key: 'TipoContribuyente', width: 22 },
  { header: 'Tipo de Empresa', key: 'TipoEmpresa', width: 18 },
  { header: 'Tipo de Proveedor', key: 'TipoProveedor', width: 28 },
  { header: 'País', key: 'Pais', width: 16 },
  { header: 'Código País', key: 'CodigoPais', width: 12 },
  { header: 'Tipo de Documento', key: 'TipoDocumentoProveedor', width: 22 },
  { header: 'NIT / Identificación', key: 'NIT', width: 20 },
  { header: 'DV', key: 'DV', width: 8 },
  { header: 'Departamento', key: 'Departamento', width: 20 },
  { header: 'Código Departamento', key: 'CodigoDepartamento', width: 14 },
  { header: 'Ciudad', key: 'Ciudad', width: 20 },
  { header: 'Código Municipio/Ciudad', key: 'CodigoMunicipio', width: 16 },
  { header: 'Dirección de Notificación', key: 'DireccionNotificacion', width: 35 },
  { header: 'Actividad Económica CIIU', key: 'ActividadEconomicaCIIU', width: 14 },
  { header: 'Responsabilidades Tributarias RUT', key: 'ResponsabilidadesTributariasRUT', width: 40 },
  { header: 'Correo Electrónico Principal', key: 'CorreoElectronico', width: 32 },
  { header: 'Teléfono', key: 'Telefono', width: 18 },

  { header: 'Representante Legal - Nombre', key: 'NombreRepresentante', width: 30 },
  { header: 'Representante Legal - Tipo Documento', key: 'TipoDocumentoRepresentante', width: 20 },
  { header: 'Representante Legal - No. Identificación', key: 'NumeroIdentificacion', width: 20 },
  { header: 'Representante Legal - Teléfono', key: 'TelefonoRepresentante', width: 18 },
  { header: 'Representante Legal - Correo', key: 'CorreoElectronicoRepresentante', width: 30 },

  { header: 'Representante Comercial - Nombre', key: 'NombreRepresentanteComercial', width: 30 },
  { header: 'Representante Comercial - Cargo', key: 'CargoRepresentanteComercial', width: 22 },
  { header: 'Representante Comercial - Teléfono', key: 'TelefonoRepresentanteComercial', width: 18 },
  { header: 'Representante Comercial - Correo', key: 'CorreoElectronicoRepresentanteComercial', width: 30 },

  { header: 'Responsable Facturación - Nombre', key: 'NombresApellidosResponsable', width: 30 },
  { header: 'Responsable Facturación - Cargo', key: 'CargoResponsableFacturacion', width: 22 },
  { header: 'Responsable Facturación - Correo', key: 'CorreoElectronicoResponsable', width: 30 },

  { header: 'Persona Contable - Nombre', key: 'PersonaContactoContable', width: 30 },
  { header: 'Persona Contable - Teléfono', key: 'PersonaContactoContableTelefono', width: 18 },
  { header: 'Persona Contable - Correo', key: 'PersonaContactoContableCorreo', width: 30 },

  { header: 'Retención Renta', key: 'RetencionRenta', width: 14 },
  { header: 'Tarifa Renta (%)', key: 'TarifaRenta', width: 14 },
  { header: 'Responsable IVA', key: 'ResponsableIVA', width: 14 },
  { header: 'Retención IVA', key: 'RetencionIVA', width: 14 },
  { header: 'Tarifa IVA (%)', key: 'TarifaIVA', width: 14 },
  { header: 'Retención ICA', key: 'RetencionICA', width: 14 },
  { header: 'Tarifa ICA (%)', key: 'TarifaICA', width: 14 },

  { header: 'Cuenta Contable por Pagar', key: 'CuentaContablePorPagar', width: 22 },
  { header: 'Cuenta Contable por Cobrar', key: 'CuentaContablePorCobrar', width: 22 },
  { header: 'Cuenta Contable por Anticipos', key: 'CuentaContablePorAnticipos', width: 22 },

  { header: 'Banco', key: 'Tesoreria_NombreBanco', width: 24 },
  { header: 'Tipo de Cuenta Bancaria', key: 'Tesoreria_TipoCuentaBancaria', width: 18 },
  { header: 'Número de Cuenta Bancaria', key: 'Tesoreria_NumeroCuentaBancaria', width: 24 },
  { header: 'Código SWIFT', key: 'Tesoreria_CodigoSwift', width: 16 },
  { header: 'Código ABA', key: 'Tesoreria_CodigoABA', width: 16 },

  { header: 'Estado del Proveedor', key: 'estadoProveedor', width: 22 },
  { header: 'Fecha de Registro', key: 'fecha_registro', width: 22 },
  { header: 'Fecha Aprobación', key: 'fechaAprobacion', width: 22 },
  { header: 'Fecha Debida Diligencia', key: 'fecha_debida_diligencia', width: 22 },
  { header: 'Próxima Actualización', key: 'proxima_actualizacion', width: 22 },
  { header: 'Días para Vencimiento', key: 'dias_para_vencimiento', width: 14 },
  { header: 'Estado de Alerta', key: 'estado_alerta', width: 16 },
  { header: 'Preaviso 30 días Enviado', key: 'preaviso_30_dias_enviado', width: 16 },

  { header: 'Tiene Accionistas/Socios >=5%', key: 'TieneAccionistas5', width: 16 },
  { header: 'Accionistas/Socios (resumen)', key: 'AccionistasSociosResumen', width: 60 },
  { header: 'Documentos Adjuntos (Resumen)', key: 'DocumentosResumen', width: 60 },
];

const COLUMNAS_ACCIONISTAS = [
  { header: 'Razón Social Proveedor', key: 'RazonSocialProveedor', width: 35 },
  { header: 'NIT / Identificación Proveedor', key: 'NitProveedor', width: 22 },
  { header: 'Tipo Contribuyente', key: 'TipoContribuyente', width: 20 },
  { header: 'No. Socio', key: 'NoSocio', width: 10 },
  { header: 'Socio - Razón Social/Nombre', key: 'SocioNombre', width: 32 },
  { header: 'Socio - Tipo Persona', key: 'SocioTipoPersona', width: 18 },
  { header: 'Socio - Tipo/Número Identificación', key: 'SocioIdentificacion', width: 28 },
  { header: 'Socio - Fecha Expedición', key: 'SocioFechaExpedicion', width: 16 },
  { header: 'Socio - Participación (%)', key: 'SocioParticipacion', width: 14 },
  { header: 'Socio - Dirección', key: 'SocioDireccion', width: 30 },
  { header: 'Socio - Ciudad', key: 'SocioCiudad', width: 20 },
  { header: 'No. Beneficiario Final', key: 'NoBF', width: 12 },
  { header: 'BF - Nombre Persona Natural', key: 'BFNombre', width: 30 },
  { header: 'BF - Tipo/Número Identificación', key: 'BFIdentificacion', width: 28 },
  { header: 'BF - Estructura Titularidad/Control', key: 'BFEstructura', width: 30 },
  { header: 'BF - Participación (%)', key: 'BFParticipacion', width: 14 },
  { header: 'BF - Dirección', key: 'BFDireccion', width: 30 },
  { header: 'BF - Ciudad/País', key: 'BFCiudadPais', width: 22 },
];

const COLUMNAS_DOCUMENTOS = [
  { header: 'Razón Social Proveedor', key: 'RazonSocialProveedor', width: 35 },
  { header: 'NIT / Identificación Proveedor', key: 'NitProveedor', width: 22 },
  { header: 'Tipo Documento', key: 'TipoDocumento', width: 35 },
  { header: 'Nombre Original', key: 'NombreOriginal', width: 40 },
  { header: 'Nombre Archivo', key: 'NombreArchivo', width: 40 },
  { header: 'Fecha de Carga', key: 'FechaCarga', width: 22 },
];

export async function generarReporteProveedoresXlsx(proveedores = [])
{
  const filasProveedores = proveedores.map((p) => {
    const diasCalculados = calcularDiasParaVencimiento(p.proxima_actualizacion, new Date());
    const estadoAlertaCalculado = calcularEstadoAlerta(diasCalculados);
    
    return {
      RazonSocial: formatearValor(p.RazonSocial),
      NombreComercial: formatearValor(p.NombreComercial),
      TipoContribuyente: formatearValor(p.TipoContribuyente),
      TipoEmpresa: formatearValor(p.TipoEmpresa),
      TipoProveedor: formatearValor(p.TipoProveedor === 'Otro' ? (p.OtroTipoProveedor || p.TipoProveedor) : p.TipoProveedor),
      Pais: formatearValor(p.Pais),
      CodigoPais: formatearValor(p.CodigoPais),
      TipoDocumentoProveedor: formatearValor(p.TipoDocumentoProveedor),
      NIT: formatearValor(p.NIT || p.NumeroIdentificacion),
      DV: formatearValor(p.DV),
      Departamento: formatearValor(p.Departamento),
      CodigoDepartamento: formatearValor(p.CodigoDepartamento),
      Ciudad: formatearValor(p.Ciudad),
      CodigoMunicipio: formatearValor(p.CodigoMunicipio),
      DireccionNotificacion: formatearValor(p.DireccionNotificacion),
      ActividadEconomicaCIIU: formatearValor(p.ActividadEconomicaCIIU),
      ResponsabilidadesTributariasRUT: formatearValor(p.ResponsabilidadesTributariasRUT || 'Sin registrar'),
      CorreoElectronico: formatearValor(p.CorreoElectronico),
      Telefono: formatearValor(p.Telefono),

      NombreRepresentante: formatearValor(p.NombreRepresentante),
      TipoDocumentoRepresentante: formatearValor(p.TipoDocumentoRepresentante),
      NumeroIdentificacion: formatearValor(p.NumeroIdentificacion || p.DocumentoRepresentante),
      TelefonoRepresentante: formatearValor(p.TelefonoRepresentante),
      CorreoElectronicoRepresentante: formatearValor(p.CorreoElectronicoRepresentante),

      NombreRepresentanteComercial: formatearValor(p.NombreRepresentanteComercial),
      CargoRepresentanteComercial: formatearValor(p.CargoRepresentanteComercial),
      TelefonoRepresentanteComercial: formatearValor(p.TelefonoRepresentanteComercial),
      CorreoElectronicoRepresentanteComercial: formatearValor(p.CorreoElectronicoRepresentanteComercial),

      NombresApellidosResponsable: formatearValor(p.NombresApellidosResponsable),
      CargoResponsableFacturacion: formatearValor(p.CargoResponsableFacturacion),
      CorreoElectronicoResponsable: formatearValor(p.CorreoElectronicoResponsable),

      PersonaContactoContable: formatearValor(p.PersonaContactoContable),
      PersonaContactoContableTelefono: formatearValor(p.PersonaContactoContableTelefono),
      PersonaContactoContableCorreo: formatearValor(p.PersonaContactoContableCorreo),

      RetencionRenta: formatearValor(p.RetencionRenta),
      TarifaRenta: formatearValor(p.TarifaRenta),
      ResponsableIVA: formatearValor(p.ResponsableIVA),
      RetencionIVA: formatearValor(p.RetencionIVA),
      TarifaIVA: formatearValor(p.TarifaIVA),
      RetencionICA: formatearValor(p.RetencionICA),
      TarifaICA: formatearValor(p.TarifaICA),

      CuentaContablePorPagar: formatearValor(p.CuentaContablePorPagar),
      CuentaContablePorCobrar: formatearValor(p.CuentaContablePorCobrar),
      CuentaContablePorAnticipos: formatearValor(p.CuentaContablePorAnticipos),

      Tesoreria_NombreBanco: formatearValor(p.Tesoreria_NombreBanco),
      Tesoreria_TipoCuentaBancaria: formatearValor(p.Tesoreria_TipoCuentaBancaria),
      Tesoreria_NumeroCuentaBancaria: formatearValor(p.Tesoreria_NumeroCuentaBancaria),
      Tesoreria_CodigoSwift: formatearValor(p.Tesoreria_CodigoSwift),
      Tesoreria_CodigoABA: formatearValor(p.Tesoreria_CodigoABA),

      estadoProveedor: formatearValor(p.estadoProveedor),
      fecha_registro: formatearFecha(p.fecha_registro || p.fechaRegistroCompleto || p.fechaRegistroInicial),
      fechaAprobacion: formatearFecha(p.fechaAprobacion),
      fecha_debida_diligencia: formatearFecha(p.fecha_debida_diligencia),
      proxima_actualizacion: formatearFecha(p.proxima_actualizacion),
      dias_para_vencimiento: formatearValor(diasCalculados),
      estado_alerta: formatearValor(estadoAlertaCalculado),
      preaviso_30_dias_enviado: formatearValor(p.preaviso_30_dias_enviado),

      TieneAccionistas5: formatearValor(p.TieneAccionistas5),
      AccionistasSociosResumen: formatearAccionistas(p.AccionistasSocios),
      DocumentosResumen: formatearDocumentos(p.Documentos),
    }
  });

  const filasAccionistas = [];
  for (const p of proveedores) {
    const socios = Array.isArray(p.AccionistasSocios) ? p.AccionistasSocios : [];
    socios.forEach((s, idxSocio) => {
      const bfs = Array.isArray(s?.BeneficiariosFinales) ? s.BeneficiariosFinales : [];
      if (bfs.length === 0) {
        filasAccionistas.push({
          RazonSocialProveedor: formatearValor(p.RazonSocial),
          NitProveedor: formatearValor(p.NIT || p.NumeroIdentificacion),
          TipoContribuyente: formatearValor(p.TipoContribuyente),
          NoSocio: idxSocio + 1,
          SocioNombre: formatearValor(s?.RazonSocialNombre),
          SocioTipoPersona: formatearValor(s?.TipoPersonaSocio),
          SocioIdentificacion: formatearValor(s?.TipoNumeroIdentificacion),
          SocioFechaExpedicion: formatearFecha(s?.FechaExpedicion),
          SocioParticipacion: formatearValor(s?.Participacion),
          SocioDireccion: formatearValor(s?.Direccion),
          SocioCiudad: formatearValor(s?.Ciudad),
        });
        return;
      }

      bfs.forEach((bf, idxBf) => {
        filasAccionistas.push({
          RazonSocialProveedor: formatearValor(p.RazonSocial),
          NitProveedor: formatearValor(p.NIT || p.NumeroIdentificacion),
          TipoContribuyente: formatearValor(p.TipoContribuyente),
          NoSocio: idxSocio + 1,
          SocioNombre: formatearValor(s?.RazonSocialNombre),
          SocioTipoPersona: formatearValor(s?.TipoPersonaSocio),
          SocioIdentificacion: formatearValor(s?.TipoNumeroIdentificacion),
          SocioFechaExpedicion: formatearFecha(s?.FechaExpedicion),
          SocioParticipacion: formatearValor(s?.Participacion),
          SocioDireccion: formatearValor(s?.Direccion),
          SocioCiudad: formatearValor(s?.Ciudad),
          NoBF: idxBf + 1,
          BFNombre: formatearValor(bf?.NombrePersonaNatural),
          BFIdentificacion: formatearValor(bf?.TipoNumeroIdentificacion),
          BFEstructura: formatearValor(bf?.EstructuraTitularidadControl),
          BFParticipacion: formatearValor(bf?.Participacion),
          BFDireccion: formatearValor(bf?.Direccion),
          BFCiudadPais: formatearValor(bf?.CiudadPais),
        });
      });
    });
  }

  const filasDocumentos = [];
  for (const p of proveedores) {
    const docs = Array.isArray(p.Documentos) ? p.Documentos : [];
    for (const doc of docs) {
      filasDocumentos.push({
        RazonSocialProveedor: formatearValor(p.RazonSocial),
        NitProveedor: formatearValor(p.NIT || p.NumeroIdentificacion),
        TipoDocumento: formatearValor(doc?.tipo),
        NombreOriginal: formatearValor(doc?.nombreOriginal || doc?.nombre),
        NombreArchivo: formatearValor(doc?.nombre),
        FechaCarga: formatearFecha(doc?.fechaCarga),
      });
    }
  }

  const hojas = [
    construirHoja('Proveedores', COLUMNAS_PROVEEDORES, filasProveedores),
    construirHoja('Accionistas_Socios', COLUMNAS_ACCIONISTAS, filasAccionistas),
    construirHoja('Documentos', COLUMNAS_DOCUMENTOS, filasDocumentos),
  ];

  return writeXlsxFile(hojas).toBuffer();
}

export function obtenerNombreReporteProveedores() {
  const fecha = new Date().toISOString().slice(0, 10);
  return `reporte-proveedores-${fecha}.xlsx`;
}
