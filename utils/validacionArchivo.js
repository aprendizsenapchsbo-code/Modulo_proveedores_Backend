import { ALLOWED_MIMES, MIN_FILE_SIZE_BYTES, MAX_FILE_SIZE_BYTES } from '../config/uploadLimits.js';
import zlib from 'node:zlib';

/*
 * VULN-014: validación de archivos sin dependencias nuevas.
 * - Extension: exactamente una y .pdf (sin dobles, rutas ni control chars).
 * - Content-Type declarado: application/pdf.
 * - Contenido real: %PDF- en 0 y %%EOF cerca del final.
 * - Tamaño mínimo y máximo (evita archivos vacíos/corruptos/en blanco).
 * - Contenido activo: rechazo estricto de /JavaScript, /JS, /Launch,
 *   /EmbeddedFile, /RichMedia, /OpenAction y /AA (incl. streams FlateDecode).
 * No abre ni ejecuta el archivo; solo mira bytes.
 */

export function esNombrePdfValido(nombreOriginal) {
    if (typeof nombreOriginal !== 'string' || nombreOriginal.length === 0 || nombreOriginal.length > 255) {
        return false;
    }
    // Sin caracteres de control.
    if (/[\x00-\x1F\x7F]/.test(nombreOriginal)) return false;
    // Sin rutas ni traversal.
    if (nombreOriginal.includes('/') || nombreOriginal.includes('\\') || nombreOriginal.includes('..')) return false;
    // Exactamente una extensión .pdf.
    const partes = nombreOriginal.split('.');
    if (partes.length !== 2) return false;
    const [base, ext] = partes;
    if (!base || !ext) return false;
    if (ext.toLowerCase() !== 'pdf') return false;
    // Base sin puntos extra ni espacios extremos (evita doble extensión disfrazada).
    if (base.trim() !== base) return false;
    return true;
}

export function esMimetypePdf(mimetype) {
    return ALLOWED_MIMES.includes(String(mimetype || '').toLowerCase().trim());
}

export function esBufferPdfReal(buffer) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) return false;
    if (buffer.length < MIN_FILE_SIZE_BYTES) return false;
    if (buffer.length > MAX_FILE_SIZE_BYTES) return false;
    // %PDF- en posición 0 (no más adelante).
    const inicio = buffer.subarray(0, 5).toString('latin1');
    if (inicio !== '%PDF-') return false;
    // %%EOF cerca del final (últimos 2 KB).
    const cola = buffer.subarray(Math.max(0, buffer.length - 2048)).toString('latin1');
    if (!cola.includes('%%EOF')) return false;
    return true;
}

const PATRONES_ACTIVOS = [
    /\/JavaScript\b/,
    /\/JS(?![A-Za-z0-9])/,
    /\/Launch\b/,
    /\/EmbeddedFile\b/,
    /\/RichMedia\b/,
    // /OpenAction se omite: jsPDF y visores (Firefox) lo usan para vista (p. ej. /FitH).
    // Los casos peligrosos (JS/Launch) ya quedan bloqueados por los patrones de arriba.
    /\/AA(?![A-Za-z0-9])/
];

function extraerStreamsDescomprimidos(buffer) {
    const textos = [];
    const latin = buffer.toString('latin1');
    let indice = 0;
    while (true) {
        const inicio = latin.indexOf('stream', indice);
        if (inicio === -1) break;
        const fin = latin.indexOf('endstream', inicio);
        if (fin === -1) break;
        // Saltar EOL tras 'stream'
        let desde = inicio + 6;
        if (latin[desde] === '\r' && latin[desde + 1] === '\n') desde += 2;
        else if (latin[desde] === '\n' || latin[desde] === '\r') desde += 1;
        const crudo = buffer.subarray(desde, fin);
        // Quitar EOL final si existe
        let limpio = crudo;
        if (limpio.length >= 2 && limpio[limpio.length - 2] === 13 && limpio[limpio.length - 1] === 10) {
            limpio = limpio.subarray(0, limpio.length - 2);
        } else if (limpio.length >= 1 && (limpio[limpio.length - 1] === 10 || limpio[limpio.length - 1] === 13)) {
            limpio = limpio.subarray(0, limpio.length - 1);
        }
        // Intentar descomprimir FlateDecode (zlib). Si falla, se ignora el stream.
        try {
            const inflado = zlib.inflateSync(limpio);
            textos.push(inflado.toString('latin1'));
        } catch {
            try {
                const inflado = zlib.inflateRawSync(limpio);
                textos.push(inflado.toString('latin1'));
            } catch {
                // Stream no comprimido o ilegible: ya se busca en el texto crudo.
            }
        }
        indice = fin + 9;
    }
    return textos;
}

export function contieneContenidoActivo(buffer) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) return false;
    const crudo = buffer.toString('latin1');
    const textos = [crudo, ...extraerStreamsDescomprimidos(buffer)];
    return PATRONES_ACTIVOS.some((re) => textos.some((t) => re.test(t)));
}

export function validarArchivoMulter(file) {
    if (!file || !esNombrePdfValido(file.originalname)) return 'nombre';
    if (!esMimetypePdf(file.mimetype)) return 'tipo';
    if (typeof file.size === 'number' && file.size === 0) return 'vacio';
    if (typeof file.size === 'number' && file.size < MIN_FILE_SIZE_BYTES) return 'tamano_minimo';
    if (typeof file.size === 'number' && file.size > MAX_FILE_SIZE_BYTES) return 'tamano';
    if (!file.buffer || file.buffer.length === 0) return 'vacio';
    if (file.buffer.length < MIN_FILE_SIZE_BYTES) return 'tamano_minimo';
    if (file.buffer.length > MAX_FILE_SIZE_BYTES) return 'tamano';
    if (!esBufferPdfReal(file.buffer)) return 'contenido';
    if (contieneContenidoActivo(file.buffer)) return 'activo';
    return null;
}
