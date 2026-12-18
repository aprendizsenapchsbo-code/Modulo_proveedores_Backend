import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-001: GET /api/proveedor/buscar debe exigir sesión (validarJWT) y
 * nunca devolver tokens ni enlaces internos.
 *
 * Por decisión de negocio: SIN esAdmin (riesgo aceptado parcial). Un usuario
 * interno sin rol admin puede buscar, pero sin token se responde 401.
 */

const PROVEEDORES_FALSOS = [
  {
    NIT: '900123456',
    RazonSocial: 'Proveedor Uno SAS',
    CorreoElectronico: 'uno@example.test',
    estadoProveedor: 'Registrado',
    estado: 'Invitación_usada',
    tokenRegistro: 'token-secreto-registro-1',
    tokenActualizacion: 'token-secreto-actualizacion-1',
    tokenRegistroExpiracion: '2026-12-31T00:00:00.000Z',
    tokenActualizacionExpiracion: '2026-12-31T00:00:00.000Z'
  },
  {
    NIT: '900234567',
    RazonSocial: 'Proveedor Dos SAS',
    CorreoElectronico: 'dos@example.test',
    estadoProveedor: 'Pre-registro',
    estado: 'Invitación_enviada',
    tokenRegistro: 'token-secreto-registro-2'
  },
  {
    NIT: '900345678',
    RazonSocial: 'Proveedor Tres SAS',
    CorreoElectronico: 'tres@example.test',
    estadoProveedor: 'Registrado',
    estado: 'Invitación_usada',
    tokenRegistro: 'token-secreto-registro-3'
  }
];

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
    searchSuppliers: vi.fn(async () => PROVEEDORES_FALSOS),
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
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'consulta@example.test') {
        return { email: 'consulta@example.test', nombre: 'Consulta', rol: 'consulta' };
      }
      if (email === 'admin@example.test') {
        return { email: 'admin@example.test', nombre: 'Admin', rol: 'admin' };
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
    { _id: email, email, nombre: rol, rol },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' }
  );
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
});

describe('VULN-001: GET /api/proveedor/buscar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('responde 401 sin token (la ruta ya no es pública)', async () => {
    const response = await request(app).get('/api/proveedor/buscar');
    expect(response.status).toBe(401);
    expect(response.body.msg).toMatch(/No hay token/);
  });

  it('responde 200 con un usuario autenticado sin rol admin (validarJWT sin esAdmin)', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    const response = await request(app)
      .get('/api/proveedor/buscar')
      .set('x-token', token);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(Array.isArray(response.body.data)).toBe(true);
  });

  it('nunca devuelve tokens ni expiraciones de enlaces internos', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    const response = await request(app)
      .get('/api/proveedor/buscar')
      .set('x-token', token);

    expect(response.status).toBe(200);
    for (const proveedor of response.body.data) {
      expect(proveedor.tokenRegistro).toBeUndefined();
      expect(proveedor.tokenActualizacion).toBeUndefined();
      expect(proveedor.tokenRegistroExpiracion).toBeUndefined();
      expect(proveedor.tokenActualizacionExpiracion).toBeUndefined();
      // Los campos de negocio necesarios sí se conservan.
      expect(proveedor.RazonSocial).toEqual(expect.any(String));
      expect(proveedor.NIT).toEqual(expect.any(String));
    }
  });

  it('sin limit, mantiene el formato actual (lista completa filtrada)', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');
    const response = await request(app)
      .get('/api/proveedor/buscar?search=Proveedor')
      .set('x-token', token);

    expect(response.status).toBe(200);
    // Formato actual: success, data, count (sin paginación).
    expect(response.body.hasMore).toBeUndefined();
    expect(response.body.nextSkipToken).toBeUndefined();
    expect(response.body.count).toBe(3);
    expect(response.body.data).toHaveLength(3);
  });

  it('con limit, pagina con máximo 200 y devuelve hasMore/nextSkipToken', async () => {
    const token = firmarToken('consulta@example.test', 'consulta');

    const primera = await request(app)
      .get('/api/proveedor/buscar?limit=2')
      .set('x-token', token);

    expect(primera.status).toBe(200);
    expect(primera.body.data).toHaveLength(2);
    expect(primera.body.hasMore).toBe(true);
    expect(primera.body.nextSkipToken).toBe('2');

    const segunda = await request(app)
      .get(`/api/proveedor/buscar?limit=2&skipToken=${primera.body.nextSkipToken}`)
      .set('x-token', token);

    expect(segunda.status).toBe(200);
    expect(segunda.body.data).toHaveLength(1);
    expect(segunda.body.hasMore).toBe(false);
    expect(segunda.body.nextSkipToken).toBeNull();
  });
});
