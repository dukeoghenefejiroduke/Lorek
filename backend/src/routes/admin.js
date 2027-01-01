const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Lesson = require('../models/Lesson');
const Vocabulary = require('../models/Vocabulary');
const KnowledgeBase = require('../models/KnowledgeBase');
const Contribution = require('../models/Contribution');
const Review = require('../models/Review');
const Progress = require('../models/Progress');
const { auth } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const { intensiveLimiter } = require('../middleware/rateLimit');
const r2Service = require('../services/r2Service');
const { AppError } = require('../middleware/errorHandler');
const { logger } = require('../config/logger');

// All admin/moderation routes require authentication and at least reviewer/moderator/admin role
router.use(intensiveLimiter);
router.use(auth);
router.use(authorize('admin', 'reviewer', 'moderator'));

// ============================================================================
// DASHBOARD STATISTICS
// ============================================================================

router.get('/dashboard', async (req, res, next) => {
  try {
    const [
      totalUsers,
      totalLessons,
      totalVocabulary,
      totalCompletions,
      recentUsers,
      recentLessons,
      usersByStatus,
      lessonsByLevel
    ] = await Promise.all([
      User.countDocuments(),
      Lesson.countDocuments(),
      Vocabulary.countDocuments(),
      Progress.countDocuments({ completed: true }),
      User.find().sort({ createdAt: -1 }).limit(5).select('username email createdAt status'),
      Lesson.find().sort({ createdAt: -1 }).limit(5).select('title.english level status'),
      User.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Lesson.aggregate([
        { $group: { _id: '$level', count: { $sum: 1 } } }
      ])
    ]);

    res.json({
      success: true,
      data: {
        overview: {
          totalUsers,
          totalLessons,
          totalVocabulary,
          totalCompletions,
        },
        recent: {
          users: recentUsers,
          lessons: recentLessons,
        },
        charts: {
          usersByStatus,
          lessonsByLevel,
        },
      },
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    next(err);
  }
});

// ============================================================================
// USER MANAGEMENT
// ============================================================================

// Get all users with pagination
router.get('/users', authorize('admin'), async (req, res, next) => {
  try {
    const { page = 1, limit = 20, search, status, role } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const query = {};
    if (status) query.status = status;
    if (role) query.role = role;
    if (search) {
      query.$or = [
        { username: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .select('-password -security.refreshToken -security.apiKeys.key')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit)),
      User.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: users,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalItems: total,
        itemsPerPage: parseInt(limit),
      },
    });
  } catch (err) {
    console.error('Get users error:', err);
    next(err);
  }
});

// Get single user
router.get('/users/:id', authorize('admin'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password -security.refreshToken -security.apiKeys.key')
      .populate('progress.completedLessons.lessonId', 'title.english level');

    if (!user) {
      return next(new AppError('User not found', 404));
    }

    // Get user's progress stats
    const progress = await Progress.find({ user: user._id })
      .populate('lesson', 'title.english level category');

    res.json({
      success: true,
      data: {
        user,
        progress,
        stats: {
          totalLessonsCompleted: progress.filter(p => p.completed).length,
          averageScore: progress.reduce((sum, p) => sum + (p.score || 0), 0) / (progress.length || 1),
          totalTimeSpent: progress.reduce((sum, p) => sum + (p.timeSpent || 0), 0),
        },
      },
    });
  } catch (err) {
    console.error('Get user error:', err);
    next(err);
  }
});

