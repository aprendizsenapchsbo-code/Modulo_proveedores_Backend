import nodemailer from 'nodemailer';
import { getUrlFrontend } from '../utils/urlHelper.js';
import authService from './authService.js';
import axios from 'axios';
// import sharePointServices from './sharePointServices.js';

// VULN-012: escape HTML para todo valor dinámico que entra al correo.
// Evita inyección de etiquetas/enlaces (phishing) desde campos del proveedor.
export const escapeHtml = (valor = '') => String(valor ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#39;';
        default: return c;
    }
});

// Los correos solo muestran los últimos 4 dígitos de la cuenta bancaria.
export const enmascararCuenta = (cuenta = '') => {
    const limpio = String(cuenta ?? '').replace(/\s+/g, '');
    if (!limpio) return 'N/A';
    if (limpio.length <= 4) return '****';
    return `****${limpio.slice(-4)}`;
};

// Si EMAIL_PROVIDER=graph, usa Graph API; de lo contrario, SMPT (por defecto)
const EMAIL_PROVIDER = process.env.EMAIL_PROVIDER || 'smtp'

// Configurar el transporter SMTP (solo si se usa)
let transporter = null;
if (EMAIL_PROVIDER === 'smtp') {
    transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.EMAIL_PORT) || 465,
        secure: process.env.EMAIL_SECURE === undefined ? true : process.env.EMAIL_SECURE === 'true',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS
        }
    });
}

// Función interna para enviar correos (se unifica SMTP y Graph)
async function sendEmail(to, subject, htmlBody, from = null, cc = null) {
    const formAddress = from || process.env.EMAIL_USER || process.env.MAIL_FROM;
    const ccList = cc ? (Array.isArray(cc) ? cc : [cc]): [];

    if (EMAIL_PROVIDER === 'graph') {
        // Usar Microsoft Graph API
        const token = await authService.getAccessToken();
        const url = `https://graph.microsoft.com/v1.0/users/${formAddress}/sendMail`;

        const toRecipients = [{ emailAddress: { address: to } }];
        const ccRecipients = ccList.map(addr => ({ emailAddress: { address: addr }}));

        const message = {
            message: {
                subject,
                body: { contentType: 'HTML', content: htmlBody },
                toRecipients,
                ccRecipients: ccRecipients.length > 0 ? ccRecipients : undefined,
            },
            saveToSentItems: true
        };
        await axios.post(url, message, {
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });
        console.log(`Correo enviado a ${to} (Graph)${ccRecipients.length ? ' con CC: ' + ccList.join(', ') : ''}`);
    } else {
        // Usar SMTP (nodemailer)
        if (!transporter) {
            throw new Error('Transporter SMTP no configurado');
        }
        const mailOptions = {
            from: formAddress,
            to,
            cc: ccList.length > 0 ? ccList : undefined,
            subject,
            html: htmlBody
        };
        const info = await transporter.sendMail(mailOptions);
        console.log(`Correo enviado a ${to} (SMTP)${ccList.length ? ' con CC: ' + ccList.join(', ') : ''}`);
    }
}

