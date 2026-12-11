import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('H-06 URLs de documentos sin confiar en Host header', () => {
  it('no usa req.get("host") como fallback de BACKEND_URL en el controlador', () => {
    const src = readFileSync(new URL('../controllers/proveedores.js', import.meta.url), 'utf8');
    expect(src).not.toContain("process.env.BACKEND_URL || `https://${req.get('host')}`");
    expect(src).not.toContain("process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`");
    expect(src).toContain('obtenerBaseUrlBackend');
  });
});