// Update user
router.put('/users/:id', authorize('admin'), async (req, res, next) => {
  try {
    const updates = req.body;
    const allowedUpdates = ['username', 'email', 'role', 'status', 'profile', 'preferences'];
    
    // Filter out disallowed updates
    const filteredUpdates = {};
    Object.keys(updates).forEach(key => {
      if (allowedUpdates.includes(key)) {
        filteredUpdates[key] = updates[key];
      }
    });

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: filteredUpdates },
      { new: true, runValidators: true }
    ).select('-password -security.refreshToken -security.apiKeys.key');

    if (!user) {
      return next(new AppError('User not found', 404));
    }

    res.json({
      success: true,
      data: user,
      message: 'User updated successfully',
    });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// Delete user (soft delete)
router.delete('/users/:id', authorize('admin'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return next(new AppError('User not found', 404));
    }

    user.status = 'deleted';
    user.deletedAt = new Date();
    await user.save();

    res.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (err) {
    console.error('Delete user error:', err);
    next(err);
  }
});

// ============================================================================
// CONTENT ARCHITECT (Dynamic Hierarchy)
// ============================================================================

const Course = require('../models/Course');
const Section = require('../models/Section');
const Unit = require('../models/Unit');
// Note: Lesson, Vocabulary already declared at top of file.

// Content Packs
router.post('/content/import-pack', async (req, res, next) => {
  try {
    const pack = req.body;
    if (!pack.pack_id || !pack.lessons || !pack.exercises) {
      return res.status(400).json({ success: false, message: 'Invalid pack format' });
    }
    
    // Import logic
    for (const lessonData of pack.lessons) {
        await Lesson.create({ ...lessonData, language_id: pack.language_id });
    }
    
    res.status(201).json({ success: true, message: 'Pack imported successfully' });
  } catch (err) { next(err); }
});

// Courses
router.post('/content/courses', async (req, res, next) => {
  try {
    const course = await Course.create(req.body);
    res.status(201).json({ success: true, data: course });
  } catch (err) { next(err); }
});

// Sections
router.post('/content/sections', async (req, res, next) => {
  try {
    const section = await Section.create(req.body);
    // Add to course
    await Course.findByIdAndUpdate(req.body.courseId, { $push: { sections: section._id } });
    res.status(201).json({ success: true, data: section });
  } catch (err) { next(err); }
});

// Units
router.post('/content/units', async (req, res, next) => {
  try {
    const unit = await Unit.create(req.body);
    // Add to section
    await Section.findByIdAndUpdate(req.body.sectionId, { $push: { units: unit._id } });
    res.status(201).json({ success: true, data: unit });
  } catch (err) { next(err); }
});