/* Funciones para enviar correo especificos */
export const enviarCorreoRegistro = async (CorreoElectronico, token, ccEmail = null) => {
    if (!token) {
        throw new Error('Token es requerido para el pre-registro')
    }

    const urlFormulario = getUrlFrontend(`#/formulario-proveedor/${token}`);
    const urlSegura = escapeHtml(urlFormulario);

    const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">Invitación de Pre-registro como Proveedor</h2>
            
            <p>Estimado(a),</p>
    
            <p>Ha sido invitado(a) a realizar su <strong>pre-registro como proveedor</strong> de PCH San Bartolomé S.A.S E.S.P.</p>
    
            <p style="background-color: #f0f0f0; padding: 15px; border-radius: 5px;">
                Por favor complete el proceso ingresando al siguiente enlace:<br><br>
                <a href="${urlSegura}" 
                style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">
                Completar Pre-registro
                </a>
            </p>
    
            <p><small>${urlSegura}</small></p>
    
            <p>Una vez finalizado, su información será evaluada para continuar con el proceso de vinculación.</p>
    
            <p><strong>Nota:</strong> Este enlace es válido por 15 días. Si presenta inconvenientes, puede responder a este correo.</p>
    
            <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
            <p style="color: #666; font-size: 12px;">
                Cordialmente,<br>
                <strong>PCH San Bartolomé S.A.S E.S.P.</strong><br>
            </p>
            </div>
        `;
    await sendEmail(CorreoElectronico, 'Pre-registro de proveedor', html, null, ccEmail);
};

export const enviarCorreoRevisionEmpresa = async (proveedor) => {
    if (!proveedor || !proveedor.RazonSocial) {
        throw new Error("Proveedor inválido");
    };

    const {
        RazonSocial,
        NIT,
        DV,
        NombreRepresentante,
        CorreoElectronico,
        Telefono,
        Tesoreria_NumeroCuentaBancaria,
        Tesoreria_TipoCuentaBancaria,
        Tesoreria_NombreBanco,
        Tesoreria_CodigoSwift,
        Tesoreria_CodigoABA
    } = proveedor

    const destinatario = process.env.EMAIL_NOTIFICACION_EMPRESA || process.env.EMAIL_USER;
    const urlAprobacion = getUrlFrontend(`aprobacion-pre-registro/${encodeURIComponent(RazonSocial)}`);

    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #d9534f;">⚠️ Nuevo Proveedor Registrado - Revisión Requerida</h2>
            
            <p>Un proveedor ha completado su pre-registro y requiere validación administrativa.</p>
            
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background-color: #f9f9f9;">
            <tr style="background-color: #f0f0f0;">
            <td style="padding: 10px; font-weight: bold; width: 30%; border: 1px solid #ddd;">Razón Social:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(RazonSocial || 'N/A')}</td>
                </tr>
                <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">NIT:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(NIT || 'N/A')}-${escapeHtml(DV || '0')}</td>
                </tr>
                <tr style="background-color: #f0f0f0;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Representante:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(NombreRepresentante || 'N/A')}</td>
                </tr>
                <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Email:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(CorreoElectronico || 'N/A')}</td>
                </tr>
                <tr style="background-color: #f0f0f0;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Teléfono:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(Telefono || 'N/A')}</td>
                </tr>
                <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Banco:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(Tesoreria_NombreBanco || 'N/A')}</td>
                </tr>
                <tr style="background-color: #f0f0f0;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Tipo de cuenta:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(Tesoreria_TipoCuentaBancaria || 'N/A')}</td>
                </tr>
                <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Cuenta bancaria:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(enmascararCuenta(Tesoreria_NumeroCuentaBancaria))}</td>
                </tr>
                ${Tesoreria_CodigoSwift ? `
                <tr style="background-color: #f0f0f0;">
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">SWIFT / BIC:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(Tesoreria_CodigoSwift)}</td>
                </tr>` : ''}
                ${Tesoreria_CodigoABA ? `
                <tr>
                <td style="padding: 10px; font-weight: bold; border: 1px solid #ddd;">Código ABA:</td>
                <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(Tesoreria_CodigoABA)}</td>
                </tr>` : ''}
            </table>
            
            <p style="text-align: center; margin: 20px 0;">
            <a href="${escapeHtml(urlAprobacion)}" 
            style="background-color: #28a745; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
            👉 Ir a Panel de Validación
                </a>
            </p>
    
            <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
            <p style="color: #666; font-size: 12px;">
            Este es un correo automático del sistema de gestión de proveedores.
            </p>
            </div>
            `;
    await sendEmail(destinatario, '[REVISIÓN REQUERIDA] Nuevo pre-registro de proveedor', html);
};

