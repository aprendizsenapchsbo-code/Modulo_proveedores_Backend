export const getFrontendBaseUrl = () => {
    const base =
        process.env.FRONTEND_URL ||
        process.env.URL_PRUEBAS ||
        process.env.FRONTEND_URL_PRODUCCION ||
        'http://localhost:5173';

    return String(base).replace(/\/$/, '');
};

export const getUrlFrontend = (ruta = '') => {
    const baseClean = getFrontendBaseUrl();
    const rutaClean = String(ruta || '').replace(/^\//, '');
    return `${baseClean}/${rutaClean}`;
};