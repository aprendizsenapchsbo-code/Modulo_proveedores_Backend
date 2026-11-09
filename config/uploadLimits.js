// VULN-014: configuración única para cargas (ajustar sin tocar la lógica).
export const ALLOWED_EXTENSIONS = ['.pdf'];
export const ALLOWED_MIMES = ['application/pdf'];
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB por archivo
export const MAX_FILES = 10; // máximo por petición (Persona Jurídica + exterior)
