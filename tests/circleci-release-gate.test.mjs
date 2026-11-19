import test from 'node:test'
import assert from 'node:assert/strict'
import { checkCircleCi, validateCircleCiInputs } from '../scripts/check-circleci.mjs'

const sha='a'.repeat(40)
const input={token:'private-api-token-not-for-logs',slug:'gh/socketzdev/planora-erp',
  branch:'feat/team-and-workspace-foundation-v6-20261117',sha}
function mock(status='success',revision=sha) {
  const urls=[]
  const fetchImpl=async(url,options)=>{
    urls.push({url,options})
    const items=url.includes('/pipeline?')
      ? [{id:'pipe-1',created_at:'2026-11-19T12:00:00Z',vcs:{revision}}]
      : url.endsWith('/pipeline/pipe-1/workflow')
      ? [{id:'workflow-1',name:'planora-ci',status}]
      : [{name:'planora-quality',status,job_number:123}]
    return new Response(JSON.stringify({items,next_page_token:null}),{status:200,headers:{'content-type':'application/json'}})
  }
  return {urls,fetchImpl}
}

test('CI gate verifies the exact SHA plus both workflow and job success',async()=>{
  const {urls,fetchImpl}=mock()
  const result=await checkCircleCi(input,fetchImpl)
  assert.equal(result.verified,true)
  assert.equal(result.sha,sha)
  assert.equal(result.jobNumber,123)
  assert.equal(urls.length,3)
  assert.ok(urls.every(x=>x.options.headers['Circle-Token']===input.token))
  assert.ok(urls.every(x=>x.options.redirect==='error'))
})

test('CI gate does not accept green pipelines from an older SHA',async()=>{
  const {fetchImpl}=mock('success','b'.repeat(40))
  await assert.rejects(checkCircleCi(input,fetchImpl),/SHA exato/)
})

test('CI gate fails closed on failing or missing workflows and invalid configuration',async()=>{
  const {fetchImpl}=mock('failed')
  await assert.rejects(checkCircleCi(input,fetchImpl),/não está aprovado/)
  for(const change of [
    {token:''},{slug:''},{slug:'gh/other/../../repo'},{sha:'123'},
    {branch:'feat/../../main'}]) assert.throws(()=>validateCircleCiInputs({...input,...change}))
})
