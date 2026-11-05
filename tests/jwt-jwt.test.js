import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/*
 * VULN-004: el secreto JWT no puede tener valor por defecto.
 *
 * Se prueba el módulo config/jwt.js aislándolo con vi.resetModules() y
 * cambiando process.env entre casos, porque el módulo cachea el secreto.
 */

const JWT_MODULE = '../config/jwt.js';

async function cargarJwtModule(conEnv) {
    vi.resetModules();
    const anterior = { ...process.env };
    for (const [clave, valor] of Object.entries(conEnv)) {
        if (valor === null) {
            delete process.env[clave];
        } else {
            process.env[clave] = valor;
        }
    }
    // El módulo nuevo se evalúa ya con el entorno cambiado y registra la
    // configuración de arrancar en el primer import; no restauramos hasta
    // después de usarlo (en restaurarEnv), porque validarEnvJwt()/getJwtSecret()
    // se ejecutan tras el import.
    const modulo = await import(JWT_MODULE);
    return { modulo, anterior };
}

function restaurarEnv(anterior) {
    process.env = anterior;
}

describe('VULN-004: config/jwt.js', () => {
    it('arranca (y valida) con un JWT_SECRET falso pero suficientemente largo', async () => {
        const { modulo, anterior } = await cargarJwtModule({
            NODE_ENV: 'production',
            JWT_SECRET: 'test-jwt-secret-suficientemente-largo-1234567890'
        });
        expect(() => modulo.validarEnvJwt()).not.toThrow();
        expect(modulo.getJwtSecret()).toBe('test-jwt-secret-suficientemente-largo-1234567890');
        restaurarEnv(anterior);
    });

    it('falla si JWT_SECRET no está definida', async () => {
        const { modulo, anterior } = await cargarJwtModule({
            NODE_ENV: 'production',
            JWT_SECRET: null
        });
        expect(() => modulo.validarEnvJwt()).toThrow(/Falta la variable de entorno JWT_SECRET/);
        restaurarEnv(anterior);
    });

    it('falla si JWT_SECRET tiene menos de 32 caracteres', async () => {
        const { modulo, anterior } = await cargarJwtModule({
            NODE_ENV: 'production',
            JWT_SECRET: 'corta'
        });
        expect(() => modulo.validarEnvJwt()).toThrow(/demasiado corta.*32 caracteres/);
        restaurarEnv(anterior);
    });

    it('falla si JWT_SECRET sigue siendo el valor por defecto anterior', async () => {
        const { modulo, anterior } = await cargarJwtModule({
            NODE_ENV: 'production',
            JWT_SECRET: 'clavesupersegura'
        });
        expect(() => modulo.validarEnvJwt()).toThrow(/valor por defecto/);
        restaurarEnv(anterior);
    });

    it('con un secreto válido, firma y verifica el token correctamente', async () => {
        const SECRET = 'test-jwt-secret-suficientemente-largo-1234567890';
        const { modulo, anterior } = await cargarJwtModule({
            NODE_ENV: 'production',
            JWT_SECRET: SECRET
        });
        const { getJwtSecret } = modulo;

        const jwt = (await import('jsonwebtoken')).default;

        const token = jwt.sign(
            { email: 'test@example.test', nombre: 'Test', rol: 'admin' },
            getJwtSecret(),
            { expiresIn: '1h' }
        );

        expect(token).toEqual(expect.any(String));
        const verificado = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
        expect(verificado).toMatchObject({ email: 'test@example.test', rol: 'admin' });
        restaurarEnv(anterior);
    });

    it('no queda ningún fallback a la clave por defecto en el código de la ruta', () => {
        const rutas = [
            'middlewares/validar-jwt.js',
            'controllers/users.js',
            'app.js',
            'config/jwt.js'
        ];
        const base = path.resolve('C:/Users/carlo/Downloads/Backend_produccion/Modulo_proveedores_Backend');
        for (const ruta of rutas) {
            const contenido = fs.readFileSync(path.join(base, ruta), 'utf8');
            // Se permite la comprobación explícita del valor antiguo en
            // config/jwt.js (para rechazarlo), pero no como secreto usable.
            const usos = contenido.match(/process\.env\.JWT_SECRET\s*\|\|/g) || [];
            expect(usos).toEqual([]);
            if (ruta !== 'config/jwt.js') {
                expect(contenido).not.toContain('clavesupersegura');
            }
        }
    });
});