export const enviarCorreoAprobacion = async (proveedor) => {
    if (!proveedor || !proveedor.CorreoElectronico) {
        throw new Error("Proveedor inválido");
    };

    const {
        RazonSocial,
        NIT,
        NombreRepresentante,
        CorreoElectronico,
    } = proveedor

    const ccAprobacion = process.env.EMAIL_APROBACION_CC;

    const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #28a745;">✅ ¡Registro Aprobado!</h2>
        
                <p>Estimado(a) <strong>${escapeHtml(NombreRepresentante || 'Proveedor')}</strong>,</p>
        
                <p>Nos complace informarle que su registro como proveedor de <strong>PCH San Bartolomé S.A.S E.S.P.</strong> ha sido <strong>aprobado exitosamente</strong>.</p>
        
                <div style="background-color: #d4edda; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #28a745;">
                    <strong style="color: #155724;">Datos de su registro:</strong>
                    <ul style="color: #155724; margin: 10px 0;">
                    <li><strong>Razón Social:</strong> ${escapeHtml(RazonSocial || 'N/A')}</li>
                    <li><strong>NIT:</strong> ${escapeHtml(NIT || 'N/A')}</li>
                    <li><strong>Estado:</strong> <span style="background-color: #28a745; color: white; padding: 2px 8px; border-radius: 3px;">Registrado</span></li>
                    </ul>
                </div>
        
                <p>A partir de ahora hace parte de nuestra base de proveedores activos y podrá participar en los procesos de compra.</p>
        
                <p style="color: #666; font-size: 14px;">
                    Si tiene alguna pregunta o necesita actualizar su información, puede responder a este correo o contactar directamente al departamento de proveedores.
                </p>
        
                <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
                <p style="color: #666; font-size: 12px;">
                    Cordialmente,<br>
                    <strong>PCH San Bartolomé S.A.S E.S.P.</strong><br>
                </p>
                </div>
            `;
    await sendEmail(CorreoElectronico, 'Registro aprobado como proveedor', html, null, ccAprobacion);
};

export const enviarCorreoAprobacionActualizacion = async (proveedor) => {
    try {
        const { RazonSocial, NIT, NombreRepresentante, CorreoElectronico } = proveedor;

        const ccAprobacion = process.env.EMAIL_APROBACION_CC;

        const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2 style="color: #28a745;">✅ ¡Actualización Aprobada!</h2>
                    
                    <p>Estimado(a) <strong>${escapeHtml(NombreRepresentante || 'Proveedor')}</strong>,</p>
                    
                    <p>Le informamos que la <strong>actualización de sus datos</strong> como proveedor de <strong>PCH San Bartolomé S.A.S E.S.P.</strong> ha sido <strong>aprobada exitosamente</strong>.</p>
                    
                    <div style="background-color: #d4edda; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #28a745;">
                        <strong style="color: #155724;">Datos actualizados:</strong>
                        <ul style="color: #155724; margin: 10px 0;">
                            <li><strong>Razón Social:</strong> ${escapeHtml(RazonSocial || 'N/A')}</li>
                            <li><strong>NIT:</strong> ${escapeHtml(NIT || 'N/A')}</li>
                            <li><strong>Estado:</strong> <span style="background-color: #28a745; color: white; padding: 2px 8px; border-radius: 3px;">Actualizado</span></li>
                        </ul>
                    </div>
                    
                    <p>Su información ha sido actualizada correctamente y se encuentra vigente.</p>
                    
                    <p style="color: #666; font-size: 14px;">
                        Si tiene alguna pregunta, puede responder a este correo o contactar al departamento de proveedores.
                    </p>
                    
                    <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
                    <p style="color: #666; font-size: 12px;">
                        Cordialmente,<br>
                        <strong>PCH San Bartolomé S.A.S E.S.P.</strong><br>
                    </p>
            </div>
        `;
        await sendEmail(CorreoElectronico, 'Actualización de datos aprobada', html, null, ccAprobacion);
        // console.log('Correo de aprobación de actualización enviado a:', CorreoElectronico)
    } catch (error) {
        console.error('Error al enviar correo de aprobación de actualización:', error.message);
        throw error;
    }
};

