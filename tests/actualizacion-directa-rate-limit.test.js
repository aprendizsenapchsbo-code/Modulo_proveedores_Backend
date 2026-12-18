import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('H-03 rate limit en actualizar-datos-carga-directa', () => {
  it('la ruta PUT /:token/actualizar-datos-carga-directa usa limiteToken antes de upload.array', () => {
    const rutas = readFileSync(new URL('../routes/proveedores.js', import.meta.url), 'utf8');
    const linea = rutas
      .split(/\r?\n/)
      .find((l) => l.includes('/:token/actualizar-datos-carga-directa') && l.includes('upload.array'));

    expect(linea).toBeTruthy();
    expect(linea).toContain('limiteToken');
    expect(linea.indexOf('limiteToken')).toBeLessThan(linea.indexOf('upload.array'));
  });
});