// Get content statistics
router.get('/content/stats', async (req, res, next) => {
  try {
    const [vocabByCategory, vocabByDifficulty, lessonsByLevel, lessonsByStatus] = await Promise.all([
      Vocabulary.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
      Vocabulary.aggregate([{ $group: { _id: '$difficulty', count: { $sum: 1 } } }]),
      Lesson.aggregate([{ $group: { _id: '$level', count: { $sum: 1 } } }]),
      Lesson.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    res.json({
      success: true,
      data: {
        vocabulary: {
          byCategory: vocabByCategory,
          byDifficulty: vocabByDifficulty,
          total: await Vocabulary.countDocuments(),
        },
        lessons: {
          byLevel: lessonsByLevel,
          byStatus: lessonsByStatus,
          total: await Lesson.countDocuments(),
        },
      },
    });
  } catch (err) {
    console.error('Content stats error:', err);
    next(err);
  }
});

// Moderate content (Vocabulary / Contributions)
router.post('/content/moderate/:id', async (req, res) => {
  try {
    const { action, comment } = req.body; // action: 'approve' or 'reject'
    const itemId = req.params.id;

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action' });
    }

    // Try finding in Vocabulary first (for 1-click vocabulary moderation)
    let vocabItem = await Vocabulary.findById(itemId);
    if (vocabItem) {
      vocabItem.verificationStatus = action === 'approve' ? 'verified' : 'rejected';
      vocabItem.status = action === 'approve' ? 'approved' : 'rejected';
      await vocabItem.save();

      if (action === 'approve' && vocabItem.createdBy) {
        // Award +20 XP to contributor
        const contributor = await User.findById(vocabItem.createdBy);
        if (contributor) {
          contributor.progress.totalPoints += 20;
          contributor.gamification.points.total += 20;
          contributor.contributions.contributionScore += 20;
          contributor.contributions.verifiedContributions = (contributor.contributions.verifiedContributions || 0) + 1;
          await contributor.save();
        }

        // Instantly attach word to Lesson 1 of that language
        const Lesson = require('../models/Lesson');
        const firstLesson = await Lesson.findOne({ language_id: vocabItem.language_id });
        if (firstLesson) {
          firstLesson.vocabulary.push({
            wordId: vocabItem._id,
            phonetic: vocabItem.phonetic || '',
            context: 'Crowdsourced community verified',
            example: { izon: vocabItem.izonWord, english: vocabItem.englishTranslation },
            priority: 1,
            masteryLevel: 'introduce'
          });
          await firstLesson.save();
        }
      }

      return res.json({ success: true, message: `Vocabulary item ${action}ed successfully (+20 XP awarded if approved)` });
    }

    // Fallback to Contribution model
    const contribution = await Contribution.findById(itemId);
    if (!contribution) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    contribution.status = action === 'approve' ? 'approved' : 'rejected';
    await contribution.save();

    if (action === 'approve') {
      await User.findByIdAndUpdate(contribution.userId, {
        $inc: { 
          'progress.totalPoints': 20,
          'contributions.contributionScore': 20,
          'contributions.verifiedContributions': 1
        }
      });
    }

    res.json({ success: true, message: `Contribution ${action}ed successfully` });
  } catch (err) {
    console.error('Moderation error:', err);
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// Get pending contributions
router.get('/contributions/pending', async (req, res) => {
  try {
    const pending = await Contribution.find({ status: 'pending' })
      .populate('userId', 'username')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: pending });
  } catch (err) {
    console.error('Fetch pending error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Get top contributors
router.get('/users/contributors/top', async (req, res) => {
  try {
    const top = await User.find({ 'contributions.verifiedContributions': { $gt: 0 } })
      .sort({ 'contributions.contributionScore': -1 })
      .limit(10)
      .select('username contributions.contributionScore contributions.contributorLevel');
    res.json({ success: true, data: top });
  } catch (err) {
    console.error('Fetch top contributors error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Get pending content for moderation
router.get('/content/pending', async (req, res, next) => {
  try {
    const [pendingVocab, pendingLessons] = await Promise.all([
      Vocabulary.find({ verificationStatus: 'pending' }).lean(),
      Lesson.find({ status: 'review' }).lean(),
    ]);

    res.json({
      success: true,
      data: {
        vocabulary: pendingVocab,
        lessons: pendingLessons,
      },
    });
  } catch (err) {
    console.error('Get pending content error:', err);
    next(err);
  }
});

// KnowledgeBase CRUD
router.get('/knowledge', async (req, res) => {
  try {
    const entries = await KnowledgeBase.find().sort({ createdAt: -1 });
    res.json({ success: true, data: entries });
  } catch (err) { next(err); }
});

router.post('/version', authorize('admin'), async (req, res, next) => {
  try {
    const { latestVersion, updateUrl } = req.body;

    if (!latestVersion) {
      return res.status(400).json({ success: false, error: 'latestVersion is required' });
    }

    // Logic to update the version in your DB or persistent store
    logger.info(`Backend version updated to ${latestVersion}`);
    
    res.json({ success: true, message: 'Version updated successfully' });
  } catch (err) {
    next(err);
  }
});

router.post('/knowledge', async (req, res) => {
  try {
    const entry = await KnowledgeBase.create(req.body);
    res.status(201).json({ success: true, data: entry });
  } catch (err) { next(err); }
});

router.put('/knowledge/:id', async (req, res) => {
  try {
    const entry = await KnowledgeBase.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json({ success: true, data: entry });
  } catch (err) { next(err); }
});

router.delete('/knowledge/:id', async (req, res) => {
  try {
    await KnowledgeBase.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Deleted' });
  } catch (err) { next(err); }
});


// ============================================================================
// ANALYTICS (FerretDB/SQLite Compatible)
// ============================================================================

router.get('/analytics', async (req, res) => {
  try {
    const { period = 'week' } = req.query;
    const totalUsersCount = await User.countDocuments();

    // Calculate start date
    let startDate = new Date();
    switch (period) {
      case 'week':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      case 'year':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
      default:
        startDate.setDate(startDate.getDate() - 7);
    }

    // Helper: Group by date in JavaScript (no $year, $month, etc.)
    const getGroupedByDate = async (model, dateField, matchQuery = {}) => {
      const docs = await model.find(matchQuery)
        .select(`${dateField} _id`)   // only need the date field
        .lean();

      const grouped = {};

      for (const doc of docs) {
        const date = new Date(doc[dateField]);
        const key = date.toISOString().split('T')[0]; // YYYY-MM-DD

        if (!grouped[key]) grouped[key] = 0;
        grouped[key]++;
      }

      // Convert to array and sort by date
      return Object.entries(grouped)
        .map(([date, count]) => ({ _id: date, count }))
        .sort((a, b) => a._id.localeCompare(b._id));
    };

    // Run all queries in parallel
    const [
      newUsers,
      activeUsers,
      completedLessons,
      newVocabulary,
      rawUserGrowth,
      rawLessonCompletions,
    ] = await Promise.all([
      // Simple counts
      User.countDocuments({ createdAt: { $gte: startDate } }),
      User.countDocuments({ lastActive: { $gte: startDate } }),
      Progress.countDocuments({ 
        completed: true, 
        lastAttempt: { $gte: startDate } 
      }),
      Vocabulary.countDocuments({ createdAt: { $gte: startDate } }),

      // Date-grouped data (FerretDB safe)
      getGroupedByDate(User, 'createdAt', { createdAt: { $gte: startDate } }),
      getGroupedByDate(Progress, 'lastAttempt', { 
        completed: true, 
        lastAttempt: { $gte: startDate } 
      }),
    ]);

    res.json({
      success: true,
      data: {
        summary: {
          newUsers,
          activeUsers,
          completedLessons,
          newVocabulary,
          engagementRate: totalUsersCount > 0 
            ? Math.round((activeUsers / totalUsersCount) * 100) 
            : 0,
        },
        charts: {
          userGrowth: rawUserGrowth,
          lessonCompletions: rawLessonCompletions,
        },
        period,
      },
    });

  } catch (err) {
    console.error('Admin analytics error:', err);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to load analytics. Please try again later.' 
    });
  }
});


// ============================================================================
// EXPORT DATA
// ============================================================================

router.get('/export/:type', authorize('admin'), async (req, res, next) => {
  try {
    const { type } = req.params;
    const { format = 'json' } = req.query;

    let data;
    let filename;

    switch (type) {
      case 'users':
        data = await User.find().select('-password -security').lean();
        filename = 'users_export';
        break;
      case 'lessons':
        data = await Lesson.find().lean();
        filename = 'lessons_export';
        break;
      case 'vocabulary':
        data = await Vocabulary.find().lean();
        filename = 'vocabulary_export';
        break;
      case 'progress':
        data = await Progress.find().populate('user lesson').lean();
        filename = 'progress_export';
        break;
      default:
        return next(new AppError('Invalid export type', 400));
    }

    if (format === 'csv') {
      // Convert to CSV
      const headers = Object.keys(data[0] || {}).join(',');
      const rows = data.map(item => Object.values(item).join(',')).join('\n');
      const csv = `${headers}\n${rows}`;
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=${filename}.csv`);
      res.send(csv);
    } else {
      res.json({
        success: true,
        data,
        count: data.length,
      });
    }
  } catch (err) {
    console.error('Export error:', err);
    next(err);
  }
});

// ============================================================================
// AUDIO VERIFICATION & SPEAKER MODERATION
// ============================================================================

/**
 * GET /api/admin/pending-audio
 * List all vocabulary words with pending audio contributions
 */
router.get('/pending-audio', async (req, res, next) => {
  try {
    const words = await Vocabulary.find({
      'contributions.type': 'audio',
      'contributions.status': 'pending'
    })
    .populate('language_id', 'code name')
    .populate('contributions.user', 'username email profile.firstName profile.lastName profile.avatar')
    .lean();

    // Filter contributions to only pending audio ones
    const pendingList = [];
    for (const word of words) {
      const pendingContributions = (word.contributions || []).filter(
        c => c.type === 'audio' && c.status === 'pending'
      );
      for (const contribution of pendingContributions) {
        const signedPreviewUrl = contribution.newValue
          ? r2Service.getSignedAudioUrl(contribution.newValue, 300)
          : null;
        pendingList.push({
          wordId: word._id,
          izonWord: word.izonWord,
          englishTranslation: word.englishTranslation,
          languageCode: word.language_id?.code || '',
          category: word.category,
          dialect: contribution.dialect || null,
          permissionToPublish: Boolean(contribution.permissionToPublish),
          isPrivate: contribution.isPrivate !== false,
          contributionId: contribution._id,
          audioStreamUrl: signedPreviewUrl,
          submittedBy: contribution.user,
          submittedAt: contribution.createdAt
        });
      }
    }

    res.json({
      success: true,
      count: pendingList.length,
      data: pendingList
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/verify-audio
 * Approve, reject, or withdraw an audio contribution
 * Body: { wordId, contributionId, action: 'approve' | 'reject' | 'withdraw', dialect? }
 */
router.post('/verify-audio', async (req, res, next) => {
  try {
    const mongoose = require('mongoose');
    const { wordId, contributionId, action, dialect } = req.body;

    if (!wordId || !contributionId || !['approve', 'reject', 'withdraw'].includes(action)) {
      return res.status(400).json({
        success: false,
        error: 'wordId, contributionId, and action ("approve", "reject", or "withdraw") are required'
      });
    }

    if (!mongoose.Types.ObjectId.isValid(wordId) || !mongoose.Types.ObjectId.isValid(contributionId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid wordId or contributionId format'
      });
    }

    const word = await Vocabulary.findById(wordId);
    if (!word) {
      return res.status(404).json({ success: false, error: 'Vocabulary word not found' });
    }

    const contribution = word.contributions?.id(contributionId);
    if (!contribution) {
      return res.status(404).json({ success: false, error: 'Contribution not found' });
    }

    if (contribution.type !== 'audio') {
      return res.status(400).json({ success: false, error: 'Contribution is not an audio recording' });
    }

    if (action === 'approve') {
      if (contribution.permissionToPublish !== true) {
        return res.status(400).json({
          success: false,
          error: 'Cannot approve audio without explicit speaker permission to publish'
        });
      }
      const taggedDialect = (typeof dialect === 'string' && dialect.trim()) || contribution.dialect;
      if (!taggedDialect) {
        return res.status(400).json({
          success: false,
          error: 'Dialect must be provided before approving audio'
        });
      }

      const rawKey = contribution.newValue;
      let publicAudioUrl = rawKey;
      if (rawKey && r2Service.extractKey(rawKey).startsWith('private/')) {
        const destKey = r2Service.extractKey(rawKey).replace(/^private\/pending\//, 'public/approved/');
        publicAudioUrl = await r2Service.promotePendingToApproved(rawKey, destKey);
      }

      if (!word.pronunciation) word.pronunciation = {};
      if (!word.pronunciation.audio) word.pronunciation.audio = {};

      word.pronunciation.audio.url = publicAudioUrl;
      word.pronunciation.audio.verified = true;
      word.pronunciation.audio.recordedBy = contribution.user;
      word.pronunciation.audio.recordedAt = contribution.createdAt;

      if (!word.completeness) word.completeness = {};
      word.completeness.pronunciation = true;

      contribution.dialect = taggedDialect;
      contribution.isPrivate = false;
      contribution.status = 'approved';
      contribution.reviewedBy = req.user._id;
      contribution.reviewedAt = new Date();

      await word.save();

      res.json({
        success: true,
        message: 'Audio contribution approved and published successfully',
        data: { wordId: word._id, audioUrl: publicAudioUrl, dialect: taggedDialect }
      });
    } else if (action === 'withdraw') {
      const liveUrl = word.pronunciation?.audio?.url || null;
      const rawKey = contribution.newValue || null;
      const keysToDelete = new Set();

      if (liveUrl) keysToDelete.add(liveUrl);
      if (rawKey) {
        keysToDelete.add(rawKey);
        const extracted = r2Service.extractKey(rawKey);
        if (extracted.startsWith('private/pending/')) {
          keysToDelete.add(extracted.replace(/^private\/pending\//, 'public/approved/'));
        }
      }

      // 1. Mark unpublished in MongoDB FIRST so any failed object delete leaves a blocked clip.
      if (!word.pronunciation) word.pronunciation = {};
      if (!word.pronunciation.audio) word.pronunciation.audio = {};
      word.pronunciation.audio.url = null;
      word.pronunciation.audio.verified = false;
      word.pronunciation.audio.recordedAt = null;

      if (!word.completeness) word.completeness = {};
      word.completeness.pronunciation = false;

      contribution.status = 'withdrawn';
      contribution.isPrivate = true;
      contribution.reviewedBy = req.user._id;
      contribution.reviewedAt = new Date();

      await word.save();

      // 2. Unbind the withdrawn URL from any lesson exercises without deleting lesson text or vocabulary.
      if (liveUrl) {
        await Lesson.updateMany(
          { $or: [{ 'exercises.audioUrl': liveUrl }, { 'exercises.question.audio.url': liveUrl }] },
          {
            $set: {
              'exercises.$[ex].audioUrl': null,
              'exercises.$[ex].question.audio': null
            }
          },
          {
            arrayFilters: [{ $or: [{ 'ex.audioUrl': liveUrl }, { 'ex.question.audio.url': liveUrl }] }]
          }
        );
      }

      // 3. Best-effort object deletion AFTER DB state is already unpublished/blocked.
      let objectDeleteFailures = 0;
      for (const target of keysToDelete) {
        try {
          await r2Service.deleteAudio(target);
        } catch (delErr) {
          objectDeleteFailures += 1;
          logger.warn(`Withdraw R2 delete failed after DB unpublish: ${delErr.message}`);
        }
      }

      res.json({
        success: true,
        message: objectDeleteFailures > 0
          ? 'Approved audio withdrawn and blocked in database; storage cleanup had failures and should be retried'
          : 'Approved audio withdrawn, unpublished, and removed from learner playback',
        data: {
          wordId: word._id,
          contributionId: contribution._id,
          status: 'withdrawn',
          verified: false,
          audioUrl: null,
          objectDeleteFailures
        }
      });
    } else {
      // Reject: only delete object if it is NOT currently the live approved audio URL
      const pendingKey = contribution.newValue;
      const liveUrl = word.pronunciation?.audio?.verified ? word.pronunciation.audio.url : null;
      if (pendingKey && pendingKey !== liveUrl) {
        await r2Service.deleteAudio(pendingKey);
      }

      contribution.status = 'rejected';
      contribution.isPrivate = true;
      contribution.reviewedBy = req.user._id;
      contribution.reviewedAt = new Date();

      await word.save();

      res.json({
        success: true,
        message: 'Audio contribution rejected and kept unavailable to learners',
        data: { wordId: word._id }
      });
    }
  } catch (err) {
    next(err);
  }
});

module.exports = router;