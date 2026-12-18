import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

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
      if (razonSocial === 'Proveedor Victima SAS') {
        return { RazonSocial: 'Proveedor Victima SAS', CorreoElectronico: 'victima@example.test' };
      }
      return null;
    }),
    getSupplierByToken: vi.fn(async (token) => {
      if (token === 'token-pre-registro-1234567890123456') {
        return {
          CorreoElectronico: 'nuevo@example.test',
          fechaRegistroInicial: new Date().toISOString(),
          estado: 'Invitación_enviada',
          tokenRegistro: token
        };
      }
      if (token === 'token-actualizacion-123456789012345') {
        return {
          RazonSocial: 'Proveedor Real SAS',
          CorreoElectronico: 'real@example.test',
          estadoProveedor: 'Registrado',
          tokenActualizacion: token,
          tokenActualizacionExpiracion: new Date(Date.now() + 86400000).toISOString()
        };
      }
      return null;
    }),
    getSupplierByUpdateToken: vi.fn(async (token) => {
      if (token === 'token-actualizacion-123456789012345') {
        return {
          RazonSocial: 'Proveedor Real SAS',
          CorreoElectronico: 'real@example.test',
          estadoProveedor: 'Registrado',
          tokenActualizacion: token,
          tokenActualizacionExpiracion: new Date(Date.now() + 86400000).toISOString()
        };
      }
      return null;
    }),
    getSupplierByEmail: vi.fn(async () => null),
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
  ({ default: app } = await import('../app.js'));
});

describe('H-02 solicitarUrlsCarga: tamaño máximo e IDOR de carpeta', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rechaza archivo con tamaño mayor al máximo permitido', async () => {
    const r = await request(app)
      .post('/api/proveedor/solicitar-urls-carga/token-pre-registro-1234567890123456')
      .send({
        razonSocial: 'Proveedor Nuevo SAS',
        archivos: [{ nombreOriginal: 'rut.pdf', tipo: 'RUT', tamanio: 10 * 1024 * 1024 + 1 }]
      });
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
    expect(String(r.body.msg || '').toLowerCase()).toContain('tamaño');
  });

  it('rechaza pre-registro cuando la razonSocial ya pertenece a otro proveedor', async () => {
    const r = await request(app)
      .post('/api/proveedor/solicitar-urls-carga/token-pre-registro-1234567890123456')
      .send({
        razonSocial: 'Proveedor Victima SAS',
        archivos: [{ nombreOriginal: 'rut.pdf', tipo: 'RUT', tamanio: 200 * 1024 }]
      });
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
    expect(String(r.body.msg || '')).toMatch(/ya está registrada/i);
  });
});
