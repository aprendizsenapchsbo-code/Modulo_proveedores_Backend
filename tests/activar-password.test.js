import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-016: política de contraseñas (activarCuenta).
 * - Mínimo 12 caracteres con mensaje correcto.
 * - Solo afecta a la activación; el login no valida longitud
 *   (cuentas ya creadas con 8 siguen entrando).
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

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async () => null),
    createUser: vi.fn(async () => ({})),
    updateUser: vi.fn(async () => ({})),
    getAllUsers: vi.fn(async () => []),
    getUsersByActivationToken: vi.fn(async (token) => {
      if (token === 'token-valido-123') {
        return {
          email: 'nuevo@example.test',
          nombre: 'Nuevo',
          tokenActivacionExpiracion: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        };
      }
      return null;
    }),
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

describe('VULN-016: activarCuenta pide al menos 12 caracteres', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    app = await crearApp();
  });

  it('rechaza 8 caracteres con mensaje correcto', async () => {
    const r = await request(app)
      .post('/api/usuario/activar')
      .send({ token: 'token-valido-123', password: '12345678' });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ success: false, msg: 'La contraseña debe tener al menos 12 caracteres' });
  });

  it('rechaza 11 caracteres', async () => {
    const r = await request(app)
      .post('/api/usuario/activar')
      .send({ token: 'token-valido-123', password: '12345678901' });
    expect(r.status).toBe(400);
    expect(r.body.msg).toMatch(/al menos 12/);
  });

  it('acepta 12 caracteres', async () => {
    const r = await request(app)
      .post('/api/usuario/activar')
      .send({ token: 'token-valido-123', password: '123456789012' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, msg: 'Cuenta activada. Ya puedes iniciar sesión' });
  });

  it('rechaza contraseña que no es texto', async () => {
    const r = await request(app)
      .post('/api/usuario/activar')
      .send({ token: 'token-valido-123', password: 123456789012 });
    expect(r.status).toBe(400);
    expect(r.body.msg).toMatch(/al menos 12/);
  });
});
