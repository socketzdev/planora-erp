import { hashPassword, validatePassword, withPasswordSlot } from '../password.mjs'
import { createSession, currentUser } from '../store.mjs'
import { sendViaMeta } from '../whatsapp.mjs'
import {
  listPlatformAdmins,
  grantPlatformAdmin,
  setPlatformAdminRole,
  revokePlatformAdmin,
} from '../platform-team.mjs'
import {
  listPlatformInvitations,
  createPlatformInvitation,
  revokePlatformInvitation,
  previewPlatformInvitation,
  startPlatformInviteOtp,
  invalidatePlatformInviteOtp,
  preflightPlatformInviteOtp,
  acceptPlatformInvitation,
} from '../platform-invitations.mjs'
import { ApiError, respond, setSessionCookie, getSessionCookie, readJson, requireSameOrigin } from '../http.mjs'
import {
  requireUser,
  requireSuperadmin,
  presentUser,
  requireFreshSensitiveUser,
  badInput,
  verifyCurrentPassword,
  requireSensitiveFactor,
} from '../http-session.mjs'

export async function handlePlatformTeamRoutes({ req, res, config, db, path, requestUrl }) {
  // Platform invitation tokens live in the URL fragment and cross the wire only as JSON.
  // Receiving a link alone NEVER grants a Superadmin role.
  if (path === '/api/platform/invitations/preview' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const body=await readJson(req)
    if (Object.keys(body).join(',')!=='token' || typeof body.token!=='string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
    const result=previewPlatformInvitation(db,body.token,config)
    if(result.error) throw new ApiError(404,result.error,'Convite expirado ou indisponível.')
    respond(res,200,result)
    return true
  }
  if (path === '/api/platform/invitations/otp/start' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const body=await readJson(req)
    if(Object.keys(body).join(',')!=='token' || typeof body.token!=='string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
    const issued=startPlatformInviteOtp(db,config,body.token)
    if(issued.error){
      const status=issued.error==='WHATSAPP_UNAVAILABLE' ? 503 :
        issued.error==='TRY_LATER' ? 429 :
        issued.error==='INVITE_LOGIN_REQUIRED'||issued.error==='WHATSAPP_PHONE_IN_USE' ? 409 : 404
      throw new ApiError(status,issued.error,'Não foi possível enviar um código agora.')
    }
    try { await sendViaMeta(config,issued.phone,issued.code) }
    catch {
      invalidatePlatformInviteOtp(db,body.token,issued.digest)
      throw new ApiError(503,'WHATSAPP_DELIVERY_FAILED','Falha ao enviar o código. Tente mais tarde.')
    }
    respond(res,200,{message:'Código de verificação solicitado ao WhatsApp.'})
    return true
  }
  if (path === '/api/platform/invitations/accept' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const body=await readJson(req)
    if(typeof body.token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
      Object.keys(body).some(key=>!['token','password','code'].includes(key))) badInput()
    const preview=previewPlatformInvitation(db,body.token,config)
    if(preview.error) throw new ApiError(404,'INVITE_UNAVAILABLE','Convite expirado ou indisponível.')
    const current=currentUser(db,getSessionCookie(req,config))
    if(preview.invitation.existingAccount){
      // The recipient authenticates as their existing account, not as the inviter.
      if(!current || current.email.toLowerCase()!==preview.invitation.email.toLowerCase())
        throw new ApiError(409,'INVITE_LOGIN_REQUIRED','Entre na conta indicada no convite antes de aceitar.')
      const user=requireUser(db,req,config)
      await verifyCurrentPassword(db,req,body,user,config)
      const fresh=requireFreshSensitiveUser(db,req,config,user)
      requireSensitiveFactor(db,req,fresh,body.code,config)
      requireFreshSensitiveUser(db,req,config,user)
      const accepted=acceptPlatformInvitation(db,body.token,user,null,config)
      if(accepted.error)throw new ApiError(409,accepted.error,'Não foi possível aceitar o convite.')
      const token=createSession(db,accepted.userId)
      setSessionCookie(res,token,config)
      const activated=db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(accepted.userId)
      respond(res,201,{accepted:{role:accepted.role,registered:false},user:presentUser(db,activated,config)})
      return true
    }
    if(current)throw new ApiError(409,'INVITE_EMAIL_MISMATCH','Saia da conta atual para criar a conta convidada.')
    if(!preview.invitation.signupAllowed) throw new ApiError(503,'WHATSAPP_UNAVAILABLE',
      'Verificação independente de telefone indisponível. Não é permitido cadastrar administradores só com um link.')
    if(typeof body.code!=='string' || !/^\d{6}$/.test(body.code))
      throw new ApiError(403,'INVALID_INVITE_OTP','Confirme o código recebido pelo WhatsApp.')
    const otp=preflightPlatformInviteOtp(db,config,body.token,body.code)
    if(otp.error) throw new ApiError(403,otp.error,'Código inválido ou expirado.')
    try { validatePassword(body.password) }
    catch { throw new ApiError(400,'INVALID_PASSWORD','A senha deve ter entre 12 e 128 caracteres.') }
    const hashed=await withPasswordSlot(()=>hashPassword(body.password))
    if(hashed.busy)throw new ApiError(429,'TRY_LATER','Muitas solicitações simultâneas.')
    const accepted=acceptPlatformInvitation(db,body.token,null,hashed.value,config,body.code)
    if(accepted.error){
      const status=accepted.error==='INVALID_INVITE_OTP' || accepted.error==='INVITE_IDENTITY_VERIFICATION_REQUIRED' ? 403 :
        ['INVITE_LOGIN_REQUIRED','INVITE_EMAIL_MISMATCH','WHATSAPP_PHONE_IN_USE'].includes(accepted.error) ? 409 : 404
      throw new ApiError(status,accepted.error,'Não foi possível aceitar o convite.')
    }
    const sessionToken=createSession(db,accepted.userId)
    setSessionCookie(res,sessionToken,config)
    const activated=db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(accepted.userId)
    respond(res,201,{accepted:{role:accepted.role,registered:true},user:presentUser(db,activated,config)})
    return true
  }
  const platformInvitationRoute=/^\/api\/admin\/team\/invitations(?:\/([a-f0-9]{64}))?$/i.exec(path)
  if (platformInvitationRoute && ['GET','POST','DELETE'].includes(req.method)) {
    const user=requireSuperadmin(db,req,config)
    if(user.platform_role!=='owner')throw new ApiError(403,'PLATFORM_TEAM_FORBIDDEN','Somente o proprietário gerencia convites administrativos.')
    const id=platformInvitationRoute[1] ?? null
    if(req.method==='GET' && !id){
      const result=listPlatformInvitations(db,user.id,requestUrl.searchParams,config)
      if(result.error)throw new ApiError(400,result.error,'Filtros de convites inválidos.')
      respond(res,200,result)
      return true
    }
    requireSameOrigin(req, config)
    const body=await readJson(req)
    const keys=Object.keys(body).sort().join(',')
    if(req.method==='POST' && !id){
      if(!['email,password,role','code,email,password,role',
        'email,password,phone,role','code,email,password,phone,role'].includes(keys))badInput()
    }else if(req.method==='DELETE' && id){
      if(!['password','code,password'].includes(keys))badInput()
    }else throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
    await verifyCurrentPassword(db,req,body,user,config)
    const fresh=requireFreshSensitiveUser(db,req,config,user)
    requireSensitiveFactor(db,req,fresh,body.code,config)
    requireFreshSensitiveUser(db,req,config,user)
    const result=req.method==='POST'
      ? createPlatformInvitation(db,user.id,body,config,user.sessionToken)
      : revokePlatformInvitation(db,user.id,id,config,user.sessionToken)
    if(result.error){
      const status=result.error==='UNAUTHENTICATED' ? 401 : result.error==='PLATFORM_TEAM_FORBIDDEN' ? 403 :
        result.error==='INVITE_UNAVAILABLE' ? 404 :
        result.error==='INVITE_LIMIT' ? 429 :
        ['ALREADY_ADMIN','ACCOUNT_INACTIVE','WHATSAPP_PHONE_IN_USE'].includes(result.error) ? 409 :
        result.error==='WHATSAPP_UNAVAILABLE' ? 503 : 400
      const message=result.error==='PHONE_REQUIRED'
        ? 'Para convidar uma conta nova, informe o WhatsApp que será verificado.'
        : result.error==='WHATSAPP_UNAVAILABLE'
          ? 'Configure a integração Meta WhatsApp antes de cadastrar novos administradores.'
          : 'Não foi possível atualizar o convite administrativo.'
      throw new ApiError(status,result.error,message)
    }
    respond(res,req.method==='POST' ? 201 : 200,result)
    return true
  }
  // Platform administration is independent of each company's tenant team.
  const platformTeamRoute = /^\/api\/admin\/team(?:\/([a-f0-9-]{36}))?$/i.exec(path)
  if (platformTeamRoute && ['GET','POST','PATCH','DELETE'].includes(req.method)) {
    const user = requireSuperadmin(db,req,config)
    const targetId = platformTeamRoute[1] ?? null
    if (req.method === 'GET' && !targetId) {
      const result = listPlatformAdmins(db,requestUrl.searchParams)
      if (result.error) throw new ApiError(400,result.error,'Filtros inválidos.')
      respond(res,200,{...result,canManage:user.platform_role==='owner',myRole:user.platform_role})
      return true
    }
    if (user.platform_role !== 'owner')
      throw new ApiError(403,'PLATFORM_TEAM_FORBIDDEN','Somente o proprietário da plataforma gerencia administradores.')
    requireSameOrigin(req, config)
    const body = await readJson(req)
    const keys = Object.keys(body).sort().join(',')
    if (req.method==='POST' && !targetId) {
      if (keys!=='email,password,role' && keys!=='code,email,password,role') badInput()
    } else if (req.method==='PATCH' && targetId) {
      if (keys!=='password,role' && keys!=='code,password,role') badInput()
    } else if (req.method==='DELETE' && targetId) {
      if (keys!=='password' && keys!=='code,password') badInput()
    } else throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
    await verifyCurrentPassword(db,req,body,user,config)
    const fresh = requireFreshSensitiveUser(db,req,config,user)
    requireSensitiveFactor(db,req,fresh,body.code,config)
    requireFreshSensitiveUser(db,req,config,user)
    const result = req.method==='POST' ? grantPlatformAdmin(db,user.id,body.email,body.role,config,user.sessionToken)
      : req.method==='PATCH' ? setPlatformAdminRole(db,user.id,targetId,body.role,config,user.sessionToken)
      : revokePlatformAdmin(db,user.id,targetId,config,user.sessionToken)
    if (result.error) {
      const code = result.error
      const status = code==='UNAUTHENTICATED' ? 401 : code==='PLATFORM_TEAM_FORBIDDEN'||code==='SELF_CHANGE_FORBIDDEN' ? 403 :
        code==='ACCOUNT_NOT_FOUND'||code==='ADMIN_NOT_FOUND' ? 404 :
        code==='ALREADY_ADMIN'||code==='LAST_PLATFORM_OWNER' ? 409 : 400
      throw new ApiError(status,code,
        code==='ACCOUNT_NOT_FOUND' ? 'A conta deve existir e estar ativa antes de receber acesso administrativo.' :
        code==='ALREADY_ADMIN' ? 'Essa conta já é administradora.' :
        code==='LAST_PLATFORM_OWNER' ? 'Mantenha ao menos um proprietário ativo.' :
        'Não foi possível atualizar a equipe administrativa.')
    }
    respond(res,req.method==='POST' ? 201 : 200,result)
    return true
  }
  return false
}
