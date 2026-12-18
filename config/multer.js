import multer from "multer";
import { ALLOWED_MIMES, MAX_FILE_SIZE_BYTES, MAX_FILES } from "./uploadLimits.js";
import { esNombrePdfValido } from "../utils/validacionArchivo.js";

// Usar almacenamiento en memoria (no escribe en disco)
const storage = multer.memoryStorage();

// Filtro barato antes de tener el buffer: nombre y mimetype declarado.
// La validación real del contenido se hace después en el controlador.
const fileFilter = (req, file, cb) => {
    if (esNombrePdfValido(file.originalname) && ALLOWED_MIMES.includes(String(file.mimetype || '').toLowerCase().trim())) {
        cb(null, true);
    } else {
        cb(new Error('Solo se permiten archivos PDF'));
    }
};

// Crear instancia de multer con límites desde config única
export const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: MAX_FILES
    }
});
