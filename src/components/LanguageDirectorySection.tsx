import React from 'react';
import { ArrowRight, BookOpenCheck, Globe2, HeartHandshake } from 'lucide-react';
import { LanguageCode, LanguageMeta } from '../types/lorek';

interface LanguageDirectorySectionProps {
  languages: LanguageMeta[];
  activeLang: LanguageCode;
  onOpenCourse: (langCode: LanguageCode) => void;
  onHelpPreserve: (langCode: string) => void;
}

export const LanguageDirectorySection: React.FC<LanguageDirectorySectionProps> = ({
  languages,
  activeLang,
  onOpenCourse,
  onHelpPreserve
}) => {
  if (!languages || languages.length === 0) return null;

  return (
    <section className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 sm:p-8 dark:border-[#24382D] dark:bg-[#14221B]">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EDF2EE] pb-5 dark:border-[#24382D]">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">
            <Globe2 className="h-3.5 w-3.5" />
            Beyond Mainstream Translators
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            Languages Not Supported on Google Translate
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
            Built from original Nigerian community dictionaries and family wisdom — starting with Izon and Ogbia and welcoming languages across Nigeria, with unlimited mistake-friendly practice and zero heart lockouts.
          </p>
        </div>

        <p className="font-mono-num text-xs font-medium text-[#1B5E3A] dark:text-[#34D399]">
          {languages.filter((l) => l.status === 'live').length} guided courses ·{' '}
          {languages.length} heritage tongues
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {languages.map((lang) => {
          const isLive = lang.status === 'live';
          const isActive = isLive && lang.code === activeLang;

          return (
            <article
              key={lang.code}
              className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                isActive
                  ? 'border-[#1B5E3A] bg-[#EEF4F0]/60 dark:border-[#34D399] dark:bg-[#1B2D24]/60'
                  : 'border-[#DCE5DF] bg-[#F7F9F7] dark:border-[#24382D] dark:bg-[#0D1612]'
              }`}
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                  {isLive ? 'Live Course' : 'Community Archive'} · {lang.region.split(',')[0]}
                </p>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    {lang.name}
                  </h3>
                  <span className="text-xs text-[#52635A] dark:text-[#9BB0A3]">
                    “{lang.greeting}”
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
                  {lang.description}
                </p>
              </div>

              <div className="mt-4 border-t border-[#DCE5DF] pt-3 dark:border-[#24382D]">
                {isLive ? (
                  <button
                    type="button"
                    onClick={() => onOpenCourse(lang.code as LanguageCode)}
                    className="inline-flex w-full items-center justify-between text-xs font-semibold text-[#1B5E3A] hover:underline dark:text-[#34D399]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpenCheck className="h-3.5 w-3.5" />
                      {isActive ? 'Open Active Course' : `Switch & Learn ${lang.name}`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onHelpPreserve(lang.code)}
                    className="inline-flex w-full items-center justify-between text-xs font-semibold text-[#B45309] hover:underline dark:text-[#FBBF24]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <HeartHandshake className="h-3.5 w-3.5" />
                      Help Preserve {lang.name}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
