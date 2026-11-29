import { startServer } from './app.ts'

const server = await startServer()
console.log(`[voidline] server listening on http://localhost:${server.port}`)

const shutdown = async (): Promise<void> => {
  await server.close()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
