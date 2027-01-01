/**
 * Non-destructive, idempotent staging upsert script for the izon-u1-l1 Android pilot.
 *
 * Inserts or updates ONLY:
 *   1. The Izon Unit 1 Lesson 1 document ("Basic Greetings", tagged "izon-u1-l1")
 *      and its minimal parent hierarchy (Izon Beginner Course -> Beginner Track
 *      -> Unit 1 — Greetings & Introductions / Module order 1), if missing.
 *   2. The matching Seridou vocabulary entry ("Seridou / Baidẹ", or reuses an
 *      existing "Seridou" entry without overwriting verified audio).
 *   3. The listening exercise "iz-u1-l1-listen" bound to that Seridou vocabulary,
 *      with audioUrl: null until a native speaker clip is approved.
 *
 * SAFETY:
 *   - No deleteMany, no drop, no wipe, no deleting users/progress/submissions.
 *   - Does not seed any other language, course, unit, lesson, or vocabulary word.
 *   - Does not overwrite existing lesson text or approved pronunciation audio.
 *   - Requires MONGODB_URI to be set explicitly (no implicit localhost fallback).
 *
 * Usage (from backend/):
 *   node src/scripts/Izo/upsertIzonU1L1Pilot.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });

const mongoose = require('mongoose');

const Language = require('../../models/Language');
const Course = require('../../models/Course');
const Section = require('../../models/Section');
const Unit = require('../../models/Unit');
const Module = require('../../models/Module');
const Lesson = require('../../models/Lesson');
const Vocabulary = require('../../models/Vocabulary');
const User = require('../../models/User');

// Stable identifiers used for idempotent upserts
const PILOT_LESSON_TAG = 'izon-u1-l1';
const PILOT_LISTENING_EXERCISE_ID = 'iz-u1-l1-listen';
const PILOT_COURSE_TITLE = 'Izon Beginner Course';
const PILOT_SECTION_TITLE = 'Beginner Track';
const PILOT_UNIT_TITLE = 'Unit 1 — Greetings & Introductions';
const PILOT_LESSON_TITLE = 'Basic Greetings';
const PILOT_SERIDOU_WORD = 'Seridou / Baidẹ';
const PILOT_SERIDOU_ENGLISH = 'Good morning';
const FALLBACK_CREATOR_ID = new mongoose.Types.ObjectId('660000000000000000000001');

// Mirrors server/lorekData.ts iz-u1-l1-listen verbatim.
// audioUrl remains null until a real native speaker clip is approved and bound.
const LISTENING_EXERCISE = {
  id: PILOT_LISTENING_EXERCISE_ID,
  type: 'listening',
  difficulty: 'easy',
  word: 'Seridou',
  howItSounds: 'Seh-ree-doh',
  audioUrl: null,
  scenarioContext: 'Early morning at home in Bayelsa: you walk out and meet your grandfather (Dada) or an elder neighbour.',
  prompt: 'Listen to the greeting (or use the pronunciation guide if audio is not yet approved) and choose the right reply:',
  correctAnswer: 'Ondutimi! Emi, nua.',
  scenarioFeedback: 'Morning greeting rule: "Seridou" is used in the morning when waking up and greeting elders or family at home. Responding warmly with "Ondutimi" (or "Koide" with an elder) and "Emi, nua" shows respect. For afternoon or casual peer check-ins, use "Tubara?" rather than a rushed goodbye.',
  options: [
    {
      id: 'a',
      text: 'Ondutimi! Emi, nua.',
      isCorrect: true,
      howItSounds: 'Ohn-doo-tee-mee! Eh-mee, noo-ah.',
      tip: 'Morning greeting to an elder: answering with "Ondutimi" / "Koide" acknowledges the morning warmly, "Emi" means "I am fine", and "Nua" adds respect and thanks.'
    },
    {
      id: 'b',
      text: 'Aghain, Di Mu.',
      isCorrect: false,
      howItSounds: 'Ah-ghine, dee moo.',
      tip: 'This means "No, goodbye." Saying that in reply to a morning greeting from an elder sounds abrupt and disrespectful in Nigerian family settings.'
    },
    {
      id: 'c',
      text: 'Beni ni piri.',
      isCorrect: false,
      howItSounds: 'Beh-nee nee pee-ree.',
      tip: 'That is a request ("Give me water"). Even at home or informally with peers, greet back properly before asking for anything.'
    }
  ],
  points: 20
};

// Exact lesson payload from backend/src/scripts/Izo/seedCurriculum.js Unit 1 Lesson 1 ("Basic Greetings")
const BASE_LESSON_CONTENT = {
  introduction: {
    english: 'Learn common greetings used when meeting someone in Izon.',
    izon: 'Izon greetings.'
  },
  grammar: [],
  examples: [
    { izon: 'Ibasa', english: 'Hello' },
    { izon: 'Seridou', english: 'Good morning' },
    { izon: 'Tubara?', english: 'How are you?' },
    { izon: 'Emi', english: "I'm fine" },
    { izon: 'Di Mu', english: 'Goodbye' }
  ],
  culturalNotes: [
    {
      content: {
        english: 'In Izon culture, greetings are highly important. It is considered rude not to respond to a greeting. Elders are often greeted with special respect forms such as “Koide” (I bow/kneel).'
      }
    }
  ]
};

const BASE_EXERCISES = [
  {
    type: 'multiple-choice',
    difficulty: 'easy',
    question: {
      english: 'How do you say Hello in Izon?',
      izon: 'Ibasa?'
    },
    options: [
      { id: 'a', english: 'Ibasa', izon: 'Ibasa', isCorrect: true },
      { id: 'b', english: 'Di Mu', izon: 'Di Mu', isCorrect: false },
      { id: 'c', english: 'Nua', izon: 'Nua', isCorrect: false }
    ],
    points: 10
  },
  {
    type: 'translation',
    difficulty: 'easy',
    question: {
      english: 'Translate: Good morning',
      izon: 'Good morning'
    },
    correctAnswer: {
      english: 'Seridou',
      izon: 'Seridou'
    },
    points: 15
  },
  {
    type: 'fill-blank',
    difficulty: 'easy',
    question: {
      english: 'Complete: ____ means How are you?',
      izon: 'Complete: ____ means How are you?'
    },
    correctAnswer: 'Tubara',
    points: 15
  },
  LISTENING_EXERCISE
];

async function findCreatorId() {
  const admin = await User.findOne({ role: { $in: ['admin', 'reviewer', 'moderator'] } }).select('_id').lean();
  if (admin?._id) return admin._id;
  const anyUser = await User.findOne().select('_id').lean();
  return anyUser?._id || FALLBACK_CREATOR_ID;
}

async function ensureSeridouVocabulary(izonId, creatorId) {
  // Prefer existing "Seridou / Baidẹ" (from seedCurriculum.js), then bare "Seridou"
  let vocab = await Vocabulary.findOne({
    language_id: izonId,
    izonWord: PILOT_SERIDOU_WORD
  }).collation({ locale: 'en', strength: 2 });

  if (!vocab) {
    vocab = await Vocabulary.findOne({
      language_id: izonId,
      izonWord: 'Seridou'
    }).collation({ locale: 'en', strength: 2 });
  }

  if (vocab) {
    await Vocabulary.updateOne(
      { _id: vocab._id },
      {
        $addToSet: {
          tags: { $each: [PILOT_LESSON_TAG, PILOT_LISTENING_EXERCISE_ID] }
        }
      }
    );
    return { vocab, action: 'reused' };
  }

  try {
    vocab = await Vocabulary.create({
      izonWord: PILOT_SERIDOU_WORD,
      englishTranslation: PILOT_SERIDOU_ENGLISH,
      language_id: izonId,
      category: 'greetings',
      difficulty: 'beginner',
      isPublished: true,
      isActive: true,
      tags: [PILOT_LESSON_TAG, PILOT_LISTENING_EXERCISE_ID],
      pronunciation: {
        audio: {
          url: null,
          duration: null,
          verified: false,
          recordedAt: null
        }
      },
      completeness: { pronunciation: false, examples: false, grammar: false },
      createdBy: creatorId
    });
    return { vocab, action: 'created' };
  } catch (err) {
    if (err.code === 11000) {
      const existing = await Vocabulary.findOne({
        language_id: izonId,
        izonWord: PILOT_SERIDOU_WORD
      }).collation({ locale: 'en', strength: 2 });
      if (existing) {
        return { vocab: existing, action: 'reused' };
      }
    }
    throw err;
  }
}

async function ensureHierarchy(izonId) {
  let course = await Course.findOne({
    title: PILOT_COURSE_TITLE,
    languageId: izonId
  });
  if (!course) {
    course = await Course.create({
      title: PILOT_COURSE_TITLE,
      languageId: izonId
    });
  }

  let section = await Section.findOne({
    title: PILOT_SECTION_TITLE,
    courseId: course._id
  });
  if (!section) {
    section = await Section.create({
      title: PILOT_SECTION_TITLE,
      courseId: course._id
    });
    await Course.updateOne({ _id: course._id }, { $addToSet: { sections: section._id } });
  }

  let unit = await Unit.findOne({
    title: PILOT_UNIT_TITLE,
    sectionId: section._id
  });
  if (!unit) {
    unit = await Unit.create({
      title: PILOT_UNIT_TITLE,
      sectionId: section._id
    });
    await Section.updateOne({ _id: section._id }, { $addToSet: { units: unit._id } });
  }

  let mod = await Module.findOne({
    level: 'beginner',
    order: 1,
    'title.english': PILOT_UNIT_TITLE
  });
  if (!mod) {
    mod = await Module.create({
      title: {
        izon: PILOT_UNIT_TITLE,
        english: PILOT_UNIT_TITLE
      },
      level: 'beginner',
      order: 1
    });
  }

  return { course, section, unit, mod };
}

async function upsertPilotLesson({ izonId, creatorId, unit, mod, seridouVocab }) {
  // Look up existing lesson by stable tag first, then canonical Izon Unit 1 Lesson 1 identity
  let lesson = await Lesson.findOne({
    language_id: izonId,
    tags: PILOT_LESSON_TAG
  });

  if (!lesson) {
    lesson = await Lesson.findOne({
      language_id: izonId,
      'title.english': PILOT_LESSON_TITLE,
      $or: [{ unitId: unit._id }, { moduleId: mod._id }, { order: 1 }]
    });
  }

  if (!lesson) {
    lesson = await Lesson.create({
      title: {
        izon: PILOT_LESSON_TITLE,
        english: PILOT_LESSON_TITLE
      },
      description: {
        english: `Learn about ${PILOT_LESSON_TITLE}.`
      },
      language_id: izonId,
      level: 'beginner',
      lessonType: 'vocabulary',
      category: 'greetings',
      order: 1,
      status: 'published',
      moduleId: mod._id,
      unitId: unit._id,
      tags: [PILOT_LESSON_TAG],
      content: {
        ...BASE_LESSON_CONTENT,
        vocabulary: [{ wordId: seridouVocab._id }]
      },
      exercises: BASE_EXERCISES,
      createdBy: creatorId
    });

    await Unit.updateOne({ _id: unit._id }, { $addToSet: { lessons: lesson._id } });
    await Module.updateOne({ _id: mod._id }, { $addToSet: { lessons: lesson._id } });

    return { lesson, action: 'created', listeningAction: 'inserted' };
  }

  // Non-destructive update: preserve existing lesson text, exercises, and any approved audio.
  const setFields = {};
  if (!lesson.unitId) setFields.unitId = unit._id;
  if (!lesson.moduleId) setFields.moduleId = mod._id;

  const updateOps = {
    $addToSet: { tags: PILOT_LESSON_TAG }
  };
  if (Object.keys(setFields).length > 0) {
    updateOps.$set = setFields;
  }

  const hasSeridouLink = Array.isArray(lesson.content?.vocabulary) &&
    lesson.content.vocabulary.some((entry) => entry?.wordId && String(entry.wordId) === String(seridouVocab._id));

  if (!hasSeridouLink) {
    updateOps.$push = updateOps.$push || {};
    updateOps.$push['content.vocabulary'] = { wordId: seridouVocab._id };
  }

  const hasListeningExercise = Array.isArray(lesson.exercises) &&
    lesson.exercises.some((ex) => ex?.id === PILOT_LISTENING_EXERCISE_ID || (ex?.type === 'listening' && String(ex?.word || '').toLowerCase() === 'seridou'));

  let listeningAction = 'already-present';
  if (!hasListeningExercise) {
    updateOps.$push = updateOps.$push || {};
    updateOps.$push.exercises = LISTENING_EXERCISE;
    listeningAction = 'inserted';
  }

  await Lesson.updateOne({ _id: lesson._id }, updateOps);
  await Unit.updateOne({ _id: unit._id }, { $addToSet: { lessons: lesson._id } });
  await Module.updateOne({ _id: mod._id }, { $addToSet: { lessons: lesson._id } });

  return { lesson, action: 'updated', listeningAction };
}

async function run() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('ERROR: MONGODB_URI is not set. Aborting without connecting.');
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
    console.log('Connected to MongoDB (non-destructive pilot upsert).');

    const izon = await Language.findOne({ code: 'IZON' });
    if (!izon) {
      throw new Error('Language IZON not found in MongoDB. This pilot script will not create other languages.');
    }

    const creatorId = await findCreatorId();
    const { course, section, unit, mod } = await ensureHierarchy(izon._id);
    const { vocab: seridouVocab, action: vocabAction } = await ensureSeridouVocabulary(izon._id, creatorId);
    const { lesson, action: lessonAction, listeningAction } = await upsertPilotLesson({
      izonId: izon._id,
      creatorId,
      unit,
      mod,
      seridouVocab
    });

    const hasApprovedAudio = Boolean(
      seridouVocab?.pronunciation?.audio?.verified === true &&
      seridouVocab?.pronunciation?.audio?.url
    );

    console.log('');
    console.log('=== IZON-U1-L1 PILOT UPSERT COMPLETE ===');
    console.log(`Language:   IZON (${izon._id})`);
    console.log(`Course:     ${course.title} (${course._id})`);
    console.log(`Section:    ${section.title} (${section._id})`);
    console.log(`Unit:       ${unit.title} (${unit._id})`);
    console.log(`Module:     order 1 (${mod._id})`);
    console.log(`Vocabulary: "${seridouVocab.izonWord}" (${seridouVocab._id}) [${vocabAction}]`);
    console.log(`Vocab audio verified: ${hasApprovedAudio ? 'YES' : 'NO (null/unverified — awaiting real speaker recording)'}`);
    console.log(`Lesson:     "${lesson.title?.english || PILOT_LESSON_TITLE}" (${lesson._id}) [${lessonAction}]`);
    console.log(`Listening:  ${PILOT_LISTENING_EXERCISE_ID} [${listeningAction}]`);
    console.log('No documents were deleted or wiped.');

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('PILOT UPSERT ERROR:', err.message);
    try {
      await mongoose.disconnect();
    } catch (_e) {
      // ignore disconnect error
    }
    process.exit(1);
  }
}

run();
