import ExcelJS from 'exceljs';

const VARIABLES_PROVEEDOR = [
  // Identificación / Empresa
  { seccion: 'Identificación / Empresa', variable: 'RazonSocial', etiqueta: 'Razón social / Nombre completo', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'NombreComercial', etiqueta: 'Nombre comercial', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Opcional' },
  { seccion: 'Identificación / Empresa', variable: 'TipoContribuyente', etiqueta: 'Tipo de contribuyente', aplicaA: 'Ambos', tipo: 'Lista (Persona Natural / Persona Jurídica)', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'TipoEmpresa', etiqueta: 'Tipo de empresa', aplicaA: 'Persona Jurídica', tipo: 'Lista (Pública / Privada / Mixta)', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Identificación / Empresa', variable: 'TipoProveedor', etiqueta: 'Tipo de proveedor', aplicaA: 'Ambos', tipo: 'Lista / Texto (Otro)', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'Pais', etiqueta: 'País', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'TipoDocumentoProveedor', etiqueta: 'Tipo de documento de identificación', aplicaA: 'Ambos', tipo: 'Lista (depende de país)', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'NIT', etiqueta: 'Número de identificación / NIT', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'DV', etiqueta: 'Dígito de verificación (DV)', aplicaA: 'Ambos', tipo: 'Texto numérico', obligatoriedad: 'Condicional (Colombia + NIT)' },
  { seccion: 'Identificación / Empresa', variable: 'Departamento', etiqueta: 'Departamento', aplicaA: 'Ambos', tipo: 'Lista (catálogo Colombia)', obligatoriedad: 'Condicional (solo Colombia)' },
  { seccion: 'Identificación / Empresa', variable: 'Ciudad', etiqueta: 'Ciudad / Municipio', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'Direccion', etiqueta: 'Dirección', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'DireccionNotificacion', etiqueta: 'Dirección de notificación', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Identificación / Empresa', variable: 'ActividadEconomicaCIIU', etiqueta: 'Actividad económica CIIU', aplicaA: 'Ambos', tipo: 'Texto (4 dígitos)', obligatoriedad: 'Obligatorio' },

  // Contacto / Representante
  { seccion: 'Contacto / Representante', variable: 'CorreoElectronico', etiqueta: 'Correo electrónico principal', aplicaA: 'Ambos', tipo: 'Correo electrónico', obligatoriedad: 'Obligatorio' },
  { seccion: 'Contacto / Representante', variable: 'Telefono', etiqueta: 'Teléfono', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Contacto / Representante', variable: 'NombreRepresentante', etiqueta: 'Nombre del representante legal', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Contacto / Representante', variable: 'TipoDocumentoRepresentante', etiqueta: 'Tipo de documento del representante legal', aplicaA: 'Persona Jurídica', tipo: 'Lista', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Contacto / Representante', variable: 'DocumentoRepresentante', etiqueta: 'Documento del representante legal', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Contacto / Representante', variable: 'TelefonoRepresentante', etiqueta: 'Teléfono del representante legal', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Contacto / Representante', variable: 'CorreoElectronicoRepresentante', etiqueta: 'Correo electrónico del representante legal', aplicaA: 'Persona Jurídica', tipo: 'Correo electrónico', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Contacto / Representante', variable: 'PersonaContacto', etiqueta: 'Persona de contacto', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Contacto / Representante', variable: 'TelefonoPersonaContacto', etiqueta: 'Teléfono persona de contacto', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Contacto / Representante', variable: 'CorreoElectronicoResponsable', etiqueta: 'Correo electrónico del responsable', aplicaA: 'Ambos', tipo: 'Correo electrónico', obligatoriedad: 'Obligatorio' },
  { seccion: 'Contacto / Representante', variable: 'PersonaContactoContable', etiqueta: 'Persona de contacto contable', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },

  // Información tributaria
  { seccion: 'Información tributaria', variable: 'BeneficiarioFinal', etiqueta: 'Beneficiario final', aplicaA: 'Ambos', tipo: 'Texto (permite N/A/NA)', obligatoriedad: 'Obligatorio (PJ); visible PN' },
  { seccion: 'Información tributaria', variable: 'RetencionRenta', etiqueta: 'Aplica retención de renta', aplicaA: 'Ambos', tipo: 'Sí/No', obligatoriedad: 'Obligatorio' },
  { seccion: 'Información tributaria', variable: 'TarifaRenta', etiqueta: 'Tarifa retención de renta (%)', aplicaA: 'Ambos', tipo: 'Número (0-100)', obligatoriedad: 'Condicional (si RetencionRenta = Sí)' },
  { seccion: 'Información tributaria', variable: 'RetencionIVA', etiqueta: 'Aplica retención de IVA', aplicaA: 'Ambos', tipo: 'Sí/No', obligatoriedad: 'Obligatorio' },
  { seccion: 'Información tributaria', variable: 'TarifaIVA', etiqueta: 'Tarifa retención de IVA (%)', aplicaA: 'Ambos', tipo: 'Número (0-100)', obligatoriedad: 'Condicional (si RetencionIVA = Sí)' },
  { seccion: 'Información tributaria', variable: 'RetencionICA', etiqueta: 'Aplica retención de ICA', aplicaA: 'Ambos', tipo: 'Sí/No', obligatoriedad: 'Obligatorio' },
  { seccion: 'Información tributaria', variable: 'TarifaICA', etiqueta: 'Tarifa retención de ICA (%)', aplicaA: 'Ambos', tipo: 'Número (0-100)', obligatoriedad: 'Condicional (si RetencionICA = Sí)' },

  // Cuentas contables
  { seccion: 'Cuentas contables', variable: 'CuentaContablePorPagar', etiqueta: 'Cuenta contable por pagar', aplicaA: 'Ambos', tipo: 'Texto (####-##-###)', obligatoriedad: 'Automática por país (editable admin)' },
  { seccion: 'Cuentas contables', variable: 'CuentaContablePorCobrar', etiqueta: 'Cuenta contable por cobrar', aplicaA: 'Ambos', tipo: 'Texto (####-##-###)', obligatoriedad: 'Automática por país (editable admin)' },
  { seccion: 'Cuentas contables', variable: 'CuentaContablePorAnticipos', etiqueta: 'Cuenta contable por anticipos', aplicaA: 'Ambos', tipo: 'Texto (####-##-###)', obligatoriedad: 'Automática por país (editable admin)' },

  // Tesorería / Bancaria
  { seccion: 'Tesorería / Bancaria', variable: 'Tesoreria_NombreBanco', etiqueta: 'Nombre del banco', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Tesorería / Bancaria', variable: 'Tesoreria_TipoCuentaBancaria', etiqueta: 'Tipo de cuenta bancaria', aplicaA: 'Ambos', tipo: 'Lista (Ahorros / Corriente)', obligatoriedad: 'Condicional (Colombia)' },
  { seccion: 'Tesorería / Bancaria', variable: 'Tesoreria_NumeroCuentaBancaria', etiqueta: 'Número de cuenta bancaria', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Obligatorio' },
  { seccion: 'Tesorería / Bancaria', variable: 'Tesoreria_CodigoSwift', etiqueta: 'Código SWIFT', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Condicional (Exterior obligatorio)' },
  { seccion: 'Tesorería / Bancaria', variable: 'Tesoreria_CodigoABA', etiqueta: 'Código ABA', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Opcional (Exterior)' },

  // Accionistas / Socios
  { seccion: 'Accionistas / Socios (PJ)', variable: 'TieneAccionistas5', etiqueta: 'Tiene accionistas/socios con participación >= 5%', aplicaA: 'Persona Jurídica', tipo: 'Sí/No', obligatoriedad: 'Obligatorio condicional (PJ)' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios', etiqueta: 'Listado de accionistas/socios', aplicaA: 'Persona Jurídica', tipo: 'Arreglo de objetos', obligatoriedad: 'Condicional (si TieneAccionistas5 = Sí)' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].RazonSocialNombre', etiqueta: 'Razón social o nombre del socio', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].TipoPersonaSocio', etiqueta: 'Tipo de persona del socio', aplicaA: 'Persona Jurídica', tipo: 'Lista (Persona Natural / Persona Jurídica)', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].TipoNumeroIdentificacion', etiqueta: 'Tipo y número de identificación del socio', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].FechaExpedicion', etiqueta: 'Fecha de expedición del documento del socio', aplicaA: 'Persona Jurídica', tipo: 'Fecha', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].Participacion', etiqueta: 'Participación del socio (%)', aplicaA: 'Persona Jurídica', tipo: 'Número (5-100, suma <= 100)', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].Direccion', etiqueta: 'Dirección del socio', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].Ciudad', etiqueta: 'Ciudad del socio', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales', etiqueta: 'Beneficiarios finales del socio PJ', aplicaA: 'Persona Jurídica', tipo: 'Arreglo de objetos', obligatoriedad: 'Condicional (si socio es PJ)' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales[].NombrePersonaNatural', etiqueta: 'Nombre persona natural beneficiario final', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales[].TipoNumeroIdentificacion', etiqueta: 'Tipo y número de identificación beneficiario final', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales[].EstructuraTitularidadControl', etiqueta: 'Estructura de titularidad y control', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales[].Participacion', etiqueta: 'Participación beneficiario final (%)', aplicaA: 'Persona Jurídica', tipo: 'Número (0-100)', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales[].Direccion', etiqueta: 'Dirección beneficiario final', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },
  { seccion: 'Accionistas / Socios (PJ)', variable: 'AccionistasSocios[].BeneficiariosFinales[].CiudadPais', etiqueta: 'Ciudad / País beneficiario final', aplicaA: 'Persona Jurídica', tipo: 'Texto', obligatoriedad: 'Obligatorio condicional' },

  // Debida diligencia / Estado
  { seccion: 'Debida diligencia / Estado', variable: 'estadoProveedor', etiqueta: 'Estado del proveedor', aplicaA: 'Ambos', tipo: 'Lista (estado del flujo)', obligatoriedad: 'Sistema/gestión interna' },
  { seccion: 'Debida diligencia / Estado', variable: 'fecha_registro', etiqueta: 'Fecha de registro', aplicaA: 'Ambos', tipo: 'Fecha ISO', obligatoriedad: 'Sistema' },
  { seccion: 'Debida diligencia / Estado', variable: 'fechaAprobacion', etiqueta: 'Fecha de aprobación/rechazo', aplicaA: 'Ambos', tipo: 'Fecha', obligatoriedad: 'Sistema/gestión interna' },
  { seccion: 'Debida diligencia / Estado', variable: 'aprobadoPor', etiqueta: 'Usuario que aprueba/rechaza', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Sistema/gestión interna' },
  { seccion: 'Debida diligencia / Estado', variable: 'comentarioAprobacion', etiqueta: 'Comentario de aprobación/rechazo', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Condicional (obligatorio al rechazar)' },
  { seccion: 'Debida diligencia / Estado', variable: 'fecha_debida_diligencia', etiqueta: 'Fecha de debida diligencia', aplicaA: 'Ambos', tipo: 'Fecha ISO', obligatoriedad: 'Sistema' },
  { seccion: 'Debida diligencia / Estado', variable: 'proxima_actualizacion', etiqueta: 'Próxima actualización', aplicaA: 'Ambos', tipo: 'Fecha ISO', obligatoriedad: 'Sistema' },
  { seccion: 'Debida diligencia / Estado', variable: 'dias_para_vencimiento', etiqueta: 'Días para vencimiento', aplicaA: 'Ambos', tipo: 'Número', obligatoriedad: 'Sistema (calculado)' },
  { seccion: 'Debida diligencia / Estado', variable: 'estado_alerta', etiqueta: 'Estado de alerta', aplicaA: 'Ambos', tipo: 'Lista (Vigente / Vencido)', obligatoriedad: 'Sistema (calculado)' },
  { seccion: 'Debida diligencia / Estado', variable: 'preaviso_30_dias_enviado', etiqueta: 'Preaviso 30 días enviado', aplicaA: 'Ambos', tipo: 'Booleano', obligatoriedad: 'Sistema' },

  // Documentos
  { seccion: 'Documentos', variable: 'Documentos', etiqueta: 'Documentos adjuntos del proveedor', aplicaA: 'Ambos', tipo: 'Arreglo de objetos/metadatos', obligatoriedad: 'Según tipo de contribuyente y flujo' },
  { seccion: 'Documentos', variable: 'Documentos[].tipo', etiqueta: 'Tipo de documento', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Sistema/carga' },
  { seccion: 'Documentos', variable: 'Documentos[].nombre', etiqueta: 'Nombre de archivo almacenado', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Sistema/carga' },
  { seccion: 'Documentos', variable: 'Documentos[].nombreOriginal', etiqueta: 'Nombre original del archivo', aplicaA: 'Ambos', tipo: 'Texto', obligatoriedad: 'Sistema/carga' },
  { seccion: 'Documentos', variable: 'Documentos[].fechaCarga', etiqueta: 'Fecha de carga', aplicaA: 'Ambos', tipo: 'Fecha ISO', obligatoriedad: 'Sistema/carga' },
  { seccion: 'Documentos', variable: 'evaluacionRiesgos', etiqueta: 'Evaluación de riesgos (aprobación)', aplicaA: 'Ambos', tipo: 'Objeto/metadatos PDF', obligatoriedad: 'Condicional (al aprobar prerregistro/actualización)' },
];

export async function generarReporteVariablesAuditoriaXlsx() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Sistema de Gestión de Proveedores';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Variables_Proveedor', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  sheet.columns = [
    { header: 'Sección', key: 'seccion', width: 28 },
    { header: 'Nombre variable', key: 'variable', width: 45 },
    { header: 'Etiqueta en formulario', key: 'etiqueta', width: 45 },
    { header: 'Aplica a', key: 'aplicaA', width: 20 },
    { header: 'Tipo / Formato', key: 'tipo', width: 35 },
    { header: 'Obligatoriedad / Condición', key: 'obligatoriedad', width: 45 },
  ];

  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3454D1' } };
  sheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  VARIABLES_PROVEEDOR.forEach((item) => {
    const row = sheet.addRow(item);
    row.alignment = { vertical: 'top', wrapText: true };
  });

  sheet.autoFilter = {
    from: 'A1',
    to: 'F1'
  };

  return workbook.xlsx.writeBuffer();
}

export function obtenerNombreReporteVariablesAuditoria() {
  const fecha = new Date().toISOString().slice(0, 10);
  return `reporte-variables-auditoria-${fecha}.xlsx`;
}