import jwt from "jsonwebtoken";
import usersServices from "../services/usersServices.js";
import { getJwtSecret, JWT_ISSUER, JWT_AUDIENCE, JWT_ALGORITHM } from "../config/jwt.js";

export const generarJWT = (payload) => {
    return new Promise((resolve, reject) => {
        jwt.sign(
            {
                _id: payload.id, //email
                email: payload.email,
                nombre: payload.nombre,
                rol: payload.rol
            },
            getJwtSecret(),
            { algorithm: JWT_ALGORITHM, issuer: JWT_ISSUER, audience: JWT_AUDIENCE, expiresIn: "1h" },
            (err, token) => {
                if(err) {
                    console.log(err);
                    reject("No se pudo generar el token");
                } else {
                    resolve(token)
                }
            }
        );
    });
};

export const validarJWT = async (req, res, next) => {
    const token = req.header("x-token");
    if(!token) {
        return res.status(401).json({
            success: false,
            msg: "No hay token en la petición"
        });
    }

    try {
        // Verificar el token y extraer el payload
        const payload = jwt.verify(token, getJwtSecret(), { algorithms: [JWT_ALGORITHM], issuer: JWT_ISSUER, audience: JWT_AUDIENCE });

        // Buscar usuario en SharePoint por email
        /* const siteId = await usersServices.getSiteId();
        const rootFolderId = await usersServices.getRootFolderId(siteId);
        const usersFolderId = await usersServices.getOrCreateUsersFolder(siteId, rootFolderId); */
        const usuario = await usersServices.getUserByEmail(payload.email);

        if (!usuario) {
            return res.status(401).json({
                msg: "Token no válido - usuario no existe en SharePoint"
            });
        }

        // Adjuntar usuario al request (sin el passwordHash)
        const { passwordHash, ...usuarioSinPassword } = usuario;
        // Normalizar rol para compatibilidad con registros existentes.
        req.usuario = {
            ...usuarioSinPassword,
            rol: normalizarRol(usuarioSinPassword.rol)
        };
        next();
    } catch (error) {
        console.error('Error validando JWT:', error.message);
        res.status(401).json({
            success: false,
            msg:"token no válido"
        });
    }
};

export const ROLES = {
    ADMINISTRADORES: 'administradores',
    OFICIAL_CUMPLIMIENTO: 'oficial_cumplimiento',
    CONSULTA: 'consulta',
    USUARIO: 'usuario'
};

export const ROLES_VALIDOS = Object.values(ROLES);

export function normalizarRol(rol) {
    const r = String(rol || '').trim().toLowerCase();
    if (r === 'admin' || r === 'administrador' || r === 'administradores') return ROLES.ADMINISTRADORES;
    if (r === 'oficial_cumplimiento' || r === 'oficial cumplimiento' || r === 'oficialcumplimiento') return ROLES.OFICIAL_CUMPLIMIENTO;
    if (r === 'consulta') return ROLES.CONSULTA;
    if (r === 'usuario' || r === 'user') return ROLES.USUARIO;
    return r || ROLES.USUARIO;
}

export function tieneRol(req, ...rolesPermitidos) {
    const rol = normalizarRol(req.usuario?.rol);
    const permitidos = rolesPermitidos.flat().map(normalizarRol);
    return permitidos.includes(rol);
}

export function requiereRoles(...rolesPermitidos) {
    const permitidos = rolesPermitidos.flat().map(normalizarRol);
    return (req, res, next) => {
        if (tieneRol(req, permitidos)) return next();
        const soloAdmin = permitidos.length === 1 && permitidos[0] === ROLES.ADMINISTRADORES;
        return res.status(403).json({
            success: false,
            msg: soloAdmin
                ? 'Acceso denegado - se requiere permisos de administrador'
                : 'Acceso denegado - no tienes permisos para esta acción'
        });
    };
}

// Compatibilidad: administradores (y admin legado ya normalizado)
export const esAdmin = requiereRoles(ROLES.ADMINISTRADORES);

export const puedeAprobarRegistros = requiereRoles(ROLES.ADMINISTRADORES, ROLES.OFICIAL_CUMPLIMIENTO);

export const puedeConsultarProveedores = requiereRoles(
    ROLES.ADMINISTRADORES,
    ROLES.OFICIAL_CUMPLIMIENTO,
    ROLES.CONSULTA,
    ROLES.USUARIO
);

export const bloquearSoloLectura = (req, res, next) => {
    const rol = normalizarRol(req.usuario?.rol);
    if (rol === ROLES.CONSULTA || rol === ROLES.USUARIO) {
        return res.status(403).json({
            success: false,
            msg: 'Acceso denegado - tu rol es de solo lectura'
        });
    }
    return next();
};