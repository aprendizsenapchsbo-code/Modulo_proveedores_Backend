import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-014 (parte 1): validación de tipo y tamaño real.
 * - Solo PDF 10 MB con %PDF- en 0 y %%EOF cerca del final.
 * - Archivos generados en memoria (bytes), sin malware real.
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
    getSupplierByRazonSocial: vi.fn(async () => ({
      RazonSocial: 'Proveedor Uno SAS',
      CorreoElectronico: 'proveedor@example.test',
      estadoProveedor: 'Registrado',
      Documentos: [],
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
      AccionistasSocios: []
    })),
    getSupplierByToken: vi.fn(async (token) => {
      if (token === 'token-valido-12345678901234567890') {
        return {
          CorreoElectronico: 'proveedor@example.test',
          fechaRegistroInicial: new Date().toISOString(),
          estado: 'Invitación_enviada',
          tokenRegistro: token
        };
      }
      return null;
    }),
    getSupplierByUpdateToken: vi.fn(async () => null),
    getSupplierByEmail: vi.fn(async () => null),
    updateSupplier: vi.fn(async () => {}),
    downloadFile: vi.fn(async () => Buffer.from(`%PDF-1.4\n${' '.repeat(70 * 1024)}\n%%EOF`)),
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

let app;
let jwtLib;

function pdfValido() {
  return Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${' '.repeat(70 * 1024)}\ntrailer<<>>\n%%EOF`);
}

function pdfGrande(bytes) {
  const cabecera = Buffer.from('%PDF-1.4\n');
  const cola = Buffer.from('\n%%EOF');
  const relleno = Buffer.alloc(Math.max(0, bytes - cabecera.length - cola.length), 0);
  return Buffer.concat([cabecera, relleno, cola]);
}

function firmarToken() {
  return jwtLib.sign({ _id: 'admin@example.test', email: 'admin@example.test', nombre: 'Admin', rol: 'admin' }, process.env.JWT_SECRET, { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' });
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('VULN-014: validación tipo y tamaño real (PUT /api/proveedor/:RazonSocial)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PDF válido pasa', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfValido(), 'documento.pdf');
    expect(r.status).toBe(200);
    expect(r.body.success).toBe(true);
  });

  it('ejecutable renombrado a .pdf se rechaza', async () => {
    const exe = Buffer.from('MZ\x90\x00 este no es un pdf');
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', exe, 'documento.pdf');
    expect([400, 413]).toContain(r.status);
    expect(r.body.success).toBe(false);
  });

  it('Content-Type falso se rechaza', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfValido(), { filename: 'documento.pdf', contentType: 'text/plain' });
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
  });

  it('doble extensión se rechaza', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfValido(), 'factura.exe.pdf');
    expect(r.status).toBe(400);
  });

  it('nombre con ../ se rechaza', async () => {
    const r = await request(app)
      .post('/api/proveedor/solicitar-urls-carga/token-valido-12345678901234567890')
      .send({ razonSocial: 'Proveedor Uno SAS', archivos: [{ nombreOriginal: '../evil.pdf', tipo: 'COPIA DE RUT COMPLETO' }] });
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
  });

  it('archivo mayor a 10 MB se rechaza', async () => {
    const grande = pdfGrande(10 * 1024 * 1024 + 1024);
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', grande, 'grande.pdf');
    expect([400, 413]).toContain(r.status);
  });

  it('archivo vacío se rechaza', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', Buffer.alloc(0), 'vacio.pdf');
    expect([400, 413]).toContain(r.status);
  });
});
