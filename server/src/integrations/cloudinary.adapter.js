const path = require('path');
const fs = require('fs');
const cloudinary = require('cloudinary').v2;
const env = require('../config/env');

const LOCAL_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(LOCAL_UPLOAD_DIR)) {
  fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
}

if (env.cloudinary.isConfigured) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
  });
}

async function uploadImage(filePath, folder = 'velora/properties') {
  if (env.cloudinary.isConfigured) {
    const result = await cloudinary.uploader.upload(filePath, {
      folder,
      resource_type: 'image',
    });
    return {
      url: result.secure_url,
      provider: 'CLOUDINARY',
      publicId: result.public_id,
    };
  }

  const filename = path.basename(filePath);
  return {
    url: `/uploads/${filename}`,
    provider: 'LOCAL_DISK',
    publicId: filename,
  };
}

module.exports = {
  uploadImage,
  LOCAL_UPLOAD_DIR,
};
