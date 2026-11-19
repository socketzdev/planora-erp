// Read-only CircleCI gate for the exact Git commit. No pipeline is triggered.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function validateCircleCiInputs({ token, slug, branch, sha }) {
  if (typeof token !== 'string' || !token.trim() || token !== token.trim())
    throw new Error('Configure CIRCLECI_TOKEN em um ambiente privado')
  if (typeof slug !== 'string' || !/^(gh|github|circleci)\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(slug))
    throw new Error('Configure CIRCLECI_PROJECT_SLUG usando o slug real do projeto')
  if (typeof branch !== 'string' || !/^[A-Za-z0-9._/-]{1,200}$/.test(branch) ||
      branch.split('/').some(x => x === '.' || x === '..'))
    throw new Error('Configure CIRCLECI_BRANCH sem caracteres especiais')
  if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/i.test(sha))
    throw new Error('Forneça o SHA completo exato do commit a validar')
  return { token, slug, branch, sha:sha.toLowerCase() }
}

export async function checkCircleCi(input, fetchImpl = fetch) {
  const {token,slug,branch,sha} = validateCircleCiInputs(input)
  const base = 'https://circleci.com/api/v2'
  const headers = {'Circle-Token':token, 'Accept':'application/json'}
  const request=async url=>{
    const response=await fetchImpl(url,{headers,redirect:'error',signal:AbortSignal.timeout(15000)})
    if (!response.ok) throw new Error('Não foi possível consultar o CircleCI: HTTP ' + response.status)
    const json=await response.json()
    if (!json || !Array.isArray(json.items)) throw new Error('Resposta inesperada do CircleCI')
    return json
  }
  let next=null, found=[]
  for (let attempt=0;attempt<10;attempt++) {
    const url=new URL(base+'/project/'+slug+'/pipeline')
    url.searchParams.set('branch',branch)
    if(next) url.searchParams.set('page-token',next)
    const data=await request(url.toString())
    found.push(...data.items.filter(item=>item?.vcs?.revision?.toLowerCase()===sha))
    if(found.length || !data.next_page_token) break
    next=data.next_page_token
  }
  if(!found.length) throw new Error('Nenhum pipeline encontrado para o SHA exato. CI não confirmado.')
  const latest=found.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0]
  if(typeof latest.id !== 'string') throw new Error('Pipeline CircleCI inválido')
  const workflows=await request(base+'/pipeline/'+encodeURIComponent(latest.id)+'/workflow')
  const workflow=workflows.items.find(x=>x.name==='planora-ci')
  if(!workflow || workflow.status!=='success') throw new Error('O workflow planora-ci não está aprovado neste SHA')
  const jobs=await request(base+'/workflow/'+encodeURIComponent(workflow.id)+'/job')
  const job=jobs.items.find(x=>x.name==='planora-quality')
  if(!job || job.status!=='success') throw new Error('O job planora-quality não está aprovado neste SHA')
  return { verified:true, sha, pipelineId:latest.id, workflowId:workflow.id,
    jobNumber:job.job_number, status:job.status }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  checkCircleCi({token:process.env.CIRCLECI_TOKEN,slug:process.env.CIRCLECI_PROJECT_SLUG,
    branch:process.env.CIRCLECI_BRANCH,sha:process.argv[2]}).then(result=>{
    console.log('CIRCLECI_SHA_VERIFIED',result.sha,'pipeline',result.pipelineId,'job',result.jobNumber)
  }).catch(error=>{
    console.error(error instanceof Error ? error.message : 'Falha na verificação do CircleCI')
    process.exitCode=1
  })
}
