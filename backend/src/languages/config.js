/**
 * Language Factory Configuration
 * Launch Strategy:
 * - Izon: Full Unit 1 + Unit 2 with audio (Flagship)
 * - Ogbia: Full Unit 1 with audio (Second)
 * - Epie: Text-only, marked as "Coming Soon - Help Record" (Crowdsource hook)
 */
const INITIAL_LANGUAGES = [
  {
    code: 'IZON',
    name: 'Izon',
    nativeName: 'Ịjọ / Ijaw',
    family: 'Niger-Congo / Ijoid',
    region: 'Bayelsa, Delta, Rivers',
    icon: '🛶',
    color: '#10B981',
    dialects: ['Central Izon (Yenagoa)', 'Nembe', 'Kalabari', 'Mein'],
    greeting: 'Ibasa',
    thankYou: 'Nua',
    mascotLine: 'Nua! Doo!',
    status: 'live',
    description: 'Central Izon flagship curriculum: Full Unit 1 & Unit 2 with verified audio.',
    features: { hasAudio: true, hasPronunciation: true, hasGrammar: true, hasCulture: true }
  },
  {
    code: 'OGBIA',
    name: 'Ogbia',
    nativeName: 'AgBeya / Abaya',
    family: 'Niger-Congo / Delta Cross',
    region: 'Bayelsa (Ogbia LGA - Oloibiri)',
    icon: '🛢️',
    color: '#3B82F6',
    dialects: ['Kolo (Agholo)', 'Oloibiri', 'Anyama'],
    greeting: 'Nua',
    thankYou: 'Nua doo',
    mascotLine: 'Nua! Save Ogbia!',
    status: 'live',
    description: 'Ogbia second flagship: Full Unit 1 with verified native audio.',
    features: { hasAudio: true, hasPronunciation: true, hasGrammar: false, hasCulture: true }
  },
  {
    code: 'EPIE',
    name: 'Epie',
    nativeName: 'Epie-Atissa',
    family: 'Niger-Congo',
    region: 'Yenagoa, Bayelsa State',
    icon: '🌿',
    color: '#8B5CF6',
    dialects: ['Epie', 'Atissa'],
    greeting: 'Nua',
    thankYou: 'Meyi',
    mascotLine: 'Nua! Help record Epie!',
    status: 'contribute-only',
    description: 'Coming Soon - Help Record! Epie text-only vocabulary waiting for native speakers.',
    features: { hasAudio: false, hasPronunciation: false, hasGrammar: false, hasCulture: true }
  },
  {
    code: 'NEMBE',
    name: 'Nembe',
    nativeName: 'Nembe',
    family: 'Niger-Congo / Ijoid',
    region: 'Nembe LGA, Bayelsa',
    icon: '🌊',
    color: '#F59E0B',
    dialects: ['Nembe City', 'Bassambiri', 'Ogbolomabiri'],
    greeting: 'Ibasa',
    thankYou: 'Nua',
    mascotLine: 'Doo! Nembe ni!',
    status: 'contribute-only',
    description: 'Coming Soon - Help Record! Nembe language shell for community contribution.',
    features: { hasAudio: false, hasPronunciation: false, hasGrammar: false, hasCulture: true }
  },
  {
    code: 'KALABARI',
    name: 'Kalabari',
    nativeName: 'Kalabari',
    family: 'Niger-Congo / Ijoid',
    region: 'Rivers State',
    icon: '⛵',
    color: '#EC4899',
    dialects: ['Buguma', 'Abonnema', 'Degema'],
    greeting: 'Ibasa',
    thankYou: 'Nua',
    mascotLine: 'Kalabarioma doo!',
    status: 'contribute-only',
    description: 'Coming Soon - Help Record! Kalabari language shell for community contribution.',
    features: { hasAudio: false, hasPronunciation: false, hasGrammar: false, hasCulture: true }
  },
  {
    code: 'OKRIKA',
    name: 'Okrika',
    nativeName: 'Kirike',
    family: 'Niger-Congo / Ijoid',
    region: 'Rivers State',
    icon: '🐟',
    color: '#06B6D4',
    dialects: ['Kirike', 'Ogu'],
    greeting: 'Nua',
    thankYou: 'Doo',
    mascotLine: 'Kirike doo!',
    status: 'contribute-only',
    description: 'Coming Soon - Help Record! Okrika language shell for community contribution.',
    features: { hasAudio: false, hasPronunciation: false, hasGrammar: false, hasCulture: true }
  },
  {
    code: 'ENGENNI',
    name: 'Engenni',
    nativeName: 'Egene',
    family: 'Niger-Congo / Edoid',
    region: 'Rivers State',
    icon: '🌴',
    color: '#10B981',
    dialects: ['Egene', 'Zarama'],
    greeting: 'Nua',
    thankYou: 'Doo',
    mascotLine: 'Egene doo!',
    status: 'contribute-only',
    description: 'Coming Soon - Help Record! Engenni language shell for community contribution.',
    features: { hasAudio: false, hasPronunciation: false, hasGrammar: false, hasCulture: true }
  },
  {
    code: 'ZARAMA',
    name: 'Zarama',
    nativeName: 'Zarama',
    family: 'Niger-Congo',
    region: 'Bayelsa State',
    icon: '🌾',
    color: '#6366F1',
    dialects: ['Zarama'],
    greeting: 'Nua',
    thankYou: 'Doo',
    mascotLine: 'Zarama doo!',
    status: 'contribute-only',
    description: 'Coming Soon - Help Record! Zarama language shell for community contribution.',
    features: { hasAudio: false, hasPronunciation: false, hasGrammar: false, hasCulture: true }
  }
];

module.exports = INITIAL_LANGUAGES;
