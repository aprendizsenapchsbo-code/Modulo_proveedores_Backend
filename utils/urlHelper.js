export const getUrlFrontend = (ruta) => {
    const base = process.env.URL_PRUEBAS;

    // Elimina slash final de la base y slash inicial de la ruta
    const baseClean = base.replace(/\/$/, '');
    const rutaClean = ruta.replace(/^\//, '');
    return `${baseClean}/${rutaClean}`;
};