import {createInterface,emitKeypressEvents,type Key} from 'node:readline';
import {updateSecretInput} from './secret-input';
import {createLocalProductionAdministrator,validLocalProductionAdminDatabase} from './local-production-admin';

async function hiddenInput(prompt:string):Promise<string>{
  if(!process.stdin.isTTY||!process.stdout.isTTY)
    throw Error('INTERACTIVE_TERMINAL_REQUIRED');
  process.stdout.write(prompt);
  const input=process.stdin,wasRaw=input.isRaw;
  emitKeypressEvents(input);input.setRawMode(true);input.resume();
  return new Promise((resolve,reject)=>{
    let state:{value:string;overflow:number;invalid?:boolean}={value:'',overflow:0,invalid:false};
    const cleanup=()=>{input.off('keypress',onKey);input.setRawMode(wasRaw);input.pause();process.stdout.write('\n');};
    const onKey=(text:string|undefined,key:Key)=>{
      if(key.ctrl&&(key.name==='c'||key.name==='d')){
        cleanup();reject(Error('OPERATION_CANCELLED'));return;
      }
      if(key.name==='return'||key.name==='enter'){
        cleanup();
        if(state.overflow||state.invalid)reject(Error('INVALID_PASSWORD_INPUT'));
        else resolve(state.value);
        return;
      }
      state=updateSecretInput(state,text,key);
    };
    input.on('keypress',onKey);
  });
}
async function main():Promise<void>{
  const url=process.env.MIGRATION_DATABASE_URL??'',mode=process.env.NODE_ENV??'';
  const ack=process.env.PLANORA_LOCALPROD_BOOTSTRAP_ACK??'';
  if(!validLocalProductionAdminDatabase(url,mode,ack))
    throw Error('LOCALPROD_BOOTSTRAP_DENIED');
  if(!process.stdin.isTTY||!process.stdout.isTTY)
    throw Error('INTERACTIVE_TERMINAL_REQUIRED');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  let name:string,email:string;
  try{
    name=await new Promise<string>(ok=>rl.question('Nome do primeiro administrador: ',ok));
    email=await new Promise<string>(ok=>rl.question('E-mail do primeiro administrador: ',ok));
  }finally{rl.close();}
  const password=await hiddenInput('Senha forte (12-128 caracteres, letras e números): ');
  const confirm=await hiddenInput('Confirmar senha: ');
  if(password!==confirm)throw Error('PASSWORD_CONFIRMATION_FAILED');
  await createLocalProductionAdministrator(url,{name,email,password},mode,ack);
  process.stdout.write('Administrador local criado. Faça login por HTTPS e cadastre MFA.\n');
}
void main().catch(error=>{
  // Never print database driver messages or URLs containing credentials.
  process.stderr.write(error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)
    ?error.message+'\n':'LOCALPROD_BOOTSTRAP_FAILED\n');
  process.exitCode=1;
});
