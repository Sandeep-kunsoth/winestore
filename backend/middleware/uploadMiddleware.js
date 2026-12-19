const multer = require('multer');
const ApiError = require('../utils/apiError');
const { IMAGE_FORMATS, PRODUCT_IMAGE_LIMIT, PRODUCT_IMAGE_MAX_BYTES } = require('../utils/constants');

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { files: PRODUCT_IMAGE_LIMIT, fileSize: PRODUCT_IMAGE_MAX_BYTES + 1, fields: 20, fieldSize: 64 * 1024, parts: 26 },
  fileFilter(_request, file, callback) {
    if (!Object.hasOwn(IMAGE_FORMATS, file.mimetype)) {
      return callback(new ApiError(400, 'Upload JPEG, PNG or WebP images.'));
    }
    return callback(null, true);
  },
});

function uploadMiddleware(parse, invalidMessage) {
  return (request, response, next) => {
    if (!request.is('multipart/form-data')) return next();
    parse(request, response, (error) => {
      if (!error) return next();
      if (error instanceof ApiError) return next(error);
      if (error.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, 'Each image must be 5 MB or smaller.'));
      return next(new ApiError(400, invalidMessage));
    });
  };
}

module.exports = uploadMiddleware(parser.array('images', PRODUCT_IMAGE_LIMIT), 'Invalid image upload. Send up to five files under the images field.');
module.exports.banner = uploadMiddleware(parser.array('image', 1), 'Invalid image upload. Send one file under the image field.');
