import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actionTypes,buildPlatformHandoff} from '../src/platform-ai-handoff.mjs';
const job=()=>({tenantId:randomUUID(),companyId:randomUUID(),companyName:'Pizzaria Central',state:'blocked',tenantStatus:'pending'});
const ready=()=>({readOnly:true,readyForManualApproval:true,blockers:[]});
test('plano de ativação só orienta revisão no Superadmin e não executa operação',()=>{
 const target=job();
 const plan=buildPlatformHandoff('platform.company.activate',target,ready());
 assert.equal(plan.version,1);
 assert.equal(plan.status,'reviewable');
 assert.equal(plan.readOnly,true);
 assert.equal(plan.executed,false);
 assert.equal(plan.requiresHumanApproval,true);
 assert.equal(plan.authoritativeSource,'platform_operations');
 assert.equal(plan.destination,`/app/empresas/${target.tenantId}/${target.companyId}`);
 assert.equal(Object.isFrozen(plan),true);
 assert.equal(actionTypes['platform.company.activate'].permission,'platform.companies.activate');
});
test('pré-requisitos e estados inválidos geram plano bloqueado, sem autorização de escrita',()=>{
 const target=job();
 const plan=buildPlatformHandoff('platform.company.activate',target,{
  readOnly:true,readyForManualApproval:false,blockers:['OWNER_NOT_ACCEPTED','ELIGIBLE_CONTRACT_REQUIRED']
 });
 assert.equal(plan.status,'blocked');
 assert.ok(plan.blockers.some(x=>x.includes('Responsável')||x.includes('responsável')));
 assert.ok(plan.blockers.some(x=>x.includes('Contrato')));
 assert.equal(plan.executed,false);
 assert.equal(buildPlatformHandoff('platform.company.activate',{...target,tenantStatus:'active'},ready()).status,'blocked');
});
test('reprocessar job só pode ser proposto para falha de empresa pendente',()=>{
 const target={...job(),state:'failed'};
 const plan=buildPlatformHandoff('platform.provision.retry',target);
 assert.equal(plan.status,'reviewable');
 assert.equal(plan.executed,false);
 assert.equal(buildPlatformHandoff('platform.provision.retry',{...target,state:'completed'}).status,'blocked');
 assert.equal(buildPlatformHandoff('platform.provision.retry',{...target,tenantStatus:'active'}).status,'blocked');
});
test('registro fechado rejeita IDs e capacidades arbitrários inclusive injeção em nome e caminho',()=>{
 const target=job();
 for(const action of ['delete_company','platform.payment.charge','platform.company.activate<script>']){
  assert.throws(()=>buildPlatformHandoff(action,target,ready()),/INVALID_ACTION_TARGET/);
 }
 for(const bad of [
  {...target,tenantId:'../admin'},
  {...target,companyId:'/etc/passwd'},
  {...target,companyId:'123'},
  {...target,companyName:''},
  {...target,state:'execute'},
  {...target,tenantStatus:'pending'.repeat(30)}
 ]){
  assert.throws(()=>buildPlatformHandoff('platform.company.activate',bad,ready()),/INVALID_ACTION_TARGET/);
 }
 assert.throws(()=>buildPlatformHandoff('platform.company.activate',target,
   {readOnly:false,readyForManualApproval:true,blockers:[]}),/INVALID_READINESS/);
 assert.throws(()=>buildPlatformHandoff('platform.company.activate',target,
   {readOnly:true,readyForManualApproval:false,blockers:['a',42]}),/INVALID_READINESS/);
});
