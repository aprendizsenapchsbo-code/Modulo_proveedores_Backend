import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';

/*
 * FE-003: /resumen entrega totales a todos los usuarios internos, pero la
 * lista de pre-registros (datos personales) solo a admin.
 * También comprueba que el caché de 60 s no filtre la lista a un no admin.
 */

vi.mock('../tareas/actualizacionMasiva.js', () => ({
  obtenerExpresion: vi.fn(() => '0 8 1 5 *'),
  cambiarExpresion: vi.fn(async () => true)
}));

vi.mock('../services/sharePointServices.js', () => ({
  default: {
    getCronConfig: vi.fn(async () => ({ expresionCron: '0 8 1 5 *' })),
    saveCronConfig: vi.fn(async () => {}),
    searchSuppliers: vi.fn(async () => [
      { razonSocial: 'Pre Uno', estadoProveedor: 'Pre-registro' },
      { razonSocial: 'Pendiente Uno', estadoProveedor: 'Pendiente Actualización' }
    ]),
    getAllSuppliers: vi.fn(async () => ({ data: [], hasMore: false })),
    getAllSuppliersParallel: vi.fn(async () => ({ data: [], hasMore: false })),
    getSupplierByRazonSocial: vi.fn(async () => null),
    getSupplierByToken: vi.fn(async () => null),
    getSupplierByUpdateToken: vi.fn(async () => null),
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
      if (email === 'admin@example.test') {
        return { email, nombre: 'Admin', rol: 'admin', activo: true, requiereActivacion: false };
      }
      if (email === 'consulta@example.test') {
        return { email, nombre: 'Consulta', rol: 'consulta', activo: true, requiereActivacion: false };
      }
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

function firmar(email) {
  return jwt.sign(
    { _id: email, email, nombre: 'Prueba', rol: 'consulta' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' }
  );
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
});

describe('FE-003: /resumen según rol', () => {
  it('sin token responde 401', async () => {
    const r = await request(app).get('/api/proveedor/resumen');
    expect(r.status).toBe(401);
  });

  it('admin recibe totales y lista de pre-registros', async () => {
    const r = await request(app)
      .get('/api/proveedor/resumen')
      .set('x-token', firmar('admin@example.test'));

    expect(r.status).toBe(200);
    expect(r.body.total).toBe(2);
    expect(r.body.preRegistro.lista).toHaveLength(1);
  });

  it('no admin recibe totales pero no la lista (aunque el caché sea de admin)', async () => {
    const r = await request(app)
      .get('/api/proveedor/resumen')
      .set('x-token', firmar('consulta@example.test'));

    expect(r.status).toBe(200);
    expect(r.body.total).toBe(2);
    expect(r.body.pendientesActualizacion).toBe(1);
    expect(r.body.preRegistro).toBeUndefined();
  });
});
