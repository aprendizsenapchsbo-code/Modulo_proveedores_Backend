import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-009: límites de peticiones.
 * - Login: 10 fallidos cada 15 min (skipSuccessfulRequests), luego 429.
 * - Un login correcto no consume el cupo.
 * - Headers de rate limit presentes (RateLimit-*).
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

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'usuario@example.test') return { email, nombre: 'Usuario', rol: 'usuario', passwordHash: 'hash-valido' };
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

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  // VULN-009: cada test crea su app con vi.resetModules() + import dinámico,
  // para que el contador en memoria del rate limit no se comparta entre tests.
  // (Antes compartía estado: el intento 9 recibía 429 porque el cupo ya
  // había sido consumido por los 2 tests anteriores del archivo.)
});

async function crearApp() {
  vi.resetModules();
  express.application.listen = () => ({ close: () => {} });
  const modulo = await import('../app.js');
  return modulo.default;
}

describe('VULN-009: rate limiting', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    app = await crearApp();
  });

  it('los logins no llegan al límite de golpe: el primer intento es 401, no 429', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'inexistente@example.test', password: 'x' });
    // Con 10 de cupo, un solo intento nunca es 429.
    expect(r.status).toBe(401);
    expect(r.status).not.toBe(429);
  });

  it('devuelve cabeceras de rate limit en la respuesta', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'usuario@example.test', password: 'incorrecta' });
    // express-rate-limit con standardHeaders: true envía RateLimit-*.
    const tiene = r.headers['ratelimit-limit'] !== undefined || r.headers['x-ratelimit-limit'] !== undefined;
    expect(tiene).toBe(true);
  });

  it('responde 429 después de 10 logins fallidos (mismo IP)', async () => {
    // El mock devuelve passwordHash 'hash-valido' y bcrypt.compare no pasa,
    // así que todos son intentos fallidos (401) y consumen el cupo.
    for (let i = 0; i < 10; i++) {
      const r = await request(app)
        .post('/api/usuario/login')
        .send({ email: 'usuario@example.test', password: 'incorrecta' });
      expect(r.status, `falló en el intento ${i + 1}`).toBe(401);
    }
    const r11 = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'usuario@example.test', password: 'incorrecta' });
    expect(r11.status).toBe(429);
    expect(r11.body).toMatchObject({ success: false });
    expect(r11.body.msg).toMatch(/Demasiados intentos/);
  });
});
