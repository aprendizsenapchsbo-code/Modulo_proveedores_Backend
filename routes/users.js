import Router from "express";
import { validarJWT, esAdmin } from "../middlewares/validar-jwt.js";
import httpUser from "../controllers/users.js";
import { limiteLogin, limiteActivar } from "../middlewares/rateLimit.js";

const routes = Router();

// Rutas públicas
routes.post("/login", limiteLogin, httpUser.login)
routes.post("/activar", limiteActivar, httpUser.activarCuenta)

// Rutas protegidas
routes.post("/", validarJWT, esAdmin, httpUser.createUser)
routes.get("/", validarJWT, esAdmin, httpUser.getUsers)
routes.put("/:email", validarJWT, httpUser.updateUser)
routes.delete("/:email", validarJWT, esAdmin, httpUser.deleteUser)

export default routes;