export const enviarCorreoRechazar = async (proveedor) => {
    if (!proveedor || !proveedor.CorreoElectronico) {
        throw new Error("Proveedor inválido");
    };

    const {
        RazonSocial,
        NIT,
        NombreRepresentante,
        CorreoElectronico,
        comentarioAprobacion
    } = proveedor

    const comentarioTexto = String(comentarioAprobacion ?? '').trim();
    const bloqueMotivo = comentarioTexto
        ? `
                <div style="background-color: #f8d7da; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #d9534f;">
                    <strong style="color: #721c24;">Motivo del rechazo:</strong>
                    <p style="color: #721c24; margin: 10px 0;">
                    ${escapeHtml(comentarioTexto)}
                    </p>
                </div>
        `
        : '';
    
    const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #d9534f;">⚠️ Pre-registro No Aprobado</h2>
        
                <p>Estimado(a) <strong>${escapeHtml(NombreRepresentante || 'Proveedor')}</strong>,</p>
        
                <p>Le informamos que, tras la revisión de la información suministrada, su <strong>pre-registro como proveedor de PCH San Bartolomé S.A.S E.S.P.</strong> no ha sido aprobado en esta ocasión.</p>
        ${bloqueMotivo}
                <strong>Datos de su pre-registro:</strong>
                <ul style="margin: 10px 0;">
                    <li><strong>Razón Social:</strong> ${escapeHtml(RazonSocial || 'N/A')}</li>
                    <li><strong>NIT:</strong> ${escapeHtml(NIT || 'N/A')}</li>
                    <li><strong>Estado:</strong> <span style="background-color: #d9534f; color: white; padding: 2px 8px; border-radius: 3px;">No Aprobado</span></li>
                </ul>
        
                <p style="margin-top: 20px;">
                    Si requiere mayor información o desea realizar una nueva solicitud con los ajustes correspondientes, puede responder a este correo y nos comunicaremos con usted.
                </p>
        
                <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
                <p style="color: #666; font-size: 12px;">
                    Cordialmente,<br>
                    <strong>PCH San Bartolomé S.A.S E.S.P.</strong><br>
                </p>
                </div>
            `;
    await sendEmail(CorreoElectronico, 'Resultado de pre-registro como proveedor', html);
};

export const enviarCorreoSolicitudCambios = async (proveedor, tokenActualizacion) => {
    if (!proveedor || !proveedor.CorreoElectronico) {
        throw new Error("Proveedor inválido");
    }
    if (!tokenActualizacion) {
        throw new Error("Token de actualización es requerido");
    }

    const {
        RazonSocial,
        NIT,
        NombreRepresentante,
        CorreoElectronico,
        comentarioAprobacion,
        tokenActualizacionExpiracion
    } = proveedor;

    const urlFormulario = getUrlFrontend(`formulario-proveedor/${tokenActualizacion}`);
    const urlSegura = escapeHtml(urlFormulario);

    const fechaExpiracion = tokenActualizacionExpiracion
        ? new Date(tokenActualizacionExpiracion)
        : null;
    const fechaExpiracionTexto = (fechaExpiracion && !Number.isNaN(fechaExpiracion.getTime()))
        ? escapeHtml(fechaExpiracion.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }))
        : '15 días calendario desde el envío';
    
    const comentarioTexto = String(comentarioAprobacion ?? '').trim();
    const bloqueMotivo = comentarioTexto
        ? `
                <div style="background-color: #fff7ed; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #f59e0b;">
                    <strong style="color: #9a3412;">Comentario / motivo de la solicitud de cambios:</strong>
                    <p style="color: #9a3412; margin: 10px 0; white-space: pre-wrap;">
                    ${escapeHtml(comentarioTexto)}
                    </p>
                </div>
        `
        : '';
    
    const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #b45309;">⚠️ Se requieren cambios en su pre-registro</h2>

                <p>Estimado(a) <strong>${escapeHtml(NombreRepresentante || 'Proveedor')}</strong>,</p>

                <p>Le informamos que, tras la revisión de la información suministrada, su <strong>pre-registro como proveedor de PCH San Bartolomé S.A.S E.S.P.</strong> no ha sido aprobado en esta ocasión y se requieren ajustes antes de continuar.</p>
        ${bloqueMotivo}
                <strong>Datos de su pre-registro:</strong>
                <ul style="margin: 10px 0;">
                    <li><strong>Razón Social:</strong> ${escapeHtml(RazonSocial || 'N/A')}</li>
                    <li><strong>NIT:</strong> ${escapeHtml(NIT || 'N/A')}</li>
                    <li><strong>Estado:</strong> <span style="background-color: #f59e0b; color: white; padding: 2px 8px; border-radius: 3px;">Requiere cambios</span></li>
                </ul>

                <p style="background-color: #fff7ed; padding: 15px; border-radius: 5px; border: 1px solid #fdba74;">
                    Para cargar las correcciones, ingrese al siguiente enlace:<br><br>
                    <a href="${urlSegura}"
                    style="background-color: #f59e0b; color: #7c2d12; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">
                    Cargar correcciones
                    </a>
                </p>

                <p><small style="color: #666;">${urlSegura}</small></p>
                <p style="color: #9a3412; font-size: 13px;"><strong>Vigencia del enlace:</strong> hasta ${fechaExpiracionTexto}.</p>

                <p style="margin-top: 20px;">
                    Por favor realice los ajustes indicados y envíe la información actualizada por este enlace.
                </p>

                <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
                <p style="color: #666; font-size: 12px;">
                    Cordialmente,<br>
                    <strong>PCH San Bartolomé S.A.S E.S.P.</strong><br>
                </p>
                </div>
            `;
    await sendEmail(CorreoElectronico, 'Solicitud de cambios en pre-registro de proveedor', html);
};

