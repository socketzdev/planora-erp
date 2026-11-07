import { createInterface } from 'node:readline/promises';
import { emitKeypressEvents, type Key } from 'node:readline';
import { updateSecretInput } from './secret-input';
import { createLocalAdministrator, validLocalAdministratorDatabase } from './local-admin';

async function hiddenInput(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Use um terminal interativo para informar a senha.');
  process.stdout.write(prompt);
  const input = process.stdin;
  const wasRaw = input.isRaw;
  emitKeypressEvents(input); input.setRawMode(true); input.resume();
  return new Promise((resolve, reject) => {
    let state: { value: string; overflow: number; invalid?: boolean } = { value: '', overflow: 0, invalid: false };
    const cleanup = () => { input.off('keypress', handle); input.setRawMode(wasRaw); input.pause(); process.stdout.write('\n'); };
    const handle = (text: string | undefined, key: Key) => {
      if (key.ctrl && (key.name === 'c' || key.name === 'd')) { cleanup(); reject(new Error('Operação cancelada.')); return; }
      if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        if (state.overflow) reject(new Error('A senha ultrapassa 128 caracteres. Nenhuma conta foi criada.'));
        else if (state.invalid) reject(new Error('A senha contém uma sequência de caracteres não suportada. Nenhuma conta foi criada.'));
        else resolve(state.value);
        return;
      }
      state = updateSecretInput(state, text, key);
    };
    input.on('keypress', handle);
  });
}
async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL ?? '';
  const mode = process.env.NODE_ENV ?? '';
  if (mode !== 'development' || !validLocalAdministratorDatabase(url, mode)) throw new Error('Use o banco local planora_dev e a credencial planora_migration; este comando não funciona em produção.');
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Use um terminal interativo para criar o administrador local.');
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  let name: string; let email: string;
  try { name = await readline.question('Nome: '); email = await readline.question('E-mail: '); }
  finally { readline.close(); }
  const password = await hiddenInput('Senha (12 a 128 caracteres, com letras e números): ');
  const confirmation = await hiddenInput('Confirme a senha: ');
  if (password !== confirmation) throw new Error('As senhas não coincidem. Nenhuma conta foi criada.');
  await createLocalAdministrator(url, { name, email, password }, mode);
  console.log('Administrador local criado. Entre no Planora e configure a verificação em duas etapas.');
}
main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : 'Não foi possível criar o administrador local.'); process.exitCode = 1; });
