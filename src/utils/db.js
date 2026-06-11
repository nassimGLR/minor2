function isDbUnavailable(error) {
  if (!error) {
    return false;
  }

  const transientCodes = new Set(['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE']);
  if (transientCodes.has(error.code)) {
    return true;
  }

  const message = String(error.message || '');
  if (/ECONNREFUSED|can't connect to mysql|sqlite|database is locked|connection lost|enotfound|etimedout/i.test(message)) {
    return true;
  }

  if (Array.isArray(error.errors)) {
    return error.errors.some((innerError) => isDbUnavailable(innerError));
  }

  return false;
}

module.exports = {
  isDbUnavailable
};
