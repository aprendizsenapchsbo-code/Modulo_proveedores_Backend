import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-002: la descarga de documentos exige sesión, valida que el documento
 * pertenezca al proveedor y sirve como adjunto con nosniff.
 *
 * Se mockea SharePoint igual que en las otras suites.
 */

const PROVEEDOR = {
  RazonSocial: 'Proveedor Uno SAS',
  CorreoElectronico: 'uno@example.test',
  Documentos: [
    {
      tipo: 'COPIA DE RUT COMPLETO',
      nombre: '20250101-0-rut.pdf',
      nombreOriginal: 'rut.pdf',
      url: 'http://127.0.0.1:3000/api/proveedor/Proveedor%20Uno%20SAS/documentos/20250101-0-rut.pdf'
    }
  ]
};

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
    getSupplierByRazonSocial: vi.fn(async (razonSocial) => {
      if (razonSocial === PROVEEDOR.RazonSocial) return PROVEEDOR;
      return null;
    }),
    getSupplierByToken: vi.fn(async () => null),
    getSupplierByUpdateToken: vi.fn(async () => null),
    updateSupplier: vi.fn(async () => {}),
    downloadFile: vi.fn(async (razonSocial, nombre) => {
      if (razonSocial === PROVEEDOR.RazonSocial && nombre === '20250101-0-rut.pdf') {
        return Buffer.from('%PDF-falso');
      }
      return null;
    }),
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
      if (email === 'consulta@example.test') return { email, nombre: 'Consulta', rol: 'consulta' };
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

function firmarToken(email, rol) {
  return jwtLib.sign({ _id: email, email, nombre: rol, rol }, process.env.JWT_SECRET, { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' });
}

const RUTA = '/api/proveedor/Proveedor%20Uno%20SAS/documentos/20250101-0-rut.pdf';

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('VULN-002: descarga de documentos', () => {
  it('responde 401 sin token (ya no es pública)', async () => {
    const response = await request(app).get(RUTA);
    expect(response.status).toBe(401);
  });

  it('responde 200 con sesión y sirve como adjunto con nosniff', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    const response = await request(app).get(RUTA).set('x-token', token);
    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toMatch(/^attachment/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-type']).toMatch(/application\/pdf/);
  });

  it('responde 404 si el documento no pertenece a la lista del proveedor', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    const response = await request(app)
      .get('/api/proveedor/Proveedor%20Uno%20SAS/documentos/otro-documento.pdf')
      .set('x-token', token);
    expect(response.status).toBe(404);
  });

  it('responde 404 si el proveedor no existe', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    const response = await request(app)
      .get('/api/proveedor/No%20Existe/documentos/20250101-0-rut.pdf')
      .set('x-token', token);
    expect(response.status).toBe(404);
  });

  it('rechaza traversal con ../ y %2e%2e', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    for (const ruta of [
      '/api/proveedor/Proveedor%20Uno%20SAS/documentos/..%2Fsecret.pdf',
      '/api/proveedor/Proveedor%20Uno%20SAS/documentos/%2e%2e%2fsecret.pdf',
      '/api/proveedor/Proveedor%20Uno%20SAS/documentos/..\\secret.pdf'
    ]) {
      const response = await request(app).get(ruta).set('x-token', token);
      // 400 por nombre inválido o 404 por no listado; nunca 200 ni 500.
      expect([400, 404]).toContain(response.status);
    }
  });
});
