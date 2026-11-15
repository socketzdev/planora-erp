import { createApiServer } from './app.mjs'
import { loadLocalEnv, readConfig } from './config.mjs'
import { openDatabase } from './db.mjs'
import { pruneOldData } from './store.mjs'

loadLocalEnv()
const config = readConfig()
const db = openDatabase(config.databasePath)
pruneOldData(db)
const server = createApiServer({ config, db })
server.listen(config.port, config.host, () => {
  console.log(`Planora authentication API running at http://${config.host}:${config.port}`)
})

function stop() {
  server.close(() => { db.close(); process.exit(0) })
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
