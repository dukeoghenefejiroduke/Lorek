const express = require('express');
const router = express.Router();
const multer = require('multer');
const { auth } = require('../middleware/auth');
const Vocabulary = require('../models/Vocabulary');
const r2Service = require('../services/r2Service');
const mongoose = require('mongoose');
const { AppError, ValidationError } = require('../middleware/errorHandler');

const ALLOWED_AUDIO_MIME = {
  'audio/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/aac': 'aac',
};

// Configure multer for memory storage (for uploading audio buffers directly to R2)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit for audio
});

/**
 * POST /api/upload/audio
 * Upload audio recording for a vocabulary word to Cloudflare R2 (private pending prefix).
 * Accepts either multipart/form-data (`audio` file) OR JSON (`audioDataUrl` base64 data URI).
 */
router.post('/audio', auth, upload.single('audio'), async (req, res, next) => {
  try {
    const { wordId, languageCode, dialect, permissionToPublish, audioDataUrl } = req.body;
    let audioBuffer = req.file?.buffer || null;
    let mimeType = req.file?.mimetype ? String(req.file.mimetype).toLowerCase() : '';

    if (!audioBuffer && typeof audioDataUrl === 'string' && audioDataUrl.trim()) {
      const match = audioDataUrl.trim().match(/^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
      if (!match) {
        throw new ValidationError('Invalid audioDataUrl. Only base64 data:audio/... recordings are accepted.');
      }
      mimeType = match[1].toLowerCase();
      if (!ALLOWED_AUDIO_MIME[mimeType]) {
        throw new ValidationError(`Unsupported audio format: ${mimeType}`);
      }
      audioBuffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (audioBuffer.length < 16 || audioBuffer.length > 5 * 1024 * 1024) {
        throw new ValidationError('Audio clip must be between 16 bytes and 5MB.');
      }
    }

    if (!audioBuffer) {
      throw new ValidationError('No audio file uploaded');
    }

    if (!wordId || !languageCode) {
      throw new ValidationError('wordId and languageCode are required');
    }

    if (!mongoose.Types.ObjectId.isValid(wordId)) {
      throw new ValidationError('Invalid wordId format');
    }

    const cleanDialect = typeof dialect === 'string' ? dialect.trim() : '';
    if (!cleanDialect) {
      throw new ValidationError('dialect is required (never guessed)');
    }

    const hasPermission = permissionToPublish === true || permissionToPublish === 'true';
    if (!hasPermission) {
      throw new ValidationError('Explicit permissionToPublish confirmation is required');
    }

    const word = await Vocabulary.findById(wordId);
    if (!word) {
      throw new AppError('Vocabulary word not found', 404);
    }

    const timestamp = Date.now();
    const cleanLangCode = String(languageCode).trim().toUpperCase();
    const ext = ALLOWED_AUDIO_MIME[mimeType] || 'm4a';
    const r2Key = `private/pending/${cleanLangCode}/${wordId}-${timestamp}.${ext}`;

    // Upload to private prefix so pending clips are NEVER publicly reachable
    const privateStorageKey = await r2Service.uploadAudio(audioBuffer, r2Key, mimeType || 'audio/m4a', {
      isPrivate: true
    });

    // Capture current approved audio URL BEFORE appending pending contribution (never overwrite live audio!)
    const previousAudioUrl = word.pronunciation?.audio?.verified === true
      ? (word.pronunciation.audio.url || null)
      : null;

    if (!word.contributions) {
      word.contributions = [];
    }

    word.contributions.push({
      user: req.user._id,
      type: 'audio',
      field: 'pronunciation.audio',
      dialect: cleanDialect,
      permissionToPublish: true,
      isPrivate: true,
      oldValue: previousAudioUrl,
      newValue: privateStorageKey,
      status: 'pending',
      createdAt: new Date()
    });

    await word.save();

    res.status(201).json({
      success: true,
      message: 'Audio uploaded privately and submitted for reviewer approval',
      data: {
        wordId: word._id,
        languageCode: cleanLangCode,
        dialect: cleanDialect,
        permissionToPublish: true,
        visibility: 'private',
        status: 'pending'
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
