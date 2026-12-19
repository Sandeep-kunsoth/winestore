function sendApiResponse(response, statusCode, { message, data = null, success = statusCode >= 200 && statusCode < 300 }) {
  return response.status(statusCode).json({
    success,
    message,
    data,
  });
}

module.exports = sendApiResponse;
