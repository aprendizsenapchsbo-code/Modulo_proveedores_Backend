// VULN-014: configuración única para cargas (ajustar sin tocar la lógica).
export const ALLOWED_EXTENSIONS = ['.pdf'];
export const ALLOWED_MIMES = ['application/pdf'];
export const MIN_FILE_SIZE_KB = 65; // mínimo configurable (rango 50-80 KB) para evitar archivos vacíos/corruptos
export const MIN_FILE_SIZE_BYTES = MIN_FILE_SIZE_KB * 1024;
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB por archivo
export const MAX_FILES = 10; // máximo por petición (Persona Jurídica + exterior)
export const MAX_FILE_SIZE_MB = 10