export const enviarCorreoActualizacion = async (CorreoElectronico, tokenActualizacion) => {
    if (!CorreoElectronico) {
        throw new Error("Email del proveedor requerido");
    }

    if (!tokenActualizacion) {
        throw new Error('Token de actualización es requerido');
    }

    const urlFormulario = getUrlFrontend(`formulario-proveedor/${tokenActualizacion}`);
    const urlSegura = escapeHtml(urlFormulario);
    const html = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #007bff;">📝 Actualización de Información Requerida</h2>
        
                <p>Estimado(a) Proveedor,</p>
        
                <p>Cordialmente le solicitamos que actualice la información de su registro como proveedor de <strong>PCH San Bartolomé S.A.S E.S.P</strong>.</p>
        
                <p style="background-color: #f0f0f0; padding: 15px; border-radius: 5px;">
                    Por favor ingrese al siguiente enlace para actualizar sus datos:<br><br>
                    <a href="${urlSegura}" 
                    style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">
                    Actualizar Información
                    </a>
                </p>
        
                <p><small style="color: #666;">${urlSegura}</small></p>
        
                <p><strong>¿Qué información debe actualizar?</strong></p>
                <ul style="color: #666; line-height: 1.8;">
                    <li>Datos de contacto (teléfono, dirección, si aplica)</li>
                    <li>Información de representantes (si aplica)</li>
                    <li>Documentos requeridos</li>
                    <li>Cualquier otro dato que haya cambiado</li>
                </ul>
        
                <p style="color: #d9534f; font-weight: bold;">
                    ⚠️ Por favor completar esta actualización en los próximos 15 días.
                </p>
        
                <p style="color: #666; font-size: 14px;">
                    Si presenta inconvenientes o tiene preguntas, puede responder a este correo.
                </p>
        
                <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
                <p style="color: #666; font-size: 12px;">
                    Cordialmente,<br>
                    <strong>PCH San Bartolomé S.A.S E.S.P</strong><br>
                </p>
                </div>
            `;
    await sendEmail(CorreoElectronico, 'Solicitud para Actualización de Datos', html);
};

/* Correo de bienvenida: avisa al usuario que su acceso fue creado y lo lleva al login.
No envía la contraseña (seguridad): solo confirma el correo de acceso y el link de entrada
*/
export const enviarCorreoBienvenidaUsuario = async ({ email, nombre, tokenActivacion }) => {
    const url = getUrlFrontend(`activar-cuenta?token=${tokenActivacion}`);
    const nombreCorto = (nombre || '').trim().split(' ')[0];
    const html = `
        <div style="font-family:'Segoe UI',system-ui,Arial,sans-serif; max-width:600px; margin:0 auto; color:#142808;">
            <div style="background-color: #3454D1; padding:26px 30px; border-radius:14px 14px 0 0;">
                <div style="color:#eafbe0; font-size:11px; letter-spacing:2px; font-weight:700;">
                    PCH SAN BARTOLOMÉ S.A.S E.S.P · ACCESO
                </div>
                <div style="color:#fff; font-size:26px; font-weight:800; margin-top:6px;">
                    Tu cuenta está lista, ${escapeHtml(nombreCorto)}.
                </div>
            </div>
            <div style="background:#fff; border:1px solid #DAEAD0; border-top:none; padding:30px; border-radius:0 0 14px 14px;">
                <p>Un administrador creó tu acceso al <strong>Módulo de Proveedores</strong>.
                    Para entrar, define tu contraseña con el botón siguiente (válido 24 horas):
                </p>
                <p style="text-align:center; margin:24px 0;">
                    <a href="${escapeHtml(url)}" style="background:#3454D1; color:#fff; padding:14px 30px; text-decoration:none; border-radius:10px; font-weight:700; display:inline-block;">
                        Crear mi contraseña →
                    </a>
                </p>
                <p style="font-size:12px; color:#142808; opacity:.6;">
                    Si no esperabas esta cuenta, ignora este correo.
                </p>
            </div>
        </div>`;
    await sendEmail(email, 'Activa tu acceso al Módulo de Proveedores', html);
};

export const enviarCorreoResumenActualizacion = async ({ exitos, fallos, total }) => {
    const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER;
    if (!adminEmail) {
        console.error('No se ha configurado un correo de administrador (ADMIN_EMAIL)');
        return;
    }

    const fecha = new Date().toLocaleDateString('es-CO', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">📊 Actualización masiva de proveedores</h2>
            <p>El proceso automático de solicitud de actualización anual ha finalizado.</p>
            <table style="width: 100%; border-collapse: collapse; margin-top: 20px; background-color: #f9f9f9;">
                <tr>
                    <td style="padding: 10px; border: 1px solid #ddd; font-weight: bold;">Total proveedores elegibles</td>
                    <td style="padding: 10px; border: 1px solid #ddd;">${escapeHtml(total)}</td>
                </tr>
                <tr>
                    <td style="padding: 10px; border: 1px solid #ddd; font-weight: bold; color: green;">Enviados con éxito</td>
                    <td style="padding: 10px; border: 1px solid #ddd; color: green;">${escapeHtml(exitos)}</td>
                </tr>
                <tr>
                    <td style="padding: 10px; border: 1px solid #ddd; font-weight: bold; color: red;">Fallos</td>
                    <td style="padding: 10px; border: 1px solid #ddd; color: red;">${escapeHtml(fallos)}</td>
                </tr>
            </table>
            <p style="margin-top: 20px; color: #666;">Este es un mensaje automático. No es necesario responder.</p>
        </div>
    `

    await sendEmail(adminEmail, `Resumen actualización masiva - ${fecha}`, html);
};

