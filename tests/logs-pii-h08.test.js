import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('H-08 no loguear PII ni cabeceras sensibles', () => {
  it('controllers/users.js no imprime email/nombre/rol en logs', () => {
    const src = readFileSync(new URL('../controllers/users.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/console\.log\(`Email:/);
    expect(src).not.toMatch(/console\.log\(`Nombre:/);
    expect(src).not.toMatch(/console\.log\(`Rol:/);
  });

  it('controllers/proveedores.js no imprime NIT en logs', () => {
    const src = readFileSync(new URL('../controllers/proveedores.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/console\.log\(`NIT:/);
  });

  it('sharePointServices no imprime headers/data completos en errores de carga', () => {
    const src = readFileSync(new URL('../services/sharePointServices.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/console\.error\(`Headers:/);
    expect(src).not.toMatch(/console\.error\(`Data:/);
  });
});
