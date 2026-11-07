const fail = () => { console.error('Informe URLs do banco de teste local planora_test com papéis separados.'); process.exitCode = 1; };
try {
  const runtime = new URL(process.env.TEST_DATABASE_URL || '');
  const migration = new URL(process.env.TEST_MIGRATION_DATABASE_URL || '');
  const control = new URL(process.env.TEST_PLATFORM_CONTROL_DATABASE_URL || '');
  const worker = new URL(process.env.TEST_PROVISION_DATABASE_URL || '');
  const valid = url => ['postgres:', 'postgresql:'].includes(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.pathname === '/planora_test' && !url.search && !url.hash;
  if (!valid(runtime) || !valid(migration) || !valid(control) || !valid(worker) || runtime.hostname !== migration.hostname || runtime.hostname !== control.hostname || runtime.hostname !== worker.hostname || (runtime.port || '5432') !== (migration.port || '5432') || (runtime.port || '5432') !== (control.port || '5432') || (runtime.port || '5432') !== (worker.port || '5432') || runtime.username !== 'planora_runtime' || migration.username !== 'planora_migration' || control.username !== 'planora_control' || worker.username !== 'planora_worker') fail();
} catch { fail(); }
