import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/*
 * VULN-021: sin dependencias obsoletas o sin uso.
 * - Sin crypto (npm), mongoose ni cloudinary en package.json.
 * - node:crypto nativo en código.
 * - nodemon v3 en devDependencies.
 */

const BASE = path.resolve('C:/Users/carlo/Downloads/Backend_produccion/Modulo_proveedores_Backend');

function leer(ruta) {
  return fs.readFileSync(path.join(BASE, ruta), 'utf8');
}

describe('VULN-021: dependencias limpias', () => {
  it('package.json no trae crypto, mongoose ni cloudinary', () => {
    const pkg = JSON.parse(leer('package.json'));
    expect(pkg.dependencies?.crypto).toBeUndefined();
    expect(pkg.dependencies?.mongoose).toBeUndefined();
    expect(pkg.dependencies?.cloudinary).toBeUndefined();
  });

  it('nodemon está en v3', () => {
    const pkg = JSON.parse(leer('package.json'));
    expect(pkg.devDependencies?.nodemon).toMatch(/^\^3/);
  });

  it('código usa node:crypto y no el paquete crypto', () => {
    const archivos = [
      'controllers/users.js',
      'controllers/proveedores.js',
      'tareas/actualizacionMasiva.js'
    ];
    for (const archivo of archivos) {
      const contenido = leer(archivo);
      expect(contenido).toContain('node:crypto');
      expect(contenido).not.toMatch(/from ['"]crypto['"]|import\(['"]crypto['"]\)/);
    }
  });

  it('ningún archivo importa mongoose ni cloudinary', () => {
    const carpetas = ['controllers', 'middlewares', 'services', 'tareas', 'config', 'routes', 'utils'];
    const archivos = carpetas.flatMap((carpeta) => {
      const dir = path.join(BASE, carpeta);
      return fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => path.join(carpeta, f));
    });
    for (const archivo of archivos) {
      const contenido = leer(archivo);
      expect(contenido).not.toMatch(/from ['"]mongoose['"]|from ['"]cloudinary['"]|require\(['"]mongoose|require\(['"]cloudinary/);
    }
  });
});
