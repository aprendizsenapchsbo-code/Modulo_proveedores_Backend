import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-003: escalada de privilegios en PUT /api/usuario/:email.
 * Un usuario no admin no puede cambiarse el rol (ni activo/requiereActivacion/
 * tokenActivacion/passwordHash). Solo puede cambiar su nombre.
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
      if (email === 'usuario@example.test') return { email, nombre: 'Usuario', rol: 'usuario' };
      if (email === 'admin@example.test') return { email, nombre: 'Admin', rol: 'admin' };
      return null;
    }),
    createUser: vi.fn(async () => ({})),
    updateUser: vi.fn(async (email, data) => {
      return { email, nombre: data?.nombre ?? 'Usuario', rol: data?.rol ?? 'usuario' };
    }),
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
let usersServices;

function firmarToken(email, rol) {
  return jwtLib.sign({ _id: email, email, nombre: rol, rol }, process.env.JWT_SECRET, { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' });
}

beforeAll(async () => {
  express.application.listen = () => ({ close: () => {} });
  ({ default: app } = await import('../app.js'));
  jwtLib = (await import('jsonwebtoken')).default;
  usersServices = (await import('../services/usersServices.js')).default;
});

describe('VULN-003: PUT /api/usuario/:email (anti escalada de rol)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('un no admin que intenta ponerse rol admin NO cambia su rol', async () => {
    const token = firmarToken('usuario@example.test', 'usuario');
    const response = await request(app)
      .put('/api/usuario/usuario@example.test')
      .set('x-token', token)
      .send({ rol: 'admin', nombre: 'Usuario Editado' });

    expect(response.status).toBe(200);
    // El rol enviado se ignora: no llega a updateUser ni a la respuesta.
    const llamada = usersServices.updateUser.mock.calls[0];
    expect(llamada[0]).toBe('usuario@example.test');
    expect(llamada[1].rol).toBeUndefined();
    expect(llamada[1].nombre).toBe('Usuario Editado');
    expect(response.body.data.rol).not.toBe('admin');
  });

  it('un no admin que intenta activar su cuenta o poner passwordHash NO los cambia', async () => {
    const token = firmarToken('usuario@example.test', 'usuario');
    const response = await request(app)
      .put('/api/usuario/usuario@example.test')
      .set('x-token', token)
      .send({
        activo: true,
        requiereActivacion: false,
        tokenActivacion: 'falso',
        passwordHash: 'falso',
        nombre: 'Solo Nombre'
      });

    expect(response.status).toBe(200);
    const llamada = usersServices.updateUser.mock.calls[0];
    expect(llamada[1]).toEqual({ nombre: 'Solo Nombre' });
  });

  it('un no admin puede cambiar solo su nombre', async () => {
    const token = firmarToken('usuario@example.test', 'usuario');
    const response = await request(app)
      .put('/api/usuario/usuario@example.test')
      .set('x-token', token)
      .send({ nombre: 'Nombre Nuevo' });

    expect(response.status).toBe(200);
    expect(usersServices.updateUser).toHaveBeenCalledWith(
      'usuario@example.test',
      expect.objectContaining({ nombre: 'Nombre Nuevo' })
    );
    expect(response.body.data.nombre).toBe('Nombre Nuevo');
  });

  it('un no admin no puede actualizar a otro usuario (403)', async () => {
    const token = firmarToken('usuario@example.test', 'usuario');
    const response = await request(app)
      .put('/api/usuario/admin@example.test')
      .set('x-token', token)
      .send({ nombre: 'Intruso' });

    expect(response.status).toBe(403);
  });

  it('un admin sí puede cambiar el rol de otro usuario (normaliza rol legado)', async () => {
    const token = firmarToken('admin@example.test', 'admin');
    const response = await request(app)
      .put('/api/usuario/usuario@example.test')
      .set('x-token', token)
      .send({ rol: 'admin', nombre: 'Usuario' });

    expect(response.status).toBe(200);
    expect(usersServices.updateUser).toHaveBeenCalledWith(
      'usuario@example.test',
      expect.objectContaining({ rol: 'administradores' })
    );
  });

  it('un admin NO puede inyectar campos sensibles por mass assignment', async () => {
    const token = firmarToken('admin@example.test', 'admin');
    const response = await request(app)
      .put('/api/usuario/usuario@example.test')
      .set('x-token', token)
      .send({
        nombre: 'Usuario Editado',
        rol: 'administradores',
        activo: false,
        passwordHash: 'hash-falso',
        tokenActivacion: 'token-falso',
        tokenActivacionExpiracion: '2099-01-01T00:00:00.000Z',
        requiereActivacion: true,
        creadoPor: 'otro@x.com',
        createAt: '2000-01-01T00:00:00.000Z'
      });

    expect(response.status).toBe(200);
    const llamada = usersServices.updateUser.mock.calls[0];
    expect(llamada[0]).toBe('usuario@example.test');
    expect(llamada[1]).toEqual({
      nombre: 'Usuario Editado',
      rol: 'administradores',
      activo: false
    });
    expect(llamada[1].passwordHash).toBeUndefined();
    expect(llamada[1].tokenActivacion).toBeUndefined();
    expect(llamada[1].tokenActivacionExpiracion).toBeUndefined();
    expect(llamada[1].requiereActivacion).toBeUndefined();
  });
});
