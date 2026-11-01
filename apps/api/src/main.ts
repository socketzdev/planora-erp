import 'reflect-metadata';
import { Controller, Get, Injectable, Module, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';

@Injectable()
class DatabaseService implements OnApplicationShutdown {
  private readonly pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 });
  private readonly db = drizzle(this.pool);
  async check(): Promise<void> { await this.db.execute(sql`SELECT 1`); }
  async onApplicationShutdown(): Promise<void> { await this.pool.end(); }
}
@Controller()
class HealthController {
  constructor(private readonly database: DatabaseService) {}
  @Get('health')
  health(): { status: string } { return { status: 'ok' }; }
  @Get('ready')
  async ready(): Promise<{ status: string }> {
    try { await this.database.check(); return { status: 'ok' }; }
    catch { throw new ServiceUnavailableException('Banco de dados indisponível.'); }
  }
}
@Module({ controllers: [HealthController], providers: [DatabaseService] })
class AppModule {}

async function bootstrap(): Promise<void> {
  const rawPort = process.env.PORT;
  const port = Number(rawPort);
  if (!rawPort || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT deve ser um número inteiro entre 1 e 65535.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL é obrigatória.');
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(port, '127.0.0.1');
}
bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar API');
  process.exitCode = 1;
});
