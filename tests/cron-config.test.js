import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-019: GET /api/proveedor/admin/cron-config debe exigir rol admin.
 * Solo validarJWT (cualquier usuario autenticado) no es suficiente.
 *
 * Se mockean los servicios externos igual que en tests/app.test.js para no
 * tocar SharePoint, Graph, Azure AD ni correo real.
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
    updateSupplier: vi.fn(async () => {}),
    downloadFile: vi.fn(async () => Buffer.from('')),
    createUploadSession: vi.fn(async () => 'http://127.0.0.1:9/upload'),
    ensureFolder: vi.fn(async () => {}),
    deleteSupplierBaseFolder: vi.fn(async () => {})
  }
}));

vi.mock('../services/usersServices.js', () => ({
  default: {
    // El middleware validarJWT resuelve el usuario a partir del JWT.
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'admin@example.test') {
        return { email: 'admin@example.test', nombre: 'Admin', rol: 'admin' };
      }
      if (email === 'usuario@example.test') {
        return { email: 'usuario@example.test', nombre: 'Usuario', rol: 'usuario' };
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
let jwtLib;

function firmarToken(email, rol) {
  return jwtLib.sign(
    { _id: email, email, nombre: rol === 'admin' ? 'Admin' : 'Usuario', rol },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' }
  );
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('VULN-019: GET /api/proveedor/admin/cron-config (esAdmin)', () => {
  it('responde 401 sin token', async () => {
    const response = await request(app).get('/api/proveedor/admin/cron-config');
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ success: false });
    expect(response.body.msg).toMatch(/No hay token/);
  });

  it('responde 403 con un token de un usuario que no es admin', async () => {
    const token = firmarToken('usuario@example.test', 'usuario');
    const response = await request(app)
      .get('/api/proveedor/admin/cron-config')
      .set('x-token', token);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ success: false });
    expect(response.body.msg).toMatch(/administrador/);
  });

  it('responde 200 con un token de admin y devuelve la expresión', async () => {
    const token = firmarToken('admin@example.test', 'admin');
    const response = await request(app)
      .get('/api/proveedor/admin/cron-config')
      .set('x-token', token);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true, expresion: '0 8 1 5 *' });
  });
});
