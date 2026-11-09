import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/*
 * VULN-008: dependencias actualizadas.
 * - Directas en versión posterior a la auditoría.
 * - Sin dependencias obsoletas de VULN-021.
 */

const BASE = path.resolve('C:/Users/carlo/Downloads/Backend_produccion/Modulo_proveedores_Backend');

function leerPkg() {
  return JSON.parse(fs.readFileSync(path.join(BASE, 'package.json'), 'utf8'));
}

describe('VULN-008: dependencias actualizadas', () => {
  it('express, axios, multer y nodemailer están en rangos posteriores a la auditoría', () => {
    const pkg = leerPkg();
    expect(pkg.dependencies.express).toMatch(/^\^5\.3\./);
    expect(pkg.dependencies.axios).toMatch(/^\^1\.21\./);
    expect(pkg.dependencies.multer).toMatch(/^\^2\.5\./);
    expect(pkg.dependencies.nodemailer).toMatch(/^\^10\.4\./);
  });

  it('no reaparecieron crypto, mongoose ni cloudinary', () => {
    const pkg = leerPkg();
    expect(pkg.dependencies.crypto).toBeUndefined();
    expect(pkg.dependencies.mongoose).toBeUndefined();
    expect(pkg.dependencies.cloudinary).toBeUndefined();
  });
});
