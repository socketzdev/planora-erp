import { createApiServer } from './app.mjs'
import { loadLocalEnv, readConfig } from './config.mjs'
import { openDatabase } from './db.mjs'
import { pruneOldData } from './store.mjs'
import { createLogger } from './observability.mjs'

const logger = createLogger()
loadLocalEnv()
const config = readConfig()
const db = openDatabase(config.databasePath)
pruneOldData(db)
const server = createApiServer({ config, db })
server.listen(config.port, config.host, () => {
  logger.info('server_listening', { host: config.host, port: config.port, mode: config.mode })
})

function stop() {
  server.close(() => { db.close(); process.exit(0) })
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
