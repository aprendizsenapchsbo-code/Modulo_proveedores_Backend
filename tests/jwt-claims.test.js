import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcrypt';

/*
 * VULN-017 (mínimo): JWT con algoritmo/emisor/audiencia fijos.
 * - Login emite HS256 + issuer + audience.
 * - Token sin iss/aud o con otro iss/aud da 401.
 * Revocación/logout queda pendiente (sin endpoint ni almacenamiento).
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
    downloadFile: vi.fn(async () => Buffer.from(`%PDF-1.4\n${' '.repeat(70 * 1024)}\n%%EOF`)),
    createUploadSession: vi.fn(async () => 'http://127.0.0.1:9/upload'),
    ensureFolder: vi.fn(async () => {}),
    deleteSupplierBaseFolder: vi.fn(async () => {}),
    saveSupplierData: vi.fn(async () => {}),
    getSupplierFolderPath: vi.fn(() => 'carpeta/fake')
  }
}));

const HASH_VALIDO = bcrypt.hashSync('Segura123456', 4);

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'activa@example.test') {
        return { email, nombre: 'Activa', rol: 'usuario', passwordHash: HASH_VALIDO, activo: true, requiereActivacion: false };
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

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('VULN-017: JWT con algoritmo/emisor/audiencia', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('login emite token con HS256 y claims iss/aud', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'activa@example.test', password: 'Segura123456' });
    expect(r.status).toBe(200);
    const decodificado = jwtLib.decode(r.body.token);
    expect(decodificado.iss).toBe('modulo-proveedores');
    expect(decodificado.aud).toBe('modulo-proveedores-web');
    const cabecera = jwtLib.decode(r.body.token, { complete: true });
    expect(cabecera.header.alg).toBe('HS256');
  });

  it('token válido con iss/aud accede a buscar', async () => {
    const token = jwtLib.sign(
      { _id: 'activa@example.test', email: 'activa@example.test', nombre: 'usuario', rol: 'usuario' },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' }
    );
    const r = await request(app).get('/api/proveedor/buscar').set('x-token', token);
    expect(r.status).toBe(200);
  });

  it('token sin iss/aud da 401', async () => {
    const token = jwtLib.sign(
      { _id: 'activa@example.test', email: 'activa@example.test', nombre: 'usuario', rol: 'usuario' },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const r = await request(app).get('/api/proveedor/buscar').set('x-token', token);
    expect(r.status).toBe(401);
  });

  it('token con otro issuer da 401', async () => {
    const token = jwtLib.sign(
      { _id: 'activa@example.test', email: 'activa@example.test', nombre: 'usuario', rol: 'usuario' },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', issuer: 'otro-servicio', audience: 'modulo-proveedores-web', expiresIn: '1h' }
    );
    const r = await request(app).get('/api/proveedor/buscar').set('x-token', token);
    expect(r.status).toBe(401);
  });
});
