const express = require('express');
const router = express.Router();
const multer = require('multer');
const { auth } = require('../middleware/auth');
const Vocabulary = require('../models/Vocabulary');
const r2Service = require('../services/r2Service');
const { AppError, ValidationError } = require('../middleware/errorHandler');

// Configure multer for memory storage (for uploading audio buffers directly to R2)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit for audio
});

/**
 * POST /api/upload/audio
 * Upload audio recording for a vocabulary word to Cloudflare R2
 * Body: wordId, languageCode
 * File: audio (multipart/form-data)
 */
router.post('/audio', auth, upload.single('audio'), async (req, res, next) => {
  try {
    const { wordId, languageCode } = req.body;
    const file = req.file;

    if (!file) {
      throw new ValidationError('No audio file uploaded');
    }

    if (!wordId || !languageCode) {
      throw new ValidationError('wordId and languageCode are required');
    }

    const word = await Vocabulary.findById(wordId);
    if (!word) {
      throw new AppError('Vocabulary word not found', 404);
    }

    const timestamp = Date.now();
    const cleanLangCode = languageCode.toUpperCase();
    const r2Key = `audio/${cleanLangCode}/${wordId}-${timestamp}.m4a`;

    // Upload to Cloudflare R2
    const audioUrl = await r2Service.uploadAudio(file.buffer, r2Key, file.mimetype || 'audio/m4a');

    // Update vocabulary: push to contributions and ensure pronunciation.audio.verified = false
    if (!word.pronunciation) {
      word.pronunciation = {};
    }

    // Do NOT set verified = true on upload
    word.pronunciation.audio = {
      ...(word.pronunciation.audio || {}),
      url: audioUrl,
      verified: false,
      recordedBy: req.user._id,
      recordedAt: new Date()
    };

    // Add to contributions array
    if (!word.contributions) {
      word.contributions = [];
    }

    word.contributions.push({
      user: req.user._id,
      type: 'audio',
      field: 'pronunciation.audio',
      oldValue: word.pronunciation.audio?.url || null,
      newValue: audioUrl,
      status: 'pending',
      createdAt: new Date()
    });

    await word.save();

    res.json({
      success: true,
      message: 'Audio uploaded successfully and submitted for review',
      data: {
        audioUrl,
        wordId: word._id,
        status: 'pending'
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