export const enviarCorreoPreavisoDebidaDiligencia = async (proveedor) => {
    const correo = proveedor?.CorreoElectronico;
    if (!correo) return;

    const razonSocial = escapeHtml(proveedor?.RazonSocial || 'Proveedor');
    const proxima = proveedor?.proxima_actualizacion ? new Date(proveedor.proxima_actualizacion) : null;
    const fechaProxima = proxima && !Number.isNaN(proxima.getTime())
        ? escapeHtml(proxima.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }))
        : 'No disponible';

    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
            <h2 style="color: #b45309;">⏰ Preaviso de vencimiento de debida diligencia</h2>
            <p>Estimado(a) proveedor <strong>${razonSocial}</strong>,</p>
            <p>
                Le informamos que su debida diligencia está próxima a vencer en <strong>30 días</strong>.
            </p>
            <div style="background: #fff7ed; border: 1px solid #fdba74; padding: 14px; border-radius: 8px;">
                <p style="margin: 0;"><strong>Fecha próxima de actualización:</strong> ${fechaProxima}</p>
            </div>
            <p style="margin-top: 16px;">
                Le recomendamos preparar la información y documentación necesaria para realizar la actualización oportuna cuando reciba la solicitud correspondiente.
            </p>
            <p style="color: #666; font-size: 13px;">
                Este es un mensaje automático. Si tiene dudas, puede responder a este correo.
            </p>
            <hr style="border: none; border-top: 1px solid #ddd; margin: 24px 0;">
            <p style="color: #666; font-size: 12px;"><strong>PCH San Bartolomé S.A.S E.S.P</strong></p>
        </div>
    `;

    await sendEmail(correo, 'Preaviso: su debida diligencia vence en 30 días', html, null, proveedor?.ccEmail || null);
};

export const enviarCorreoVencimientoDebidaDiligencia = async (proveedor) => {
    const correo = proveedor?.CorreoElectronico;
    if (!correo) return;

    const razonSocial = escapeHtml(proveedor?.RazonSocial || 'Proveedor');
    const proxima = proveedor?.proxima_actualizacion ? new Date(proveedor.proxima_actualizacion) : null;
    const fechaProxima = proxima && !Number.isNaN(proxima.getTime())
        ? escapeHtml(proxima.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }))
        : 'No disponible';

    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
            <h2 style="color: #dc2626;">⚠️ Debida diligencia vencida</h2>
            <p>Estimado(a) proveedor <strong>${razonSocial}</strong>,</p>
            <p>
                Su debida diligencia se encuentra <strong>vencida</strong>. Es necesario actualizar su información para mantener su estado al día.
            </p>
            <div style="background: #fef2f2; border: 1px solid #fca5a5; padding: 14px; border-radius: 8px;">
                <p style="margin: 0;"><strong>Fecha de vencimiento (próxima actualización):</strong> ${fechaProxima}</p>
                <p style="margin: 8px 0 0 0;"><strong>Estado:</strong> Vencido</p>
            </div>
            <p style="margin-top: 16px;">
                Por favor atienda la actualización a la mayor brevedad posible o comuníquese con el área correspondiente si requiere apoyo.
            </p>
            <p style="color: #666; font-size: 13px;">
                Este es un recordatorio automático diario mientras la debida diligencia permanezca vencida.
            </p>
            <hr style="border: none; border-top: 1px solid #ddd; margin: 24px 0;">
            <p style="color: #666; font-size: 12px;"><strong>PCH San Bartolomé S.A.S E.S.P</strong></p>
        </div>
    `;

    await sendEmail(correo, 'Alerta: su debida diligencia se encuentra vencida', html, null, proveedor?.ccEmail || null);
};
