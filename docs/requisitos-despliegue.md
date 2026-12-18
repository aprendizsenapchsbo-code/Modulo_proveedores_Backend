# Requisitos de despliegue (auditoría de seguridad)

Este documento recoge lo que debe verificarse fuera del código antes de pasar
a producción. No contiene valores reales.

---

## 1. `JWT_SECRET` (VULN-004) — obligatorio antes del primer despliegue

Antes del cambio de VULN-004, si la variable `JWT_SECRET` no estaba definida,
el servidor firmaba y validaba los tokens con una frase fija escrita en el
código (`clavesupersegura`). Tras la corrección:

- Ya **no existe** ninguna clave por defecto.
- Si `JWT_SECRET` falta o tiene menos de **32 caracteres**, `app.js` llama a
  `validarEnvJwt()` y el proceso **termina antes de escuchar peticiones**, con
  un mensaje claro que indica qué variable hay que configurar.
- Se rechaza además el valor literal anterior (`clavesupersegura`) para
  evitar que se reintroduzca por error.

### Qué debe hacerse antes de desplegar

1. Confirmar que `JWT_SECRET` existe en el entorno de despliegue (Azure App
   Service / variables de entorno) **y tiene al menos 32 caracteres**.
2. **Generar un secreto nuevo** (no reutilizar el que haya podido existir):
   con el nuevo es obligatorio, porque la clave por defecto era pública.
3. **Al poner un `JWT_SECRET` nuevo se cierran todas las sesiones activas**:
   los tokens firmados con la clave anterior dejan de verificarse y los
   usuarios tendrán que volver a iniciar sesión. No es un error: es el
   comportamiento esperado tras una rotación.
4. No guardar el secreto en este repositorio ni en ningún archivo versionado.
   En `.env.example` solo van nombres y valores falsos.

---

## 2. Órdenes de despliegue que ya están documentadas

| Orden | Motivo |
|---|---|
| Primero el frontend de descarga (`fetch` + `blob` con `x-token`) y después el backend con VULN-002 | Un `<a>`/`window.open` no puede enviar cabeceras; si el backend exige sesión antes de que el frontend las envíe, la pantalla de aprobación deja de abrir documentos. |
| Comprobar `JWT_SECRET` antes de cualquier reinicio tras desplegar VULN-004 | Sin la variable, el backend no arranca. |

---

## 3. Fuera del código (no se ejecuta desde el repo)

- **VULN-005:** rotar las credenciales que llegaron a versionarse en el
  historial de Git y purgar el historial (`git filter-repo` / BFG). No es un
  cambio de código: es una acción de infraestructura y debe resolverla el
  encargado de TI con acceso al tenant y al entorno.
- **D2 (HttpOnly):** las fases 3 y 4 (solo cookie + protección CSRF) quedan
  aparcadas hasta que alguien pueda probar el sistema real end-to-end.
