require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Language = require('./models/Language');
const Course = require('./models/Course');
const Section = require('./models/Section');
const Unit = require('./models/Unit');
const Lesson = require('./models/Lesson');
const Vocabulary = require('./models/Vocabulary');

const LOCAL_MONGO_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function assertLocalMongoOnly(uri) {
  const env = String(process.env.NODE_ENV || '').toLowerCase();
  if (env === 'production' || env === 'staging') {
    throw new Error(
      `Refusing to run destructive seed.js when NODE_ENV="${process.env.NODE_ENV}". This script calls deleteMany({}) and is local-only.`
    );
  }
  if (!uri || typeof uri !== 'string') {
    throw new Error('Refusing to run seed.js: MONGODB_URI is empty or invalid.');
  }
  const trimmed = uri.trim();
  if (/^mongodb\+srv:\/\//i.test(trimmed)) {
    throw new Error(
      'Refusing to run destructive seed.js against a mongodb+srv:// remote cluster. This script calls deleteMany({}) and is local-only.'
    );
  }
  if (!/^mongodb:\/\//i.test(trimmed)) {
    throw new Error('Refusing to run destructive seed.js: unrecognized MongoDB URI scheme. Local mongodb:// only.');
  }
  const withoutScheme = trimmed.replace(/^mongodb:\/\//i, '');
  const withoutPath = withoutScheme.split('/')[0].split('?')[0];
  const hostSection = withoutPath.includes('@') ? withoutPath.split('@').pop() : withoutPath;
  const hosts = hostSection.split(',').map((h) => h.trim()).filter(Boolean);
  if (hosts.length === 0) {
    throw new Error('Refusing to run destructive seed.js: could not determine MongoDB host.');
  }
  for (const hostPort of hosts) {
    let hostname = hostPort;
    if (hostPort.startsWith('[')) {
      const endBracket = hostPort.indexOf(']');
      hostname = endBracket !== -1 ? hostPort.slice(0, endBracket + 1) : hostPort;
    } else if (hostPort.includes(':')) {
      hostname = hostPort.split(':')[0];
    }
    if (!LOCAL_MONGO_HOSTS.has(hostname.toLowerCase())) {
      throw new Error(
        `Refusing to run destructive seed.js against non-local host "${hostname}". This script calls deleteMany({}) and is local-only.`
      );
    }
  }
}

async function seed() {
  try {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/lorek';
    assertLocalMongoOnly(mongoUri);
    await mongoose.connect(mongoUri);
    console.log('Connected to local MongoDB for Seeding...');

    // Clear existing collection records safely for our languages & users
    await User.deleteMany({ email: { $in: ['admin@lorek.com', 'test1@test.com', 'test2@test.com', 'test3@test.com'] } });
    await Language.deleteMany({ code: { $in: ['IZON', 'OGBIA', 'EPIE', 'NEMBE', 'KALABARI', 'OKRIKA', 'ENGENNI', 'ZARAMA'] } });
    await Lesson.deleteMany({});
    await Unit.deleteMany({});
    await Section.deleteMany({});
    await Course.deleteMany({});
    await Vocabulary.deleteMany({});

    console.log('Creating Admin & 3 Test Users...');
    const adminUser = await User.create({
      username: 'admin',
      email: 'admin@lorek.com',
      password: 'Password123',
      role: 'admin',
      isEmailVerified: true,
      profile: { firstName: 'Admin', lastName: 'User' },
      progress: { totalPoints: 1000, level: 5 }
    });

    const testUsersData = [
      { username: 'test1', email: 'test1@test.com', points: 150 },
      { username: 'test2', email: 'test2@test.com', points: 120 },
      { username: 'test3', email: 'test3@test.com', points: 90 },
    ];

    for (const u of testUsersData) {
      await User.create({
        username: u.username,
        email: u.email,
        password: 'Password123',
        role: 'user',
        isEmailVerified: true,
        profile: { firstName: u.username, lastName: 'User' },
        progress: { totalPoints: u.points, level: 2 }
      });
    }
    console.log('Users created successfully.');

    console.log('Creating Languages from Language Factory Config...');
    const INITIAL_LANGUAGES = require('./languages/config');
    const langDocs = {};

    for (const langConfig of INITIAL_LANGUAGES) {
      const createdLang = await Language.findOneAndUpdate(
        { code: langConfig.code },
        {
          name: langConfig.name,
          nativeName: langConfig.nativeName,
          family: langConfig.family,
          region: langConfig.region,
          icon: langConfig.icon,
          color: langConfig.color,
          description: langConfig.description,
          features: langConfig.features,
          isActive: true,
          isPublished: true
        },
        { upsert: true, new: true }
      );
      langDocs[langConfig.code] = createdLang;
    }

    // ==========================================
    // 1. IZON: Flagship (Unit 1 + Unit 2 with Audio)
    // ==========================================
    const izonLang = langDocs['IZON'];
    console.log('Creating IZON Flagship Course (Unit 1 & Unit 2 with Audio)...');
    const izonCourse = await Course.create({
      title: 'Izon Flagship Course',
      languageId: izonLang._id,
      description: 'Master foundational Izon with verified audio across Unit 1 and Unit 2!',
      isPublished: true
    });

    const izonSection = await Section.create({
      title: 'Foundations of Izon',
      courseId: izonCourse._id,
      order: 1
    });

    const izonUnits = [
      { izon: 'Greetings & Respect', english: 'Unit 1: Greetings & Respect' },
      { izon: 'Family & Kinship', english: 'Unit 2: Family & Kinship' }
    ];

    const izonWords = [
      { izon: 'Ibasa', english: 'Hello', phonetic: 'ee-ba-sa', category: 'greetings' },
      { izon: 'Nua', english: 'Thank you', phonetic: 'noo-ah', category: 'greetings' },
      { izon: 'Tubara', english: 'How are you?', phonetic: 'tu-ba-ra', category: 'greetings' },
      { izon: 'Emi', english: "I'm fine", phonetic: 'eh-mi', category: 'greetings' },
      { izon: 'Dada', english: 'Father', phonetic: 'da-da', category: 'family' },
      { izon: 'Ina', english: 'Mother', phonetic: 'ee-na', category: 'family' }
    ];

    let globalOrder = 1;
    for (let i = 0; i < izonUnits.length; i++) {
      const unit = await Unit.create({
        title: izonUnits[i].english,
        sectionId: izonSection._id
      });

      for (let l = 1; l <= 2; l++) {
        const wordData = izonWords[(i * 2 + l - 1) % izonWords.length];
        const wordObj = await Vocabulary.create({
          language_id: izonLang._id,
          izonWord: wordData.izon,
          englishTranslation: wordData.english,
          phonetic: wordData.phonetic,
          category: wordData.category,
          difficulty: 'beginner',
          status: 'approved',
          verificationStatus: 'pending',
          completeness: { pronunciation: false, examples: true, grammar: true },
          pronunciation: {
            audio: {
              url: null,
              duration: null,
              verified: false,
              recordedAt: null
            }
          },
          createdBy: adminUser._id
        });

        await Lesson.create({
          title: {
            izon: `${izonUnits[i].izon} - Lesson ${l}`,
            english: `${izonUnits[i].english} Lesson ${l}`
          },
          description: { english: `Learn core vocabulary and audio pronunciation for ${izonUnits[i].english}.` },
          language_id: izonLang._id,
          unitId: unit._id,
          level: 'beginner',
          lessonType: 'vocabulary',
          category: 'greetings',
          order: globalOrder++,
          status: 'published',
          createdBy: adminUser._id,
          exercises: [
            {
              type: 'multiple-choice',
              difficulty: 'easy',
              question: { english: `What is the meaning of "${wordObj.izonWord}"?` },
              options: [
                { id: '1', text: wordObj.englishTranslation },
                { id: '2', text: 'Water' },
                { id: '3', text: 'Tree' },
                { id: '4', text: 'House' }
              ],
              correctAnswer: wordObj.englishTranslation,
              explanation: `"${wordObj.izonWord}" means ${wordObj.englishTranslation} in Izon.`
            }
          ],
          vocabulary: [{
            wordId: wordObj._id,
            phonetic: wordObj.phonetic,
            context: 'Flagship verified audio usage',
            example: { izon: wordObj.izonWord, english: wordObj.englishTranslation },
            priority: 1,
            masteryLevel: 'introduce'
          }]
        });
      }
    }

    // ==========================================
    // 2. OGBIA: Second Flagship (Unit 1 with Audio)
    // ==========================================
    const ogbiaLang = langDocs['OGBIA'];
    console.log('Creating Ogbia Second Flagship Course (Unit 1 with Audio)...');
    const ogbiaCourse = await Course.create({
      title: 'Ogbia Foundation Course',
      languageId: ogbiaLang._id,
      description: 'Master Ogbia foundational Unit 1 with verified native audio!',
      isPublished: true
    });

    const ogbiaSection = await Section.create({
      title: 'Foundations of Ogbia',
      courseId: ogbiaCourse._id,
      order: 1
    });

    const ogbiaUnit = await Unit.create({
      title: 'Unit 1: Ogbia Greetings & Basics',
      sectionId: ogbiaSection._id
    });

    const ogbiaWord = await Vocabulary.create({
      language_id: ogbiaLang._id,
      izonWord: 'Nua doo',
      englishTranslation: 'Welcome / Greetings',
      phonetic: 'noo-ah doo',
      category: 'greetings',
      difficulty: 'beginner',
      status: 'approved',
      verificationStatus: 'pending',
      completeness: { pronunciation: false, examples: true },
      pronunciation: {
        audio: {
          url: null,
          duration: null,
          verified: false,
          recordedAt: null
        }
      },
      createdBy: adminUser._id
    });

    await Lesson.create({
      title: { izon: 'Ogbia Unit 1 - Lesson 1', english: 'Ogbia Unit 1 Lesson 1' },
      description: { english: 'Core Ogbia greetings with verified audio.' },
      language_id: ogbiaLang._id,
      unitId: ogbiaUnit._id,
      level: 'beginner',
      lessonType: 'vocabulary',
      category: 'greetings',
      order: globalOrder++,
      status: 'published',
      createdBy: adminUser._id,
      exercises: [{
        type: 'multiple-choice',
        difficulty: 'easy',
        question: { english: 'What does "Nua doo" mean in Ogbia?' },
        options: [
          { id: '1', text: 'Welcome / Greetings' },
          { id: '2', text: 'Goodbye' },
          { id: '3', text: 'Water' },
          { id: '4', text: 'Food' }
        ],
        correctAnswer: 'Welcome / Greetings',
        explanation: '"Nua doo" is the warm Ogbia greeting.'
      }],
      vocabulary: [{
        wordId: ogbiaWord._id,
        phonetic: ogbiaWord.phonetic,
        context: 'Ogbia greetings',
        example: { izon: 'Nua doo', english: 'Welcome / Greetings' },
        priority: 1,
        masteryLevel: 'introduce'
      }]
    });

    // ==========================================
    // 3. EPIE: Text-Only (Coming Soon - Help Record)
    // ==========================================
    const epieLang = langDocs['EPIE'];
    console.log('Creating Epie Text-Only Shell (Coming Soon - Help Record)...');
    const epieCourse = await Course.create({
      title: 'Epie Community Shell (Coming Soon)',
      languageId: epieLang._id,
      description: 'Coming Soon - Help Record! Text-only Epie vocabulary awaiting native speaker voice contributions.',
      isPublished: true
    });

    const epieSection = await Section.create({
      title: 'Epie Community Contributor Hook',
      courseId: epieCourse._id,
      order: 1
    });

    const epieUnit = await Unit.create({
      title: 'Unit 1: Coming Soon - Help Record Epie',
      sectionId: epieSection._id
    });

    await Vocabulary.create({
      language_id: epieLang._id,
      izonWord: 'Meyi',
      englishTranslation: 'Thank you (Epie)',
      phonetic: 'meh-yee',
      category: 'greetings',
      difficulty: 'beginner',
      status: 'approved',
      verificationStatus: 'pending',
      completeness: { pronunciation: false },
      internalNotes: 'Coming Soon - Help Record! Waiting for native speaker recording.',
      createdBy: adminUser._id
    });

    await Lesson.create({
      title: { izon: 'Epie Coming Soon - Be the First Speaker', english: 'Epie Coming Soon - Help Record' },
      description: { english: 'Coming Soon - Help Record! Use the Speaker Audio Studio to record the first Epie voice notes.' },
      language_id: epieLang._id,
      unitId: epieUnit._id,
      level: 'beginner',
      lessonType: 'culture',
      category: 'conversation',
      order: globalOrder++,
      status: 'published',
      createdBy: adminUser._id,
      exercises: [{
        type: 'pronunciation',
        difficulty: 'easy',
        question: { english: 'Coming Soon - Help Record Epie phrases!' },
        correctAnswer: 'Community Contribution',
        explanation: 'Be the first native speaker to record Epie in our Audio Studio.'
      }]
    });

    console.log('✅ Database successfully seeded with Izon flagship, Ogbia second flagship, and Epie crowdsource hook!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Seeding error:', err);
    process.exit(1);
  }
}

seed();
