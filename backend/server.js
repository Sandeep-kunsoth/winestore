const { createServer } = require('node:http');
const { promisify } = require('node:util');
const { loadEnvironment, validateRuntime } = require('./config/environment');

function startServer(database, { host, port, proxyHops, options }) {
  const { assertTokenConfiguration } = require('./utils/generateToken');
  assertTokenConfiguration();
  const app = require('./app');
  const { connectDatabase, disconnectDatabase, requireReadiness } = require('./config/db');
  const { startStockAlertJob } = require('./jobs/stockAlertJob');
  app.set('trust proxy', proxyHops || false);
  requireReadiness();

  const server = createServer(app);
  const databaseStartup = new AbortController();
  let databaseConnection;
  let stopStockAlertJob;

  async function shutdown(reason, exitCode = 0) {
    if (databaseStartup.signal.aborted) {
      return;
    }

    databaseStartup.abort();
    process.exitCode = exitCode;
    console.info(`Shutting down (${reason}).`);

    const deadline = setTimeout(() => {
      console.error('Graceful shutdown timed out.');
      process.exit(1);
    }, 10_000).unref();

    try {
      const closeHttp = promisify(server.close).bind(server);
      await Promise.all([server.listening ? closeHttp() : undefined, databaseConnection]);
      await stopStockAlertJob?.();
      await disconnectDatabase();
    } catch (error) {
      console.error('Shutdown failed:', error.name);
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
  }

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => void shutdown(signal));
  }

  server.on('error', (error) => {
    console.error('HTTP server error:', error.message);
    void shutdown('HTTP server error', 1);
  });

  server.listen(port, host, () => {
    console.info(`Winestore API listening at http://${host}:${port}.`);
    databaseConnection = connectDatabase(database, databaseStartup.signal, options).then(() => {
      if (!databaseStartup.signal.aborted) stopStockAlertJob = startStockAlertJob();
    }).catch((error) => {
      console.error('MongoDB startup error:', error.name);
      void shutdown('MongoDB startup error', 1);
    });
  });
}

try {
  const database = loadEnvironment();
  startServer(database, validateRuntime(process.env, database));
} catch (error) {
  console.error('Startup failed:', error.message);
  process.exitCode = 1;
}
