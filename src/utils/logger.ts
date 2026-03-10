type LogData = Record<string, unknown>;

function formatLog(level: string, message: string, data?: LogData): string {
  return JSON.stringify({ level, message, timestamp: new Date().toISOString(), ...data });
}

const logger = {
  info: (message: string, data?: LogData) =>
    console.log(formatLog('INFO', message, data)),

  warn: (message: string, data?: LogData) =>
    console.warn(formatLog('WARN', message, data)),

  error: (message: string, err?: unknown, data?: LogData) =>
    console.error(
      formatLog('ERROR', message, {
        ...data,
        error:
          err instanceof Error
            ? { name: err.name, message: err.message, stack: err.stack }
            : err,
      }),
    ),
};

export default logger;
