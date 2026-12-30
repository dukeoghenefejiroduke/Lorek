import React, { useMemo, useState } from 'react';
import { Bookmark, Search, Volume2, X } from 'lucide-react';
import { LanguageCode, PronunciationRule, VocabItem } from '../types/lorek';
import { speakPhrase } from '../utils/speech';

interface PhrasebookViewProps {
  activeLang: LanguageCode;
  vocab: VocabItem[];
  pronunciationRules: PronunciationRule[];
  bookmarkedWordIds: string[];
  onToggleBookmark: (wordId: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All Words',
  greetings: 'Greetings',
  family: 'Family',
  food: 'Food & Kitchen',
  nature: 'River & Nature',
  everyday: 'Everyday',
  work: 'Work & Trade',
  grammar: 'Grammar',
  home: 'Home',
  numbers: 'Numbers',
  review: 'Review',
  travel: 'Travel',
  descriptions: 'Descriptions',
  conversation: 'Conversation',
  basics: 'Basics',
  nouns: 'Nouns',
  body: 'Body',
  saved: 'Saved'
};

function formatCategoryLabel(cat: string): string {
  const key = cat.toLowerCase();
  return CATEGORY_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

const INITIAL_VISIBLE = 60;

export const PhrasebookView: React.FC<PhrasebookViewProps> = ({
  activeLang,
  vocab,
  pronunciationRules,
  bookmarkedWordIds,
  onToggleBookmark
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);

  const categories = useMemo(() => {
    const present = Array.from(
      new Set(vocab.map((item) => (item.category || '').trim().toLowerCase()).filter(Boolean))
    ).sort();
    return [
      { id: 'all', label: 'All Words' },
      ...present.map((id) => ({ id, label: formatCategoryLabel(id) })),
      { id: 'saved', label: 'Saved' }
    ];
  }, [vocab]);

  const activeCategory = useMemo(
    () => (categories.some((c) => c.id === category) ? category : 'all'),
    [categories, category]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vocab.filter((item) => {
      if (activeCategory === 'saved' && !bookmarkedWordIds.includes(item.id)) {
        return false;
      }
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'saved' &&
        (item.category || '').toLowerCase() !== activeCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.word.toLowerCase().includes(q) ||
        item.english.toLowerCase().includes(q) ||
        item.howItSounds.toLowerCase().includes(q) ||
        (item.dialect || '').toLowerCase().includes(q)
      );
    });
  }, [vocab, activeCategory, query, bookmarkedWordIds]);

