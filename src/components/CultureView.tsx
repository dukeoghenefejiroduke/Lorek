import React, { useEffect, useState } from 'react';
import { Check, Send, Volume2 } from 'lucide-react';
import attireImg from '../assets/images/culture_izon_attire_1797416583190.jpg';
import elderImg from '../assets/images/culture_elder_wisdom_1797416583696.jpg';
import riverImg from '../assets/images/hero_niger_delta_river_1797416583400.jpg';
import { ContributionEntry, CultureStory, LanguageCode, ProverbItem } from '../types/lorek';
import { speakPhrase } from '../utils/speech';

interface CultureViewProps {
  activeLang: LanguageCode;
  initialContribLang?: string;
  proverbs: ProverbItem[];
  stories: CultureStory[];
  contributions: ContributionEntry[];
  onContributionAdded: (entry: ContributionEntry) => void;
}

const IMAGE_MAP: Record<CultureStory['imageKey'], string> = {
  attire: attireImg,
  elder: elderImg,
  river: riverImg
};

const DIALECT_OPTIONS: Record<string, string[]> = {
  IZON: ['Kolokuma', 'Mein', 'Tarakiri'],
  OGBIA: ['Kolo', 'Oloibiri', 'Anyibul']
};

export const CultureView: React.FC<CultureViewProps> = ({
  activeLang,
  initialContribLang,
  proverbs,
  stories,
  contributions,
  onContributionAdded
}) => {
  const [languageCode, setLanguageCode] = useState<string>(initialContribLang || 'EPIE');
  const [dialect, setDialect] = useState<string>('');

  useEffect(() => {
    if (initialContribLang) {
      setLanguageCode(initialContribLang);
      setDialect('');
    }
  }, [initialContribLang]);
  const [phrase, setPhrase] = useState('');
  const [englishMeaning, setEnglishMeaning] = useState('');
  const [howItSounds, setHowItSounds] = useState('');
  const [contextNote, setContextNote] = useState('');
  const [contributorName, setContributorName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [failedImgIds, setFailedImgIds] = useState<Record<string, boolean>>({});

  const availableDialects = DIALECT_OPTIONS[languageCode] || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phrase.trim() || !englishMeaning.trim()) {
      setFeedback('Please share both the native phrase and its English meaning.');
      return;
    }

    setSubmitting(true);
    setFeedback('');

    try {
      const resp = await fetch('/api/contributions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          languageCode,
          dialect: dialect || undefined,
          phrase,
          englishMeaning,
          howItSounds,
          contextNote,
          contributorName
        })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback(data.error || 'Could not save your phrase just now.');
      } else {
        onContributionAdded(data.contribution as ContributionEntry);
        setPhrase('');
        setEnglishMeaning('');
        setHowItSounds('');
        setContextNote('');
        setDialect('');
        setFeedback('Thank you — Nua! Your phrase has been submitted for moderation review before going live.');
      }
    } catch {
      setFeedback('Unable to submit right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
          Heritage, Proverbs & Family Respect
        </h1>
        <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
          Stories, traditional greetings, and proverbs across Izon, Ogbia, and Epie communities.
        </p>
      </div>

      {/* Cultural Stories */}
      <section className="grid gap-6 md:grid-cols-3">
        {stories.map((story) => (
          <article
            key={story.id}
            className="flex flex-col overflow-hidden rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] dark:border-[#24382D] dark:bg-[#14221B]"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-[#183828]">
              {!failedImgIds[story.id] ? (
                <img
                  src={IMAGE_MAP[story.imageKey]}
                  alt={story.title}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedImgIds((prev) => ({ ...prev, [story.id]: true }))}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-end bg-gradient-to-br from-[#1B5E3A] to-[#0D2B1D] p-5 text-white">
                  <p className="font-display text-lg font-semibold">{story.category}</p>
                </div>
              )}
            </div>

            <div className="flex flex-1 flex-col p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                {story.category} · {story.lang === 'ALL' ? 'Izon & Ogbia' : story.lang}
              </p>
              <h2 className="mt-1.5 font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                {story.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
                {story.details}
              </p>
            </div>
          </article>
        ))}
      </section>

      {/* Proverbs & Elder Sayings */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            Proverbs & Elder Sayings ({activeLang === 'OGBIA' ? 'Ogbia & Izon' : 'Izon & Ogbia'})
          </h2>
          <p className="text-sm text-[#52635A] dark:text-[#9BB0A3]">
            Read the literal words, the deeper wisdom, and when families use each saying at home.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {proverbs.map((prov) => (
            <article
              key={prov.id}
              className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-5 dark:border-[#24382D] dark:bg-[#14221B]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                    {prov.lang} · {prov.category}
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    “{prov.native}”
                  </h3>
                  <p className="mt-0.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                    How it sounds: {prov.howItSounds}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => speakPhrase(prov.native, prov.howItSounds)}
                  aria-label={`Hear proverb ${prov.native}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE5DF] text-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:text-[#34D399] dark:hover:bg-[#1B2D24]"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-[#EDF2EE] pt-3 text-sm dark:border-[#24382D]">
                <p className="text-[#112219] dark:text-[#EDF4EF]">
                  <span className="font-semibold">Literal:</span> {prov.literal}
                </p>
                <p className="text-[#52635A] dark:text-[#9BB0A3]">
                  <span className="font-semibold text-[#112219] dark:text-[#EDF4EF]">Meaning:</span> {prov.meaning}
                </p>
                <p className="text-xs text-[#1B5E3A] dark:text-[#34D399]">
                  When to use it: {prov.whenToUse}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Help Preserve a Phrase */}
      <section className="grid gap-6 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 sm:p-8 lg:grid-cols-12 dark:border-[#24382D] dark:bg-[#14221B]">
        <div className="lg:col-span-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
            Community Preservation · Epie · Ogbia · Izon
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            Help Preserve a Family Phrase
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
            Know a greeting, kitchen word, or blessing from your grandparents in Epie, Nembe, Ogbia, or Izon? Add it below so younger learners can practice it too.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                Language
                <select
                  value={languageCode}
                  onChange={(e) => {
                    setLanguageCode(e.target.value);
                    setDialect('');
                  }}
                  className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                >
                  <option value="EPIE">Epie-Atissa</option>
                  <option value="OGBIA">Ogbia</option>
                  <option value="IZON">Izon</option>
                  <option value="NEMBE">Nembe</option>
                  <option value="KALABARI">Kalabari</option>
                  <option value="OKRIKA">Okrika</option>
                  <option value="ENGENNI">Engenni</option>
                  <option value="ZARAMA">Zarama</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                Your First Name (optional)
                <input
                  type="text"
                  value={contributorName}
                  onChange={(e) => setContributorName(e.target.value)}
                  placeholder="e.g. Pere or Ada"
                  className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                />
              </label>
            </div>

            {availableDialects.length > 0 && (
              <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                Dialect (optional)
                <select
                  value={dialect}
                  onChange={(e) => setDialect(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                >
                  <option value="">Not specified</option>
                  {availableDialects.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                Phrase in Home Language
                <input
                  type="text"
                  required
                  value={phrase}
                  onChange={(e) => setPhrase(e.target.value)}
                  placeholder="e.g. Meyi"
                  className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                />
              </label>

              <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                English Meaning
                <input
                  type="text"
                  required
                  value={englishMeaning}
                  onChange={(e) => setEnglishMeaning(e.target.value)}
                  placeholder="e.g. Thank you"
                  className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                />
              </label>
            </div>

            <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
              How It Sounds (optional)
              <input
                type="text"
                value={howItSounds}
                onChange={(e) => setHowItSounds(e.target.value)}
                placeholder="e.g. Meh-yee"
                className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
              />
            </label>

            <label className="block text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
              When Families Say It (optional)
              <input
                type="text"
                value={contextNote}
                onChange={(e) => setContextNote(e.target.value)}
                placeholder="e.g. Greeting an auntie or grandfather"
                className="mt-1 w-full rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-2 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
              />
            </label>

            {feedback && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B5E3A] dark:text-[#34D399]">
                <Check className="h-4 w-4" />
                {feedback}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#154A2E] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Submitting...' : 'Submit for Review'}
            </button>
          </form>
        </div>

        {/* Live Community Contributions */}
        <div className="space-y-3 lg:col-span-6">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[#52635A] dark:text-[#9BB0A3]">
            Recent Community Notes
          </h3>
          <div className="space-y-3">
            {contributions.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 dark:border-[#24382D] dark:bg-[#0D1612]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                      {entry.languageCode} · Shared by {entry.contributorName}
                    </p>
                    <p className="mt-1 text-lg font-semibold text-[#112219] dark:text-[#EDF4EF]">
                      {entry.phrase} —{' '}
                      <span className="text-[#1B5E3A] dark:text-[#34D399]">{entry.englishMeaning}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                      How it sounds: {entry.howItSounds}
                    </p>
                    {entry.contextNote && (
                      <p className="mt-1 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                        {entry.contextNote}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakPhrase(entry.phrase, entry.howItSounds)}
                    aria-label={`Hear ${entry.phrase}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] text-[#1B5E3A] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#34D399]"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
