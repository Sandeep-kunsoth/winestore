const { v2 } = require('cloudinary');
const { cloudinaryConfiguration } = require('./environment');

function cloudinaryClient(environment = process.env) {
  const config = cloudinaryConfiguration(environment);
  return {
    cloud: config.cloud_name,
    upload(buffer, publicId, format) {
      return new Promise((resolve, reject) => {
        const stream = v2.uploader.upload_stream({
          ...config, resource_type: 'image', type: 'upload', public_id: publicId,
          overwrite: false, format, timeout: 25_000,
        }, (error, result) => error ? reject(error) : resolve(result));
        stream.once('error', reject);
        stream.end(buffer);
      });
    },
    destroy(publicId) {
      return v2.uploader.destroy(publicId, { ...config, resource_type: 'image', type: 'upload', invalidate: true, timeout: 25_000 });
    },
    async lookup(publicId) {
      try {
        return await v2.api.resource(publicId, { ...config, resource_type: 'image', type: 'upload', timeout: 15_000 });
      } catch (error) {
        if (error.http_code === 404) return null;
        throw error;
      }
    },
  };
}

module.exports = cloudinaryClient;

