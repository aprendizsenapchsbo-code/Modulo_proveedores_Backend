import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-011: completarRegistro con lista blanca.
 * - Campos extra del cliente (tokenRegistro, estadoProveedor, anioRegistro, …)
 *   se ignoran y no quedan en la ficha guardada.
 * - Un registro completo válido sigue respondiendo 200.
 */

vi.mock('../tareas/actualizacionMasiva.js', () => ({
  obtenerExpresion: vi.fn(() => '0 8 1 5 *'),
  cambiarExpresion: vi.fn(async () => true)
}));

let fichasGuardadas;

vi.mock('../services/sharePointServices.js', () => ({
  default: {
    getCronConfig: vi.fn(async () => ({ expresionCron: '0 8 1 5 *' })),
    saveCronConfig: vi.fn(async () => {}),
    getAllSuppliers: vi.fn(async () => ({ data: [], hasMore: false })),
    getAllSuppliersParallel: vi.fn(async () => ({ data: [], hasMore: false })),
    searchSuppliers: vi.fn(async () => []),
    getSupplierByRazonSocial: vi.fn(async () => null),
    getSupplierByToken: vi.fn(async (token) => {
      if (token === 'token-valido-12345678901234567890') {
        return {
          CorreoElectronico: 'proveedor@example.test',
          fechaRegistroInicial: new Date().toISOString(),
          estado: 'Invitación_enviada',
          tokenRegistro: 'token-valido-12345678901234567890',
          tokenRegistroExpiracion: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        };
      }
      return null;
    }),
    getSupplierByUpdateToken: vi.fn(async () => null),
    updateSupplier: vi.fn(async () => {}),
    downloadFile: vi.fn(async () => Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${' '.repeat(70 * 1024)}\ntrailer<<>>\n%%EOF`)),
    createUploadSession: vi.fn(async () => 'http://127.0.0.1:9/upload'),
    ensureFolder: vi.fn(async () => {}),
    deleteSupplierBaseFolder: vi.fn(async () => {}),
    saveSupplierData: vi.fn(async (ficha) => { fichasGuardadas.push(ficha); }),
    getSupplierFolderPath: vi.fn(() => 'carpeta/fake')
  }
}));

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async () => null),
    createUser: vi.fn(async () => ({})),
    updateUser: vi.fn(async () => ({})),
    getAllUsers: vi.fn(async () => []),
    getUsersByActivationToken: vi.fn(async () => null),
    deleteUser: vi.fn(async () => ({}))
  }
}));

vi.mock('../services/emailService.js', () => ({
  enviarCorreoRegistro: vi.fn(async () => {}),
  enviarCorreoActualizacion: vi.fn(async () => {}),
  enviarCorreoRevisionEmpresa: vi.fn(async () => {}),
  enviarCorreoAprobacion: vi.fn(async () => {}),
  enviarCorreoAprobacionActualizacion: vi.fn(async () => {}),
  enviarCorreoRechazar: vi.fn(async () => {}),
  enviarCorreoBienvenidaUsuario: vi.fn(async () => {}),
  enviarCorreoResumenActualizacion: vi.fn(async () => {})
}));

vi.mock('../services/authService.js', () => ({
  default: {
    getAccessToken: vi.fn(async () => 'test-access-token'),
    clearToken: vi.fn()
  }
}));

let app;

async function crearApp() {
  vi.resetModules();
  express.application.listen = () => ({ close: () => {} });
  const modulo = await import('../app.js');
  return modulo.default;
}

const CUERPO_VALIDO = {
  Pais: 'Colombia',
  TipoContribuyente: 'Persona Jurídica',
  TipoDocumentoProveedor: 'NIT',
  NIT: '900123456',
  DV: '1',
  RazonSocial: 'Proveedor Uno SAS',
  NombreComercial: 'Proveedor Uno',
  DireccionNotificacion: 'Calle 1',
  Departamento: 'Bogotá D.C.',
  Telefono: '5550001',
  Ciudad: 'Bogotá',
  NombreRepresentante: 'Ana Representante',
  TipoDocumentoRepresentante: 'Cédula de Ciudadanía',
  NumeroIdentificacion: '1234567890',
  TelefonoRepresentante: '5550002',
  CorreoElectronicoRepresentante: 'ana@example.test',
  NombreRepresentanteComercial: 'Luis Comercial',
  CargoRepresentanteComercial: 'Gerente',
  TelefonoRepresentanteComercial: '5550003',
  CorreoElectronicoRepresentanteComercial: 'luis@example.test',
  NombresApellidosResponsable: 'Sara Facturacion',
  CargoResponsableFacturacion: 'Contadora',
  CorreoElectronicoResponsable: 'sara@example.test',
  TipoProveedor: 'Tecnología',
  PersonaContactoContable: 'Carlos Contable',
  PersonaContactoContableTelefono: '3001234567',
  PersonaContactoContableCorreo: 'contable@example.test',
  CuentaContablePorPagar: '220501',
  CuentaContablePorCobrar: '130501',
  CuentaContablePorAnticipos: '133001',
  ActividadEconomicaCIIU: '6201',
  Tesoreria_NumeroCuentaBancaria: '12345678901',
  Tesoreria_TipoCuentaBancaria: 'Ahorros',
  Tesoreria_NombreBanco: 'Bancolombia',
  TipoEmpresa: 'Privada',
  BeneficiarioFinal: 'Beneficiario Final SAS',
  RetencionRenta: 'No',
  TarifaRenta: null,
  RetencionIVA: 'No',
  TarifaIVA: null,
  RetencionICA: 'No',
  TarifaICA: null,
  TieneAccionistas5: 'No',
  AccionistasSocios: [],

  AutorizaDatosPersonales: true,
  AutorizaConflictos: true,
  archivosSubidos: [
    { tipo: 'COPIA DE RUT COMPLETO', nombre: 'rut.pdf', nombreOriginal: 'rut.pdf' },
    { tipo: 'COPIA DE CAMARA COMERCIO VIGENTE (Menor a 90 días)', nombre: 'camara.pdf', nombreOriginal: 'camara.pdf' },
    { tipo: 'COPIA DE DOCUMENTO DE IDENTIFICACION DEL REPRESENTANTE LEGAL', nombre: 'cc.pdf', nombreOriginal: 'cc.pdf' },
    { tipo: 'CERTIFICACION BANCARIA', nombre: 'bancaria.pdf', nombreOriginal: 'bancaria.pdf' },
    { tipo: '2 CERTIFICADOS COMERCIALES', nombre: 'cert1.pdf', nombreOriginal: 'cert1.pdf' },
    { tipo: '2 CERTIFICADOS COMERCIALES', nombre: 'cert2.pdf', nombreOriginal: 'cert2.pdf' },
    { tipo: 'ESTADOS FINANCIEROS COMPARATIVOS DE LOS (2) ULTIMOS AÑOS', nombre: 'eeff.pdf', nombreOriginal: 'eeff.pdf' },
    { tipo: 'AUTORIZACION TRATAMIENTO DE DATOS PERSONALES FIRMADA', nombre: 'autorizacion-datos.pdf', nombreOriginal: 'autorizacion-datos.pdf' },
    { tipo: 'DECLARACION CONFLICTO DE INTERESES FIRMADA', nombre: 'conflicto-intereses.pdf', nombreOriginal: 'conflicto-intereses.pdf' }
  ]
};

describe('VULN-011: completarRegistro con lista blanca', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    fichasGuardadas = [];
    app = await crearApp();
  });

  it('un registro completo válido sigue respondiendo 200', async () => {
    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send(CUERPO_VALIDO);

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true });
    expect(fichasGuardadas).toHaveLength(1);
    expect(fichasGuardadas[0].RazonSocial).toBe('Proveedor Uno SAS');
    expect(fichasGuardadas[0].estadoProveedor).toBe('Pre-registro');
    expect(fichasGuardadas[0].estado).toBe('Invitación_usada');
  });

  it('ignora campos extra del cliente (no quedan en la ficha)', async () => {
    const cuerpo = {
      ...CUERPO_VALIDO,
      tokenRegistro: 'token-inyectado',
      tokenActualizacion: 'token-inyectado-2',
      estadoProveedor: 'Registrado',
      estado: 'Registrado',
      anioRegistro: '1999',
      fechaRegistroCompleto: '1999-01-01',
      fechaRegistroInicial: '1999-01-01',
      campoInventado: 'x'
    };

    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send(cuerpo);

    expect(r.status).toBe(200);
    expect(fichasGuardadas).toHaveLength(1);
    const ficha = fichasGuardadas[0];
    // El estado lo pone el servidor, no el cliente.
    expect(ficha.estadoProveedor).toBe('Pre-registro');
    expect(ficha.estado).toBe('Invitación_usada');
    // Campos sensibles no se sobrescriben con lo que mandó el cliente.
    expect(ficha.tokenRegistro).toBe('token-valido-12345678901234567890');
    expect(ficha.tokenActualizacion).toBeUndefined();
    expect(ficha.campoInventado).toBeUndefined();
    expect(ficha.anioRegistro).toBeUndefined();
    expect(ficha.fechaRegistroCompleto).not.toBe('1999-01-01');
  });

  it('rechaza si falta un dato nuevo obligatorio', async () => {
    const { NombreComercial, ...sinNombreComercial } = CUERPO_VALIDO;

    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send(sinNombreComercial);

    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
    expect(r.body.msg).toContain('Nombre comercial');
    expect(fichasGuardadas).toHaveLength(0);
  });

  it('deriva el titular de tesorería y no confía en lo que envíe el cliente', async () => {
    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send({
        ...CUERPO_VALIDO,
        Tesoreria_TipoIdentificacion: 'Pasaporte',
        Tesoreria_NumeroIdentificacion: '999999',
        Tesoreria_NombreRazonSocial: 'Tercero SAS',
        Tesoreria_Direccion: 'Otra dirección',
        Tesoreria_Pais: 'Otro país',
        Tesoreria_Ciudad: 'Otra ciudad'
      });

    expect(r.status).toBe(200);
    const ficha = fichasGuardadas[0];
    expect(ficha.Tesoreria_TipoIdentificacion).toBe('NIT');
    expect(ficha.Tesoreria_NumeroIdentificacion).toBe('900123456');
    expect(ficha.Tesoreria_DigitoVerificacion).toBe('1');
    expect(ficha.Tesoreria_NombreRazonSocial).toBe('Proveedor Uno SAS');
    expect(ficha.Tesoreria_Direccion).toBe('Calle 1');
    expect(ficha.Tesoreria_Pais).toBe('Colombia');
    expect(ficha.Tesoreria_Ciudad).toBe('Bogota');
  });

  it('exige SWIFT para proveedores del exterior', async () => {
    const exterior = {
      ...CUERPO_VALIDO,
      Pais: 'Estados Unidos',
      TipoDocumentoProveedor: 'Tax ID',
      NIT: '12-3456789',
      Ciudad: 'Miami',
      Tesoreria_NumeroCuentaBancaria: '1234567890',
      Tesoreria_NombreBanco: 'Bank of America',
      Tesoreria_TipoCuentaBancaria: undefined,
      Departamento: undefined,
      DV: undefined,
      archivosSubidos: [
        { tipo: 'IDENTIFICACION TRIBUTARIA DEL PAIS ORIGEN (EIN, RFC, VAT ID)', nombre: 'tax.pdf', nombreOriginal: 'tax.pdf' },
        { tipo: 'CERTIFICACION BANCARIA (Con SWIFT / BIC / IBAN)', nombre: 'banco.pdf', nombreOriginal: 'banco.pdf' },
        { tipo: 'CERTIFICADO DE EXISTENCIA Y REPRESENTACION LEGAL O EQUIVALENTE AL PAIS', nombre: 'existencia.pdf', nombreOriginal: 'existencia.pdf' },
        { tipo: 'COPIA DEL PASAPORTE DEL REPRESENTANTE LEGAL', nombre: 'pasaporte.pdf', nombreOriginal: 'pasaporte.pdf' },
        { tipo: 'ESTADOS FINANCIEROS', nombre: 'eeff.pdf', nombreOriginal: 'eeff.pdf' },
        { tipo: 'AUTORIZACION TRATAMIENTO DE DATOS PERSONALES FIRMADA', nombre: 'autorizacion-datos.pdf', nombreOriginal: 'autorizacion-datos.pdf' },
        { tipo: 'DECLARACION CONFLICTO DE INTERESES FIRMADA', nombre: 'conflicto-intereses.pdf', nombreOriginal: 'conflicto-intereses.pdf' }
      ]
    };

    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send(exterior);

    expect(r.status).toBe(400);
    expect(r.body.msg).toContain('SWIFT');
    expect(fichasGuardadas).toHaveLength(0);
  });

  it('acepta un proveedor del exterior con SWIFT y sin ABA', async () => {
    const exterior = {
      ...CUERPO_VALIDO,
      Pais: 'Estados Unidos',
      TipoDocumentoProveedor: 'Tax ID',
      NIT: '12-3456789',
      Ciudad: 'Miami',
      Tesoreria_NumeroCuentaBancaria: '1234567890',
      Tesoreria_NombreBanco: 'Bank of America',
      Tesoreria_CodigoSwift: 'BOFAUS3N',
      Tesoreria_TipoCuentaBancaria: undefined,
      Departamento: undefined,
      DV: undefined,
      archivosSubidos: [
        { tipo: 'IDENTIFICACION TRIBUTARIA DEL PAIS ORIGEN (EIN, RFC, VAT ID)', nombre: 'tax.pdf', nombreOriginal: 'tax.pdf' },
        { tipo: 'CERTIFICACION BANCARIA (Con SWIFT / BIC / IBAN)', nombre: 'banco.pdf', nombreOriginal: 'banco.pdf' },
        { tipo: 'CERTIFICADO DE EXISTENCIA Y REPRESENTACION LEGAL O EQUIVALENTE AL PAIS', nombre: 'existencia.pdf', nombreOriginal: 'existencia.pdf' },
        { tipo: 'COPIA DEL PASAPORTE DEL REPRESENTANTE LEGAL', nombre: 'pasaporte.pdf', nombreOriginal: 'pasaporte.pdf' },
        { tipo: 'ESTADOS FINANCIEROS', nombre: 'eeff.pdf', nombreOriginal: 'eeff.pdf' },
        { tipo: 'AUTORIZACION TRATAMIENTO DE DATOS PERSONALES FIRMADA', nombre: 'autorizacion-datos.pdf', nombreOriginal: 'autorizacion-datos.pdf' },
        { tipo: 'DECLARACION CONFLICTO DE INTERESES FIRMADA', nombre: 'conflicto-intereses.pdf', nombreOriginal: 'conflicto-intereses.pdf' }
      ]
    };

    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send(exterior);

    expect(r.status).toBe(200);
    expect(fichasGuardadas).toHaveLength(1);
    expect(fichasGuardadas[0].Tesoreria_CodigoSwift).toBe('BOFAUS3N');
    expect(fichasGuardadas[0].Tesoreria_CodigoABA).toBeNull();
    expect(fichasGuardadas[0].Departamento).toBeNull();
    expect(fichasGuardadas[0].DV).toBeNull();
  });

  it('acepta Bogotá sin punto final y pasaporte alfanumérico sin DV en Colombia', async () => {
    const cuerpo = {
      ...CUERPO_VALIDO,
      TipoDocumentoProveedor: 'Pasaporte',
      NIT: 'AB12345',
      DV: undefined,
      Departamento: 'Bogotá D.C'
    };

    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-12345678901234567890')
      .send(cuerpo);

    expect(r.status).toBe(200);
    expect(fichasGuardadas).toHaveLength(1);
    const ficha = fichasGuardadas[0];
    expect(ficha.TipoDocumentoProveedor).toBe('Pasaporte');
    expect(ficha.NIT).toBe('AB12345');
    expect(ficha.DV).toBeNull();
    expect(ficha.Departamento).toBe('Bogotá D.C.');
    expect(ficha.Tesoreria_TipoIdentificacion).toBe('Pasaporte');
    expect(ficha.Tesoreria_NumeroIdentificacion).toBe('AB12345');
    expect(ficha.Tesoreria_DigitoVerificacion).toBeNull();
  });
});
