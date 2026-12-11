const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { registrationInputSchema, formatZodError } = require('../middleware/validate');
const { createRegistration } = require('../services/registration.service');
const { AppError } = require('../middleware/errorHandler');

const router = express.Router();

const uploadDir = path.resolve(__dirname, '../../uploads/photos');
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || '.jpg';
    const randomName = `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${ext}`;
    cb(null, randomName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max per Google Form spec
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new AppError('Only JPG, PNG, or WEBP image files up to 10 MB are allowed.', 400));
    }
    cb(null, true);
  },
});

function parseEventsField(rawEvents) {
  if (Array.isArray(rawEvents)) {
    return rawEvents.map((e) => String(e).trim()).filter(Boolean);
  }
  if (typeof rawEvents === 'string') {
    const trimmed = rawEvents.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((e) => String(e).trim()).filter(Boolean);
        }
      } catch (_) {
        // Fall through to comma-separated handling
      }
    }
    return trimmed
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
  }
  return [];
}

router.post('/', upload.single('photo'), async (req, res, next) => {
  let uploadedFilePath = req.file ? req.file.path : null;
  try {
    const normalizedBody = {
      ...req.body,
      events: parseEventsField(req.body?.events),
    };

    const parsed = registrationInputSchema.safeParse(normalizedBody);
    if (!parsed.success) {
      if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
        fs.unlinkSync(uploadedFilePath);
      }
      return res.status(400).json({
        error: 'Please check the highlighted form fields.',
        details: formatZodError(parsed.error),
      });
    }

    const publicPhotoPath = req.file ? `/uploads/photos/${req.file.filename}` : null;
    const created = await createRegistration(parsed.data, publicPhotoPath);

    return res.status(201).json(created);
  } catch (err) {
    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      try {
        fs.unlinkSync(uploadedFilePath);
      } catch (_) {
        // Ignore cleanup failure
      }
    }
    next(err);
  }
});

module.exports = router;
