// Safely convert localized strings or objects ({ english, izon, native, text, ... })
// into plain renderable strings so React never receives a raw object as JSX children.

export function toText(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);

  if (Array.isArray(val)) {
    const parts = val.map((item) => toText(item, '')).filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : fallback;
  }

  if (typeof val === 'object') {
    const candidateKeys = [
      'english',
      'izon',
      'native',
      'ogbia',
      'text',
      'label',
      'name',
      'title',
      'description',
      'content',
      'meaning',
      'explanation',
      'ipa',
      'phonetic',
      'message',
    ];
    for (const key of candidateKeys) {
      if (val[key] !== undefined && val[key] !== null && val[key] !== '') {
        const extracted = toText(val[key], '');
        if (extracted) return extracted;
      }
    }
    if (val.lessonId && typeof val.lessonId === 'object') {
      const lessonTitle = toText(val.lessonId.title || val.lessonId, '');
      if (lessonTitle) return lessonTitle;
    }
    if (val.type && typeof val.type === 'string') {
      if (val.minimumScore !== undefined) return `${val.type} (min ${val.minimumScore}%)`;
      return val.type;
    }
    for (const k of Object.keys(val)) {
      const extracted = toText(val[k], '');
      if (extracted) return extracted;
    }
    return fallback;
  }

  return fallback;
}

export function toOptionLabel(option) {
  if (option === null || option === undefined) return '';
  if (typeof option === 'string' || typeof option === 'number') return String(option);
  if (typeof option === 'object') {
    return toText(
      option.izon || option.english || option.text || option.label || option.native || option,
      ''
    );
  }
  return String(option);
}

export function isOptionCorrect(option, correctAnswer) {
  if (option && typeof option === 'object' && option.isCorrect === true) {
    return true;
  }
  const optionLabel = toOptionLabel(option).trim().toLowerCase();
  const answerLabel = toText(correctAnswer, '').trim().toLowerCase();
  if (optionLabel && answerLabel && optionLabel === answerLabel) {
    return true;
  }
  if (option && typeof option === 'object') {
    const eng = toText(option.english, '').trim().toLowerCase();
    const izon = toText(option.izon, '').trim().toLowerCase();
    if (answerLabel && (eng === answerLabel || izon === answerLabel)) {
      return true;
    }
  }
  return false;
}

// Return a clean dialect string when real data exists, or null.
// Never guess or invent a dialect label.
export function normalizeDialect(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    if (lower === 'null' || lower === 'undefined' || lower === 'unknown' || lower === 'n/a') {
      return null;
    }
    return trimmed;
  }
  if (typeof val === 'object') {
    const extracted = toText(val.name || val.label || val.dialect || '', '').trim();
    return extracted ? normalizeDialect(extracted) : null;
  }
  return null;
}

// Normalize user and reference answers for forgiving, diacritic-aware grading.
export function normalizeAnswer(val) {
  return toText(val, '')
    .toLowerCase()
    .replace(/[.,!?;:"'`’“”()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

