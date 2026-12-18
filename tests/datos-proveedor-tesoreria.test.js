import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharePointService from '../services/sharePointServices.js';

/*
 * Datos nuevos de proveedor: contabilidad y tesorería.
 * - Se exigen al completar el registro y al actualizar.
 * - El titular de tesorería se deriva en el servidor.
 */

vi.mock('../tareas/actualizacionMasiva.js', () => ({
  obtenerExpresion: vi.fn(() => '0 8 1 5 *'),
  cambiarExpresion: vi.fn(async () => true)
}));

vi.mock('../services/sharePointServices.js', () => ({
  default: {
    getCronConfig: vi.fn(async () => ({ expresionCron: '0 8 1 5 *' })),
    saveCronConfig: vi.fn(async () => {}),
    getAllSuppliers: vi.fn(async () => ({ data: [], hasMore: false })),
    getAllSuppliersParallel: vi.fn(async () => ({ data: [], hasMore: false })),
    searchSuppliers: vi.fn(async () => []),
    getSupplierByRazonSocial: vi.fn(async () => null),
    getSupplierByToken: vi.fn(async () => null),
    getSupplierByUpdateToken: vi.fn(async () => null),
    validarTokenActualizacion: vi.fn(async () => ({ valido: false, motivo: 'invalido_o_usado' })),
    getSupplierByEmail: vi.fn(async () => null),
    updateSupplier: vi.fn(async () => {}),
    downloadFile: vi.fn(async () => Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${' '.repeat(70 * 1024)}\ntrailer<<>>\n%%EOF`)),
    createUploadSession: vi.fn(async () => 'http://127.0.0.1:9/upload'),
    ensureFolder: vi.fn(async () => {}),
    deleteSupplierBaseFolder: vi.fn(async () => {}),
    saveSupplierData: vi.fn(async () => {}),
    getSupplierFolderPath: vi.fn(() => 'carpeta/fake')
  }
}));

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'admin@example.test') return { email, nombre: 'Admin', rol: 'admin' };
      return null;
    }),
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

const PROVEEDOR_BASE = {
  RazonSocial: 'Proveedor Uno SAS',
  CorreoElectronico: 'proveedor@example.test',
  estadoProveedor: 'Registrado',
  Pais: 'Colombia',
  TipoContribuyente: 'Persona Jurídica',
  TipoDocumentoProveedor: 'NIT',
  NIT: '900123456',
  DV: '1',
  NombreComercial: 'Proveedor Uno',
  DireccionNotificacion: 'Calle 1',
  Departamento: 'Bogotá D.C.',
  Ciudad: 'Bogotá',
  Telefono: '5550001',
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
  Documentos: []
};

const TOKEN_ACTUALIZACION = 'token-update-12345678901234567890';

let app;
let jwtLib;

function firmarToken() {
  return jwtLib.sign(
    { _id: 'admin@example.test', email: 'admin@example.test', nombre: 'Admin', rol: 'admin' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' }
  );
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('Datos de proveedor: contabilidad y tesorería', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sharePointService.getSupplierByEmail.mockResolvedValue(null);
    sharePointService.updateSupplier.mockResolvedValue(undefined);
    // El controlador prioriza validarTokenActualizacion; lo delegamos en
    // getSupplierByUpdateToken para no cambiar los mocks de cada prueba.
    sharePointService.validarTokenActualizacion.mockImplementation(async (token) => {
      const proveedor = await sharePointService.getSupplierByUpdateToken(token);
      return proveedor
        ? { valido: true, proveedor, motivo: 'valido' }
        : { valido: false, motivo: 'invalido_o_usado' };
    });
  });

  it('la actualización del proveedor exige los datos nuevos', async () => {
    sharePointService.getSupplierByUpdateToken.mockResolvedValue({
      RazonSocial: 'Proveedor Legacy SAS',
      CorreoElectronico: 'legacy@example.test',
      Documentos: []
    });

    const r = await request(app)
      .put(`/api/proveedor/${TOKEN_ACTUALIZACION}/actualizar-datos-carga-directa`)
      .send({ RazonSocial: 'Proveedor Legacy SAS' });

    expect(r.status).toBe(400);
    expect(r.body.msg).toContain('Faltan datos obligatorios');
    expect(sharePointService.updateSupplier).not.toHaveBeenCalled();
  });

  it('la actualización del proveedor guarda y normaliza los datos nuevos', async () => {
    sharePointService.getSupplierByUpdateToken.mockResolvedValue(PROVEEDOR_BASE);
    sharePointService.getSupplierByRazonSocial.mockResolvedValue(PROVEEDOR_BASE);

    const r = await request(app)
      .put(`/api/proveedor/${TOKEN_ACTUALIZACION}/actualizar-datos-carga-directa`)
      .send({
        ...PROVEEDOR_BASE,
        NombreComercial: '  Nuevo Nombre  ',
        Tesoreria_NumeroCuentaBancaria: '99999999999',
        Tesoreria_NombreBanco: '  Banco Nuevo  ',
        Tesoreria_TipoCuentaBancaria: 'Corriente'
      });

    expect(r.status).toBe(200);
    const update = sharePointService.updateSupplier.mock.calls[0][1];
    expect(update.NombreComercial).toBe('Nuevo Nombre');
    expect(update.Tesoreria_NombreBanco).toBe('Banco Nuevo');
    expect(update.Tesoreria_TipoCuentaBancaria).toBe('Corriente');
    expect(update.Tesoreria_NumeroCuentaBancaria).toBe('99999999999');
    expect(update.Tesoreria_NombreRazonSocial).toBe('Proveedor Uno SAS');
    expect(update.Tesoreria_NumeroIdentificacion).toBe('900123456');
    expect(update.Tesoreria_DigitoVerificacion).toBe('1');
    expect(update.Tesoreria_Pais).toBe('Colombia');
    // No se auto-aprueba: queda pendiente hasta que el oficial decida.
    expect(update.estadoProveedor).toBe('Pendiente Actualización');
    expect(update.tokenActualizacion).toBeNull();
    expect(update.tokenActualizacionExpiracion).toBeNull();
  });

  it('la edición del admin valida y deriva el titular', async () => {
    sharePointService.getSupplierByRazonSocial.mockResolvedValue(PROVEEDOR_BASE);

    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .send({
        ...PROVEEDOR_BASE,
        NombreComercial: 'Nombre Admin',
        Tesoreria_NombreRazonSocial: 'Tercero SAS',
        Tesoreria_TipoIdentificacion: 'Pasaporte',
        Tesoreria_CodigoSwift: 'HACKSWIFT'
      });

    expect(r.status).toBe(200);
    const update = sharePointService.updateSupplier.mock.calls[0][1];
    expect(update.NombreComercial).toBe('Nombre Admin');
    expect(update.Tesoreria_NombreRazonSocial).toBe('Proveedor Uno SAS');
    expect(update.Tesoreria_TipoIdentificacion).toBe('NIT');
    expect(update.Tesoreria_CodigoSwift).toBeNull();
  });

  it('acepta documento alfanumérico sin DV para pasaporte en Colombia y normaliza Bogotá D.C.', async () => {
    sharePointService.getSupplierByUpdateToken.mockResolvedValue(PROVEEDOR_BASE);
    sharePointService.getSupplierByRazonSocial.mockResolvedValue(PROVEEDOR_BASE);

    const r = await request(app)
      .put(`/api/proveedor/${TOKEN_ACTUALIZACION}/actualizar-datos-carga-directa`)
      .send({
        ...PROVEEDOR_BASE,
        TipoDocumentoProveedor: 'Pasaporte',
        NIT: 'AB12345',
        DV: undefined,
        Departamento: 'Bogotá D.C'
      });

    expect(r.status).toBe(200);
    const update = sharePointService.updateSupplier.mock.calls[0][1];
    expect(update.TipoDocumentoProveedor).toBe('Pasaporte');
    expect(update.NIT).toBe('AB12345');
    expect(update.DV).toBeNull();
    expect(update.Departamento).toBe('Bogotá D.C.');
    expect(update.Tesoreria_TipoIdentificacion).toBe('Pasaporte');
    expect(update.Tesoreria_NumeroIdentificacion).toBe('AB12345');
    expect(update.Tesoreria_DigitoVerificacion).toBeNull();
  });

  it('solicita URLs de carga con un token de actualización', async () => {
    sharePointService.getSupplierByUpdateToken.mockResolvedValue(PROVEEDOR_BASE);

    const r = await request(app)
      .post(`/api/proveedor/solicitar-urls-carga/${TOKEN_ACTUALIZACION}`)
      .send({
        razonSocial: 'Nombre distinto enviado por el formulario',
        archivos: [
          { nombreOriginal: 'documento.pdf', tipo: 'Cámara de Comercio', tamanio: 70 * 1024 }
        ]
      });

    expect(r.status).toBe(200);
    expect(r.body.success).toBe(true);
    expect(r.body.urls).toHaveLength(1);
    expect(r.body.urls[0].nombreOriginal).toBe('documento.pdf');
    // La carpeta se toma de la ficha del token, no del body.
    expect(sharePointService.getSupplierFolderPath).toHaveBeenCalledWith(PROVEEDOR_BASE.RazonSocial);
  });

  it('registra los documentos de carga directa y conserva los de otro tipo', async () => {
    const proveedorConDocs = {
      ...PROVEEDOR_BASE,
      Documentos: [
        { tipo: 'Cámara de Comercio', nombre: 'camara-vieja.pdf', nombreOriginal: 'camara-vieja.pdf', url: 'https://example.test/camara-vieja.pdf' },
        { tipo: 'RUT', nombre: 'rut.pdf', nombreOriginal: 'rut.pdf', url: 'https://example.test/rut.pdf' }
      ]
    };
    sharePointService.getSupplierByUpdateToken.mockResolvedValue(proveedorConDocs);
    sharePointService.getSupplierByRazonSocial.mockResolvedValue(proveedorConDocs);

    const r = await request(app)
      .put(`/api/proveedor/${TOKEN_ACTUALIZACION}/actualizar-datos-carga-directa`)
      .send({
        ...PROVEEDOR_BASE,
        archivosSubidos: [
          { tipo: 'Cámara de Comercio', nombre: 'camara-nueva.pdf', nombreOriginal: 'camara-nueva.pdf' }
        ]
      });

    expect(r.status).toBe(200);
    // VULN-014: se descargó y validó el PDF antes de registrarlo.
    expect(sharePointService.downloadFile).toHaveBeenCalledWith(proveedorConDocs.RazonSocial, 'camara-nueva.pdf');

    const update = sharePointService.updateSupplier.mock.calls[0][1];
    expect(update.Documentos).toHaveLength(2);
    expect(update.Documentos.find((d) => d.tipo === 'Cámara de Comercio').nombre).toBe('camara-nueva.pdf');
    expect(update.Documentos.find((d) => d.tipo === 'RUT').nombre).toBe('rut.pdf');
  });
});
