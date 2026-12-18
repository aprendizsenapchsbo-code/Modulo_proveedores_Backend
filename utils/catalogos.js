// Catálogos compartidos por la validación de proveedores.
// Deben mantenerse alineados con Modulo_proveedores/src/data/catalogos.js

export const DEPARTAMENTOS_COLOMBIA = [
    'Amazonas',
    'Antioquia',
    'Arauca',
    'Atlántico',
    'Bogotá D.C.',
    'Bolívar',
    'Boyacá',
    'Caldas',
    'Caquetá',
    'Casanare',
    'Cauca',
    'Cesar',
    'Chocó',
    'Córdoba',
    'Cundinamarca',
    'Guainía',
    'Guaviare',
    'Huila',
    'La Guajira',
    'Magdalena',
    'Meta',
    'Nariño',
    'Norte de Santander',
    'Putumayo',
    'Quindío',
    'Risaralda',
    'San Andrés y Providencia',
    'Santander',
    'Sucre',
    'Tolima',
    'Valle del Cauca',
    'Vaupés',
    'Vichada'
];

export const TIPOS_DOCUMENTO_COLOMBIA = [
    'NIT',
    'Cédula de Ciudadanía',
    'Cédula de Extranjería',
    'Pasaporte',
    'Otro'
];

export const TIPOS_DOCUMENTO_EXTERIOR = [
    'Tax ID',
    'RFC',
    'VAT ID',
    'Pasaporte',
    'Otro'
];

export const TIPOS_CUENTA_BANCARIA = ['Ahorros', 'Corriente'];

export const esPaisColombia = (pais) =>
    String(pais ?? '').trim().toLowerCase() === 'colombia';

const ALIAS_DEPARTAMENTOS = {
    'Bogota': 'Bogotá D.C.',
    'Bogotá': 'Bogotá D.C.',
    'Bogota D.C.': 'Bogotá D.C.',
    'Bogota D.C': 'Bogotá D.C.',
    'Bogotá D.C': 'Bogotá D.C.',
    'Bogotá DC': 'Bogotá D.C.',
    'Bogota DC': 'Bogotá D.C.',
    'San Andres': 'San Andrés y Providencia',
    'San andres': 'San Andrés y Providencia',
    'San Andres y Providencia': 'San Andrés y Providencia',
    'Norte Santander': 'Norte de Santander',
    'Norte de santander': 'Norte de Santander',
    'N de santander': 'Norte de Santander',
    'N. de santander': 'Norte de Santander',
    'N. DE SANTANDER': 'Norte de Santander',
    'Valle': 'Valle del Cauca'
};

const clave = (v) => String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function normalizarDepartamento(valor) {
    const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
    if (!limpio) return '';

    const exacto = DEPARTAMENTOS_COLOMBIA.find(
        (departamento) => departamento.toLowerCase() === limpio.toLowerCase()
    );
    if (exacto) return exacto;

    const porAlias = ALIAS_DEPARTAMENTOS[limpio];
    if (porAlias) return porAlias;

    const porClave = DEPARTAMENTOS_COLOMBIA.find((d) => clave(d) === clave(limpio));
    if (porClave) return porClave;

    // Aceptar nombres DANE por clave (Bogota, San andres, N de santander, etc.)
    const aliasPorClave = Object.entries(ALIAS_DEPARTAMENTOS).find(([k]) => clave(k) === clave(limpio));
    if (aliasPorClave) return aliasPorClave[1];

    return limpio;
}
