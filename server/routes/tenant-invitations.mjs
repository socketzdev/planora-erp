import { hashPassword, validatePassword, withPasswordSlot } from '../password.mjs'
import { currentUser } from '../store.mjs'
import { whatsappEnabled, sendViaMeta } from '../whatsapp.mjs'
import {
  invitationDetails,
  acceptInvitation,
  startOwnerEnrollment,
  invalidateOwnerEnrollment,
  preflightOwnerEnrollment,
} from '../team.mjs'
import { ApiError, respond, getSessionCookie, readJson, requireSameOrigin } from '../http.mjs'
import { badInput } from '../http-session.mjs'

export async function handleTenantInvitationRoutes({ req, res, config, db, path }) {
  // Keep invitation bearer tokens out of HTTP request targets and reverse-proxy logs.
  // The browser fragment is never transmitted with the page request; preview uses JSON.
  if (path === '/api/team/invitations/preview' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const body = await readJson(req)
    if (Object.keys(body).length !== 1 || typeof body.token !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
    const invitation = invitationDetails(db, body.token)
    if (!invitation) throw new ApiError(404, 'INVITE_UNAVAILABLE', 'Convite inválido ou expirado.')
    respond(res, 200, { invitation: { ...invitation,
      requiresWhatsappVerification: config.mode === 'production' && invitation.requiresWhatsappVerification,
      selfRegistrationAllowed: config.mode !== 'production' ||
        (invitation.role === 'owner' && invitation.requiresWhatsappVerification && whatsappEnabled(config))
    } })
    return true
  }
  if (path === '/api/team/invitations/otp/start' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const body = await readJson(req)
    if (Object.keys(body).length!==1 || typeof body.token!=='string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
    const issue = startOwnerEnrollment(db,config,body.token)
    if (issue.error) {
      const status = issue.error==='WHATSAPP_UNAVAILABLE' ? 503 : issue.error==='TRY_LATER' ? 429 :
        ['INVITE_LOGIN_REQUIRED','WHATSAPP_PHONE_IN_USE'].includes(issue.error) ? 409 : 404
      throw new ApiError(status,issue.error,'Não foi possível enviar o código agora.')
    }
    try { await sendViaMeta(config,issue.phone,issue.code) }
    catch {
      invalidateOwnerEnrollment(db,body.token,issue.hash)
      throw new ApiError(503,'WHATSAPP_DELIVERY_FAILED','Não foi possível enviar o código. Tente novamente mais tarde.')
    }
    respond(res,200,{message:'Código de verificação enviado.'})
    return true
  }
  if (path === '/api/team/invitations/accept' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const body = await readJson(req)
    if (typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
      !Object.keys(body).every(key => ['token','password','code'].includes(key))) badInput()
    const current = currentUser(db, getSessionCookie(req,config))
    if (current) current.sessionToken = getSessionCookie(req,config)
    // Existing accounts must authenticate first. No account takeovers via invite links.
    const preview = invitationDetails(db,body.token)
    if (!preview) throw new ApiError(404,'INVITE_UNAVAILABLE','Convite inválido ou expirado.')
    if (!current && db.prepare('SELECT 1 FROM users WHERE email=?').get(preview.email)) {
      throw new ApiError(409,'INVITE_LOGIN_REQUIRED','Entre na conta existente antes de aceitar.')
    }
    // Invite possession does not prove control of the recipient e-mail.
    // Until verification exists, production only admits pre-created accounts.
    if (!current && config.mode === 'production' &&
      !(preview.role === 'owner' && preview.requiresWhatsappVerification && whatsappEnabled(config))) {
      throw new ApiError(403, 'INVITE_IDENTITY_VERIFICATION_REQUIRED',
        'Cadastro indisponível sem verificação independente da identidade.')
    }
    if (current && body.code !== undefined) badInput()
    if (!current && config.mode==='production' && (typeof body.code!=='string' || !/^\d{6}$/.test(body.code)))
      throw new ApiError(403,'INVALID_OWNER_OTP','Confirme o código de seis dígitos enviado pelo WhatsApp.')
    let passwordHash = null
    if (!current) {
      try { validatePassword(body.password) }
      catch { throw new ApiError(400,'INVALID_PASSWORD','Defina uma senha entre 12 e 128 caracteres.') }
      if (config.mode === 'production') {
        const check = preflightOwnerEnrollment(db,config,body.token,body.code)
        if (check.error) throw new ApiError(403,'INVALID_OWNER_OTP','Confirme o código de seis dígitos enviado pelo WhatsApp.')
      }
      const hashResult = await withPasswordSlot(() => hashPassword(body.password))
      if (hashResult.busy) throw new ApiError(429,'TRY_LATER','Muitas solicitações. Tente novamente.')
      passwordHash = hashResult.value
    } else if (body.password !== undefined) badInput()
    const result = acceptInvitation(db,body.token,current,passwordHash,{config,code:body.code})
    if (result.error) {
      const status = ['INVALID_OWNER_OTP','INVITE_IDENTITY_VERIFICATION_REQUIRED'].includes(result.error) ? 403 :
        result.error==='WHATSAPP_PHONE_IN_USE' || result.error==='LICENSE_USER_LIMIT' ? 409 : result.error==='INVITE_EMAIL_MISMATCH' || result.error==='ALREADY_MEMBER' ||
        result.error==='INVITE_LOGIN_REQUIRED' ? 409 : result.error==='UNAUTHENTICATED' ? 401 :
        result.error==='INVITE_PASSWORD_REQUIRED' ? 400 : 404
      throw new ApiError(status,result.error,result.error==='LICENSE_USER_LIMIT' ? 'O plano desta empresa atingiu o limite de usuários.' : 'Não foi possível aceitar o convite.')
    }
    respond(res,201,{ membership:result })
    return true
  }
  return false
}
