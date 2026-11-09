import { ALLOWED_MIMES, MAX_FILE_SIZE_BYTES } from '../config/uploadLimits.js';

/*
 * VULN-014: validación de archivos sin dependencias nuevas.
 * - Extension: exactamente una y .pdf (sin dobles, rutas ni control chars).
 * - Content-Type declarado: application/pdf.
 * - Contenido real: %PDF- en 0 y %%EOF cerca del final.
 * - Tamaño máximo 10 MB y sin vacío.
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
    if (buffer.length > MAX_FILE_SIZE_BYTES) return false;
    if (buffer.length < 10) return false;
    // %PDF- en posición 0 (no más adelante).
    const inicio = buffer.subarray(0, 5).toString('latin1');
    if (inicio !== '%PDF-') return false;
    // %%EOF cerca del final (últimos 2 KB).
    const cola = buffer.subarray(Math.max(0, buffer.length - 2048)).toString('latin1');
    if (!cola.includes('%%EOF')) return false;
    return true;
}

export function validarArchivoMulter(file) {
    if (!file || !esNombrePdfValido(file.originalname)) return 'nombre';
    if (!esMimetypePdf(file.mimetype)) return 'tipo';
    if (typeof file.size === 'number' && file.size === 0) return 'vacio';
    if (typeof file.size === 'number' && file.size > MAX_FILE_SIZE_BYTES) return 'tamano';
    if (!file.buffer || file.buffer.length === 0) return 'vacio';
    if (file.buffer.length > MAX_FILE_SIZE_BYTES) return 'tamano';
    if (!esBufferPdfReal(file.buffer)) return 'contenido';
    return null;
}
