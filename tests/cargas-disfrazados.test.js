import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import zlib from 'node:zlib';

/*
 * VULN-014 (parte 2): detección de archivos disfrazados.
 * PDF con contenido activo (/JavaScript, /JS, /Launch, /EmbeddedFile,
 * /RichMedia, /OpenAction, /AA) se rechaza, incluso si va comprimido.
 * Bytes generados en memoria, sin malware real.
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

let app;
let jwtLib;

function pdfCon(textoActivo) {
  return Buffer.from(`%PDF-1.4\n1 0 obj<<${textoActivo}>>endobj\n${' '.repeat(70 * 1024)}\ntrailer<<>>\n%%EOF`);
}

function pdfComprimidoCon(textoActivo) {
  const comprimido = zlib.deflateSync(Buffer.from(textoActivo, 'latin1'));
  const pre = Buffer.from('%PDF-1.4\n4 0 obj<</Length 99 /Filter /FlateDecode>>stream\n', 'latin1');
  const pad = Buffer.from('\n' + ' '.repeat(70 * 1024), 'latin1');
  const post = Buffer.from('\nendstream endobj\ntrailer<<>>\n%%EOF', 'latin1');
  return Buffer.concat([pre, comprimido, pad, post]);
}

function pdfValido() {
  return Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${' '.repeat(70 * 1024)}\ntrailer<<>>\n%%EOF`);
}

function firmarToken() {
  return jwtLib.sign({ _id: 'admin@example.test', email: 'admin@example.test', nombre: 'Admin', rol: 'admin' }, process.env.JWT_SECRET, { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' });
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('VULN-014: detección de archivos disfrazados (PUT /api/proveedor/:RazonSocial)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PDF con /JavaScript se rechaza', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfCon('/JavaScript'), 'con-js.pdf');
    expect(r.status).toBe(400);
    expect(r.body.msg).toMatch(/contenido no permitido/);
  });

  it('PDF con /OpenAction benigno de vista (FitH) pasa', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfCon('/OpenAction [3 0 R /FitH null]'), 'con-accion-vista.pdf');
    expect(r.status).toBe(200);
    expect(r.body.success).toBe(true);
  });

  it('PDF con /Launch en stream comprimido se rechaza', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfComprimidoCon('/Launch'), 'comprimido.pdf');
    expect(r.status).toBe(400);
    expect(r.body.msg).toMatch(/contenido no permitido/);
  });

  it('PDF válido sin contenido activo pasa', async () => {
    const r = await request(app)
      .put('/api/proveedor/Proveedor%20Uno%20SAS')
      .set('x-token', firmarToken())
      .field('RazonSocial', 'Proveedor Uno SAS')
      .attach('documentos', pdfValido(), 'limpio.pdf');
    expect(r.status).toBe(200);
  });
});
