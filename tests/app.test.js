import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import https from 'node:https';

/*
 * Mocks de todos los sistemas externos.
 *
 * La app importa estos módulos al arrancar (incluida la tarea de cron), por eso
 * se mockean antes de importar app.js. Ninguna prueba debe tocar SharePoint,
 * Microsoft Graph, Azure AD ni el correo real.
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
let llamadasAlImportar;

beforeAll(async () => {
  // app.js ejecuta app.listen() al importarse. Lo neutralizamos para que
  // Supertest use su propio servidor efímero y no quede un puerto abierto.
  express.application.listen = () => ({ close: () => {} });

  ({ default: app } = await import('../app.js'));

  const sharePointService = (await import('../services/sharePointServices.js')).default;
  const authService = (await import('../services/authService.js')).default;
  const emailService = await import('../services/emailService.js');

  // Instantánea tomada justo después de importar la app. Así comprobamos que
  // el arranque no disparó llamadas externas, aunque luego se limpien los mocks.
  llamadasAlImportar = {
    cronConfig: sharePointService.getCronConfig.mock.calls.length,
    proveedores: sharePointService.getAllSuppliers.mock.calls.length,
    tokenAzure: authService.getAccessToken.mock.calls.length,
    correo: emailService.enviarCorreoRegistro.mock.calls.length
  };
});

describe('GET /api/health', () => {
  it('responde 200 y confirma que la app está en pie', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true });
    expect(response.body.msg).toContain('Servidor funcionando');
  });
});

describe('aislamiento de las pruebas', () => {
  it('no llama a SharePoint, Graph, Azure AD ni correo al importar la app', () => {
    expect(llamadasAlImportar).toEqual({
      cronConfig: 0,
      proveedores: 0,
      tokenAzure: 0,
      correo: 0
    });
  });

  it('bloquea conexiones HTTP externas', () => {
    expect(() => https.request('https://graph.microsoft.com/v1.0')).toThrow(/TEST BLOCK/);
  });

  it('bloquea fetch externo', async () => {
    await expect(fetch('https://graph.microsoft.com/v1.0')).rejects.toThrow(/TEST BLOCK/);
  });

  it('usa únicamente valores falsos en el entorno', () => {
    expect(process.env.MICROSOFT_GRAPH_API).toMatch(/^http:\/\/127\.0\.0\.1:9/);
    expect(process.env.JWT_SECRET).toMatch(/^test-/);
    expect(process.env.EMAIL_PROVIDER).toBe('smtp');
  });
});
