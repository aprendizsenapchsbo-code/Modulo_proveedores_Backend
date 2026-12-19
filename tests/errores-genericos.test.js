import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';

/*
 * VULN-013: las respuestas de error no filtran detalles internos.
 * - Sin campo `error` con error.message.
 * - Sin error.response.data de SharePoint (ni status textual).
 * - Mensaje genérico + requestId en 500.
 * - El 400 de validación seguro de cron sigue tal cual.
 */

vi.mock('../tareas/actualizacionMasiva.js', () => ({
  obtenerExpresion: vi.fn(() => '0 8 1 5 *'),
  cambiarExpresion: vi.fn(async (expresion) => {
    if (expresion === 'invalida') throw new Error('Expresión cron no válida');
    throw new Error('Error interno SharePoint secreto /sites/Privado');
  })
}));

vi.mock('../services/sharePointServices.js', () => ({
  default: {
    getCronConfig: vi.fn(async () => ({ expresionCron: '0 8 1 5 *' })),
    saveCronConfig: vi.fn(async () => {}),
    getAllSuppliers: vi.fn(async () => { throw new Error('Tenant secreto /sites/ProveedorPrivado 500'); }),
    getAllSuppliersParallel: vi.fn(async () => ({ data: [], hasMore: false })),
    searchSuppliers: vi.fn(async () => []),
    getSupplierByRazonSocial: vi.fn(async () => null),
    getSupplierByToken: vi.fn(async (token) => {
      if (token === 'token-valido-123') {
        return {
          CorreoElectronico: 'proveedor@example.test',
          fechaRegistroInicial: new Date().toISOString(),
          estado: 'Invitación_enviada',
          tokenRegistro: 'token-valido-123'
        };
      }
      throw Object.assign(new Error('Fallo interno SharePoint tenant secreto'), {
        response: { status: 503, data: { secreto: 'tenant-secreto-privado' } }
      });
    }),
    getSupplierByUpdateToken: vi.fn(async () => null),
    updateSupplier: vi.fn(async () => {}),
    downloadFile: vi.fn(async () => Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${' '.repeat(70 * 1024)}\ntrailer<<>>\n%%EOF`)),
    createUploadSession: vi.fn(async () => 'http://127.0.0.1:9/upload'),
    ensureFolder: vi.fn(async () => {}),
    deleteSupplierBaseFolder: vi.fn(async () => {}),
    saveSupplierData: vi.fn(async () => {
      throw Object.assign(new Error('SharePoint secreto'), {
        response: { status: 500, data: { secreto: 'tenant-secreto-privado' } }
      });
    }),
    getSupplierFolderPath: vi.fn(() => 'carpeta/fake')
  }
}));

vi.mock('../services/usersServices.js', () => ({
  default: {
    getUserByEmail: vi.fn(async (email) => {
      if (email === 'admin@example.test') return { email, nombre: 'Admin', rol: 'admin' };
      if (email === 'usuario@example.test') return { email, nombre: 'Usuario', rol: 'usuario' };
      if (email === 'falla@example.test') throw new Error('Error interno SharePoint ruta secreta');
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

async function crearApp() {
  vi.resetModules();
  express.application.listen = () => ({ close: () => {} });
  const modulo = await import('../app.js');
  app = modulo.default;
  jwtLib = (await import('jsonwebtoken')).default;
}

function firmarToken(email, rol = 'admin') {
  return jwtLib.sign({ _id: email, email, nombre: rol, rol }, process.env.JWT_SECRET, { algorithm: 'HS256', issuer: 'modulo-proveedores', audience: 'modulo-proveedores-web', expiresIn: '1h' });
}

const CUERPO_VALIDO = {
  Pais: 'Colombia',
  TipoContribuyente: 'Persona Jurídica',
  TipoDocumentoProveedor: 'NIT',
  NIT: '900123456',
  DV: '1',
  RazonSocial: 'Proveedor Uno SAS',
  NombreComercial: 'Proveedor Uno',
  DireccionNotificacion: 'Calle 1',
  Departamento: 'Bogotá D.C.',
  Telefono: '5550001',
  Ciudad: 'Bogotá',
  NombreRepresentante: 'Ana Representante',
  TipoDocumentoRepresentante: 'Cédula de Ciudadanía',
  NumeroIdentificacion: '1234567890',
  TelefonoRepresentante: '5550002',
  CorreoElectronicoRepresentante: 'ana@example.test',
  NombreRepresentanteComercial: 'Luis Comercial',
  CargoRepresentanteComercial: 'Gerente',
  TelefonoRepresentanteComercial: '5550003',
  CorreoElectronicoRepresentanteComercial: 'luis@example.test',
  NombresApellidosResponsable: 'Sara Facturacion',
  CargoResponsableFacturacion: 'Contadora',
  CorreoElectronicoResponsable: 'sara@example.test',
  TipoProveedor: 'Tecnología',
  PersonaContactoContable: 'Carlos Contable',
  PersonaContactoContableTelefono: '3001234567',
  PersonaContactoContableCorreo: 'contable@example.test',
  CuentaContablePorPagar: '220501',
  CuentaContablePorCobrar: '130501',
  CuentaContablePorAnticipos: '133001',
  ActividadEconomicaCIIU: '6201',
  Tesoreria_NumeroCuentaBancaria: '12345678901',
  Tesoreria_TipoCuentaBancaria: 'Ahorros',
  Tesoreria_NombreBanco: 'Bancolombia',
  TipoEmpresa: 'Privada',
  BeneficiarioFinal: 'Beneficiario Final SAS',
  RetencionRenta: 'No',
  TarifaRenta: null,
  RetencionIVA: 'No',
  TarifaIVA: null,
  RetencionICA: 'No',
  TarifaICA: null,
  TieneAccionistas5: 'No',
  AccionistasSocios: [],

  AutorizaDatosPersonales: true,
  AutorizaConflictos: true,
  archivosSubidos: [
    { tipo: 'COPIA DE RUT COMPLETO', nombre: 'rut.pdf', nombreOriginal: 'rut.pdf' },
    { tipo: 'COPIA DE CAMARA COMERCIO VIGENTE (Menor a 90 días)', nombre: 'camara.pdf', nombreOriginal: 'camara.pdf' },
    { tipo: 'COPIA DE DOCUMENTO DE IDENTIFICACION DEL REPRESENTANTE LEGAL', nombre: 'cc.pdf', nombreOriginal: 'cc.pdf' },
    { tipo: 'CERTIFICACION BANCARIA', nombre: 'bancaria.pdf', nombreOriginal: 'bancaria.pdf' },
    { tipo: '2 CERTIFICADOS COMERCIALES', nombre: 'cert1.pdf', nombreOriginal: 'cert1.pdf' },
    { tipo: '2 CERTIFICADOS COMERCIALES', nombre: 'cert2.pdf', nombreOriginal: 'cert2.pdf' },
    { tipo: 'ESTADOS FINANCIEROS COMPARATIVOS DE LOS (2) ULTIMOS AÑOS', nombre: 'eeff.pdf', nombreOriginal: 'eeff.pdf' },
    { tipo: 'AUTORIZACION TRATAMIENTO DE DATOS PERSONALES FIRMADA', nombre: 'autorizacion-datos.pdf', nombreOriginal: 'autorizacion-datos.pdf' },
    { tipo: 'DECLARACION CONFLICTO DE INTERESES FIRMADA', nombre: 'conflicto-intereses.pdf', nombreOriginal: 'conflicto-intereses.pdf' }
  ]
};

function esperarGenerico(res, textoSecreto) {
  expect(res.status).toBe(500);
  expect(res.body.success).toBe(false);
  expect(res.body.error).toBeUndefined();
  const cuerpo = JSON.stringify(res.body);
  expect(cuerpo).not.toContain(textoSecreto);
  expect(cuerpo).not.toContain('tenant-secreto');
  expect(cuerpo).not.toContain('/sites/');
  expect(cuerpo).not.toContain('SharePoint');
  expect(res.body.requestId).toEqual(expect.any(String));
  expect(res.body.requestId.length).toBeGreaterThan(8);
}

describe('VULN-013: errores genéricos sin detalles internos', () => {
  beforeEach(async () => {
    await crearApp();
  });

  it('completarRegistro: error de SharePoint no filtra status ni body', async () => {
    const r = await request(app)
      .post('/api/proveedor/registro/completar-registro-carga-directa/token-valido-123')
      .send(CUERPO_VALIDO);
    esperarGenerico(r, 'SharePoint secreto');
    expect(r.body.msg).toBe('Error interno al guardar los datos');
  });

  it('getProveedores: error.message no se devuelve tal cual', async () => {
    const token = firmarToken('admin@example.test');
    const r = await request(app).get('/api/proveedor/').set('x-token', token);
    esperarGenerico(r, 'Tenant secreto');
  });

  it('verificarToken: error interno responde genérico con requestId', async () => {
    const r = await request(app).get('/api/proveedor/verificar-token/token-malo');
    esperarGenerico(r, 'Fallo interno SharePoint');
  });

  it('login: error de SharePoint responde genérico sin campo error', async () => {
    const r = await request(app)
      .post('/api/usuario/login')
      .send({ email: 'falla@example.test', password: 'correcta' });
    esperarGenerico(r, 'ruta secreta');
    expect(r.body.msg).toBe('Error al iniciar sesión');
  });

  it('cron 400 seguro: expresión no válida sigue devolviendo su mensaje', async () => {
    const token = firmarToken('admin@example.test');
    const r = await request(app)
      .put('/api/proveedor/admin/cron-config')
      .set('x-token', token)
      .send({ expresion: 'invalida' });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ success: false, msg: 'Expresión cron no válida' });
  });

  it('cron 400 interno: error de SharePoint responde genérico con requestId', async () => {
    const token = firmarToken('admin@example.test');
    const r = await request(app)
      .put('/api/proveedor/admin/cron-config')
      .set('x-token', token)
      .send({ expresion: '0 8 1 5 *' });
    expect(r.status).toBe(400);
    expect(r.body.success).toBe(false);
    expect(r.body.error).toBeUndefined();
    expect(JSON.stringify(r.body)).not.toContain('/sites/Privado');
    expect(r.body.requestId).toEqual(expect.any(String));
  });
});
