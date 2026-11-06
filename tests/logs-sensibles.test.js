import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/*
 * VULN-007: ningún archivo de código debe imprimir tokens o secretos.
 * Prueba estática minimal: lee los archivos clave y verifica que no contengan
 * logs que incluyan el valor del token.
 */

const BASE = path.resolve('C:/Users/carlo/Downloads/Backend_produccion/Modulo_proveedores_Backend');

function leer(ruta) {
  return fs.readFileSync(path.join(BASE, ruta), 'utf8');
}

describe('VULN-007: sin tokens ni secretos en logs', () => {
  it('authService no registra el token de Azure', () => {
    const contenido = leer('services/authService.js');
    expect(contenido).not.toContain('this.accessToken);');
    // Solo se permite el mensaje genérico sin valor.
    expect(contenido).toContain('Token obtenido exitosamente');
  });

  it('emailService no registra el token de invitación', () => {
    const contenido = leer('services/emailService.js');
    expect(contenido).not.toContain("console.log('Token: ', token)");
    expect(contenido).not.toMatch(/console\.log\([^)]*token[^)]*\)/);
  });

  it('usersServices no registra tokens de activación', () => {
    const contenido = leer('services/usersServices.js');
    expect(contenido).not.toContain('Comparando con:');
    expect(contenido).not.toContain('Buscando token');
  });

  it('sharePointServices no registra tokens ni skipTokens', () => {
    const contenido = leer('services/sharePointServices.js');
    expect(contenido).not.toContain('Buscando token');
    expect(contenido).not.toContain('Comparando con:');
    expect(contenido).not.toContain('buscando token de actualización');
    expect(contenido).not.toContain('skipToken recibido');
  });

  it('controllers/proveedores no registra datos recibidos ni tokens', () => {
    const contenido = leer('controllers/proveedores.js');
    expect(contenido).not.toContain('datos recibidos');
    expect(contenido).not.toContain('token.substring');
  });

  it('app.js no registra la URL completa (morgan sin combined)', () => {
    const contenido = leer('app.js');
    expect(contenido).not.toContain("morgan('combined')");
    expect(contenido).toContain(':method :status');
  });
});