  const visibleItems = filtered.slice(0, visibleCount);
  const remaining = Math.max(0, filtered.length - visibleItems.length);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            {activeLang === 'OGBIA' ? 'Ogbia' : 'Izon'} Everyday Phrasebook
          </h1>
          <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
            Search by English meaning or native word. Tap the speaker icon to hear a plain pronunciation guide.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52635A] dark:text-[#9BB0A3]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search water, greeting, beni..."
            className="w-full rounded-xl border border-[#DCE5DF] bg-[#FFFFFF] py-2.5 pl-10 pr-9 text-sm text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#EDF4EF]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#52635A] hover:text-[#112219] dark:text-[#9BB0A3]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#DCE5DF] pb-3 dark:border-[#24382D]">
        {categories.map((cat) => {
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setCategory(cat.id);
                setVisibleCount(INITIAL_VISIBLE);
              }}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#1B5E3A] text-white'
                  : 'text-[#52635A] hover:bg-[#EEF4F0] hover:text-[#112219] dark:text-[#9BB0A3] dark:hover:bg-[#1B2D24] dark:hover:text-[#EDF4EF]'
              }`}
            >
              {cat.label}
              {cat.id === 'saved' && bookmarkedWordIds.length > 0 ? ` (${bookmarkedWordIds.length})` : ''}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Word List */}
        <div className="space-y-3 lg:col-span-8">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-8 text-center dark:border-[#24382D] dark:bg-[#14221B]">
              <p className="text-base font-medium text-[#112219] dark:text-[#EDF4EF]">
                No matching words found
              </p>
              <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
                Try clearing your search or switching back to All Words.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-[#52635A] dark:text-[#9BB0A3]">
                <span>
                  Showing <strong className="font-mono-num text-[#112219] dark:text-[#EDF4EF]">{visibleItems.length}</strong> of{' '}
                  <strong className="font-mono-num text-[#112219] dark:text-[#EDF4EF]">{filtered.length}</strong>{' '}
                  {filtered.length === 1 ? 'word' : 'words'}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {visibleItems.map((item) => {
                  const isSaved = bookmarkedWordIds.includes(item.id);
                  return (
                    <article
                      key={item.id}
                      className="flex flex-col justify-between rounded-xl border border-[#DCE5DF] bg-[#FFFFFF] p-4 dark:border-[#24382D] dark:bg-[#14221B]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                            {item.dialect ? `${item.category} · ${item.dialect}` : item.category}
                          </p>
                          <h3 className="mt-1 text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                            {item.word}
                          </h3>
                          <p className="text-sm font-medium text-[#1B5E3A] dark:text-[#34D399]">
                            {item.english}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => speakPhrase(item.word, item.howItSounds)}
                            aria-label={`Listen to ${item.word}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE5DF] text-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:text-[#34D399] dark:hover:bg-[#1B2D24]"
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(item.id)}
                            aria-label={isSaved ? 'Remove from saved' : 'Save phrase'}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                              isSaved
                                ? 'border-[#B45309] bg-[#FEF9EE] text-[#B45309] dark:border-[#FBBF24] dark:bg-[#231B0E] dark:text-[#FBBF24]'
                                : 'border-[#DCE5DF] text-[#52635A] hover:text-[#112219] dark:border-[#24382D] dark:text-[#9BB0A3]'
                            }`}
                          >
                            <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 border-t border-[#EDF2EE] pt-2.5 text-xs text-[#52635A] dark:border-[#24382D] dark:text-[#9BB0A3]">
                        <p>
                          How it sounds: <span className="font-medium text-[#112219] dark:text-[#EDF4EF]">{item.howItSounds}</span>
                        </p>
                        {item.example && (
                          <p className="mt-1 italic text-[#52635A] dark:text-[#9BB0A3]">
                            “{item.example}”
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {remaining > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + INITIAL_VISIBLE)}
                    className="rounded-lg border border-[#1B5E3A] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#1B5E3A] transition-colors hover:bg-[#1B5E3A] hover:text-white dark:border-[#34D399] dark:bg-[#14221B] dark:text-[#34D399] dark:hover:bg-[#1B5E3A] dark:hover:text-white"
                  >
                    Show {Math.min(INITIAL_VISIBLE, remaining)} more
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filtered.length)}
                    className="rounded-lg px-3 py-2 text-xs font-medium text-[#52635A] underline underline-offset-4 hover:text-[#112219] dark:text-[#9BB0A3] dark:hover:text-[#EDF4EF]"
                  >
                    Show all {filtered.length}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Plain-English Sound Guide Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-5 dark:border-[#24382D] dark:bg-[#14221B]">
            <h2 className="font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
              How to Say Special Letters
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
              No confusing phonetic symbols — just familiar English sounds and everyday mouth tips.
            </p>

            <div className="mt-4 divide-y divide-[#EDF2EE] dark:divide-[#24382D]">
              {pronunciationRules.map((rule) => (
                <div key={rule.symbol} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-semibold text-[#1B5E3A] dark:text-[#34D399]">
                      {rule.symbol} · {rule.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakPhrase(rule.exampleWord, rule.exampleSoundsLike)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1B5E3A] dark:text-[#34D399]"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {rule.exampleWord}
                    </button>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#112219] dark:text-[#EDF4EF]">
                    {rule.soundsLike}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                    {rule.mouthTip} Example: “{rule.exampleWord}” ({rule.exampleSoundsLike}) = {rule.exampleMeaning}.
                  </p>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
