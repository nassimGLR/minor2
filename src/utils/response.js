function jsonResponse(res, data, statusCode = 200) {
  return res.status(statusCode).json(data);
}

function notAllowed(res, message = 'Method not allowed') {
  return jsonResponse(res, { success: false, message }, 405);
}

module.exports = {
  jsonResponse,
  notAllowed
};
