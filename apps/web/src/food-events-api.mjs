export const foodEventUrl=(company,branchId)=>
 '/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+
 '/companies/'+encodeURIComponent(company.id)+
 '/branches/'+encodeURIComponent(branchId)+'/food/events';
export function foodEventCursor(value){
 if(typeof value!=='string'||!/^(?:0|[1-9][0-9]{0,18})$/.test(value))return null;
 try{return BigInt(value)<=9223372036854775807n?value:null;}catch{return null;}
}
export const foodReconnectDelay=(attempt,jitter=0)=>{
 const base=Math.min(30000,1500*2**Math.min(5,Math.max(0,attempt)));
 return Math.round(base+Math.max(0,Math.min(1,jitter))*base*.4);
};
