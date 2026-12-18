import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import bcrypt from 'bcrypt';

/*
 * VULN-010: el login debe rechazar cuentas inactivas, que requieren
 * activación o sin hash, con el mismo 401 genérico.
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
    deleteSupplierBaseFolder: vi.fn(async () => {}),
    saveSupplierData: vi.fn(async () => {}),
    getSupplierFolderPath: vi.fn(() => 'carpeta/fake')
  }
}));

const HASH_VALIDO = bcrypt.hashSync('correcta', 4);

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'activa@example.test') return { email, nombre: 'Activa', rol: 'usuario', passwordHash: HASH_VALIDO, activo: true, requiereActivacion: false };
      if (email === 'inactiva@example.test') return { email, nombre: 'Inactiva', rol: 'usuario', passwordHash: HASH_VALIDO, activo: false, requiereActivacion: false };
      if (email === 'activacion@example.test') return { email, nombre: 'Activacion', rol: 'usuario', passwordHash: HASH_VALIDO, activo: true, requiereActivacion: true };
      if (email === 'sinhashe@example.test') return { email, nombre: 'SinHash', rol: 'usuario', passwordHash: null, activo: true, requiereActivacion: false };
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

async function crearApp() {
  vi.resetModules();
  express.application.listen = () => ({ close: () => {} });
  const modulo = await import('../app.js');
  return modulo.default;
}

describe('VULN-010: login con cuenta activa', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    app = await crearApp();
  });

  it('acepta el login de una cuenta activa con contraseña correcta (200)', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'activa@example.test', password: 'correcta' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, msg: 'Login exitoso' });
  });

  it('rechaza con 401 genérico una cuenta inactiva (aunque la contraseña sea correcta)', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'inactiva@example.test', password: 'correcta' });
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ success: false, msg: 'Email o contraseña incorrectas' });
  });

  it('rechaza con 401 genérico una cuenta que requiere activación', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'activacion@example.test', password: 'correcta' });
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ success: false, msg: 'Email o contraseña incorrectas' });
  });

  it('rechaza con 401 genérico (no 500) una cuenta sin passwordHash', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'sinhashe@example.test', password: 'correcta' });
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ success: false, msg: 'Email o contraseña incorrectas' });
  });

  it('rechaza con 401 genérico un usuario inexistente', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'nadie@example.test', password: 'correcta' });
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ success: false, msg: 'Email o contraseña incorrectas' });
  });
});
