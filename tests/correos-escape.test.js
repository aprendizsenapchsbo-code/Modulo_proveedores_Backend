import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * VULN-012: inyección HTML en correos.
 * - escapeHtml neutraliza &, <, >, ", '.
 * - Los correos generados nunca incluyen etiquetas HTML crudas desde
 *   datos del proveedor (razón social, representante, comentario, etc.).
 */

const correosCapturados = [];

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: vi.fn(async (opts) => {
        correosCapturados.push(opts);
        return { messageId: 'fake-id' };
      })
    }))
  }
}));

vi.mock('../services/authService.js', () => ({
  default: {
    getAccessToken: vi.fn(async () => 'test-access-token'),
    clearToken: vi.fn()
  }
}));

let emailService;

async function cargarEmailService() {
  vi.resetModules();
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_USER = 'sistema@example.test';
  process.env.EMAIL_NOTIFICACION_EMPRESA = 'empresa@example.test';
  process.env.ADMIN_EMAIL = 'admin@example.test';
  emailService = await import('../services/emailService.js');
}

async function ultimoHtml() {
  await cargarEmailService();
  return emailService;
}

describe('VULN-012: escape HTML en correos', () => {
  beforeEach(() => {
    correosCapturados.length = 0;
  });

  it('escapeHtml escapa &, <, >, ", \'', async () => {
    await cargarEmailService();
    const { escapeHtml } = emailService;
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
    );
    expect(escapeHtml(`a & b`)).toBe('a &amp; b');
    expect(escapeHtml(`'`).toString()).toContain('&#39;');
    expect(escapeHtml(123)).toBe('123');
  });

  it('enviarCorreoRevisionEmpresa enmascara la cuenta bancaria', async () => {
    await ultimoHtml();
    const { enmascararCuenta } = emailService;
    expect(enmascararCuenta('12345678901')).toBe('****8901');
    expect(enmascararCuenta('1234')).toBe('****');
    expect(enmascararCuenta('')).toBe('N/A');

    await emailService.enviarCorreoRevisionEmpresa({
      RazonSocial: 'Proveedor SAS',
      NIT: '900123456',
      DV: '1',
      NombreRepresentante: 'Ana',
      CorreoElectronico: 'proveedor@example.test',
      Telefono: '5550001',
      Tesoreria_NombreBanco: '<b>Bancolombia</b>',
      Tesoreria_TipoCuentaBancaria: 'Ahorros',
      Tesoreria_NumeroCuentaBancaria: '12345678901',
      Tesoreria_CodigoSwift: 'BCMRCOBB'
    });

    expect(correosCapturados).toHaveLength(1);
    const html = correosCapturados[0].html;
    expect(html).toContain('****8901');
    expect(html).not.toContain('12345678901');
    expect(html).toContain('&lt;b&gt;Bancolombia&lt;/b&gt;');
    expect(html).toContain('BCMRCOBB');
  });

  it('enviarCorreoRevisionEmpresa escapa razón social con enlace malicioso', async () => {
    await ultimoHtml();
    const payload = '<a href="https://malicioso.example/login">Inicia sesión</a>';
    await emailService.enviarCorreoRevisionEmpresa({
      RazonSocial: payload,
      NIT: '900123456',
      DV: '1',
      NombreRepresentante: '<img src=x onerror=alert(1)>',
      CorreoElectronico: 'proveedor@example.test',
      Telefono: '555 <b>000</b>'
    });

    expect(correosCapturados).toHaveLength(1);
    const html = correosCapturados[0].html;
    expect(html).not.toContain('<a href="https://malicioso.example');
    expect(html).toContain('&lt;a href=');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img');
    expect(html).toContain('&lt;b&gt;000&lt;/b&gt;');
    // Datos normales siguen legibles.
    expect(html).toContain('900123456');
  });

  it('enviarCorreoAprobacion y Actualizacion escapan representante y razón social', async () => {
    await ultimoHtml();
    await emailService.enviarCorreoAprobacion({
      RazonSocial: '<script>alert(1)</script>',
      NIT: '123&456',
      NombreRepresentante: '<b>Ana</b>',
      CorreoElectronico: 'proveedor@example.test'
    });
    await emailService.enviarCorreoAprobacionActualizacion({
      RazonSocial: '<svg onload=alert(1)>',
      NIT: '123',
      NombreRepresentante: '"Ana"',
      CorreoElectronico: 'proveedor@example.test'
    });

    expect(correosCapturados).toHaveLength(2);
    const html1 = correosCapturados[0].html;
    const html2 = correosCapturados[1].html;
    expect(html1).not.toContain('<script>alert(1)');
    expect(html1).toContain('&lt;script&gt;');
    expect(html2).not.toContain('<svg onload=');
    expect(html2).toContain('&lt;svg');
    expect(html2).toContain('&quot;Ana&quot;');
  });

  it('enviarCorreoRechazar escapa el comentario del administrador', async () => {
    await ultimoHtml();
    await emailService.enviarCorreoRechazar({
      RazonSocial: 'Proveedor SAS',
      NIT: '900123456',
      NombreRepresentante: 'Ana',
      CorreoElectronico: 'proveedor@example.test',
      comentarioAprobacion: '<script>alert("xss")</script> Falta documento'
    });

    expect(correosCapturados).toHaveLength(1);
    const html = correosCapturados[0].html;
    expect(html).not.toContain('<script>alert("xss")');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Falta documento');
  });

  it('enviarCorreoBienvenidaUsuario escapa el nombre del usuario', async () => {
    await ultimoHtml();
    await emailService.enviarCorreoBienvenidaUsuario({
      email: 'usuario@example.test',
      nombre: '<script>alert(1)</script> Lopez',
      tokenActivacion: 'abc123'
    });

    expect(correosCapturados).toHaveLength(1);
    const html = correosCapturados[0].html;
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;');
  });
});
