import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Bookmark, Check, Copy, History, Volume2 } from 'lucide-react';
import { LanguageCode, SavedTranslation, TranslationResponse, VocabItem } from '../types/lorek';
import { speakPhrase } from '../utils/speech';

interface TranslatorViewProps {
  activeLang: LanguageCode;
  vocab?: VocabItem[];
  savedHistory: SavedTranslation[];
  onSaveTranslation: (entry: SavedTranslation) => void;
}

function offlineLookup(text: string, from: string, to: string, vocab: VocabItem[]): TranslationResponse | null {
  const normalized = text.trim().toLowerCase().replace(/[?.!,]/g, '');
  if (!normalized || vocab.length === 0) return null;

  const targetLang = from === 'EN' ? to : from;
  const pool = vocab.filter((item) => item.lang === targetLang);
  const candidates = pool.length > 0 ? pool : vocab;

  const match = candidates.find((item) => {
    const src = (from === 'EN' ? item.english : item.word).toLowerCase().replace(/[?.!,]/g, '');
    return src === normalized || src.includes(normalized) || normalized.includes(src);
  });

  if (!match) return null;
  const translated = from === 'EN' ? match.word : match.english;
  return {
    translated,
    howItSounds: match.howItSounds,
    alternatives: [],
    wordBreakdown: [
      {
        source: text.trim(),
        target: translated,
        note: match.dialect ? `Offline dictionary match (${match.dialect})` : 'Offline dictionary match'
      }
    ],
    wordOrderTip:
      to === 'IZON'
        ? 'Offline match from your cached phrasebook. Izon often places verbs near the end of a sentence.'
        : 'Offline match from your cached phrasebook.',
    unknownWords: []
  };
}

const STARTER_PHRASES = [
  'Good morning',
  'How are you?',
  'Please give me water',
  'My name is Ebi',
  'Thank you'
];

export const TranslatorView: React.FC<TranslatorViewProps> = ({
  activeLang,
  vocab = [],
  savedHistory,
  onSaveTranslation
}) => {
  const [fromLang, setFromLang] = useState<string>('EN');
  const [toLang, setToLang] = useState<string>(activeLang);
  const [inputText, setInputText] = useState<string>('Good morning');
  const [result, setResult] = useState<TranslationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [showAlternatives, setShowAlternatives] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const skipNextAutoTranslateRef = useRef<boolean>(false);

  // Keep target or source synced when user toggles active dialect in toolbar
  useEffect(() => {
    if (fromLang === 'EN') {
      setToLang(activeLang);
    } else {
      setFromLang(activeLang);
    }
  }, [activeLang]);

  const runTranslate = async (override?: { text: string; from: string; to: string }) => {
    const text = (override?.text ?? inputText).trim();
    const from = override?.from ?? fromLang;
    const to = override?.to ?? toLang;
    if (!text) return;

    setLoading(true);
    setErrorMsg('');
    setShowAlternatives(false);
    setSavedNotice(false);

    try {
      const resp = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, from, to })
      });
      const data = await resp.json();
      if (!resp.ok) {
        const localMatch = offlineLookup(text, from, to, vocab);
        if (localMatch) {
          setResult(localMatch);
        } else {
          setErrorMsg(data.error || 'Could not translate that phrase yet.');
        }
      } else {
        setResult(data as TranslationResponse);
      }
    } catch {
      const localMatch = offlineLookup(text, from, to, vocab);
      if (localMatch) {
        setResult(localMatch);
        setErrorMsg('Showing offline match from your cached phrasebook.');
      } else {
        setErrorMsg('Unable to reach the translator right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (skipNextAutoTranslateRef.current) {
      skipNextAutoTranslateRef.current = false;
      return;
    }
    runTranslate({ text: inputText, from: fromLang, to: toLang });
  }, [toLang]);

  const handleSwap = () => {
    const nextFrom = toLang;
    const nextTo = fromLang;
    const nextText = result?.translated ? result.translated : inputText;

    skipNextAutoTranslateRef.current = true;
    setFromLang(nextFrom);
    setToLang(nextTo);
    setInputText(nextText);
    runTranslate({ text: nextText, from: nextFrom, to: nextTo });
  };

  const handleCopy = async () => {
    if (!result?.translated) return;
    let didCopy = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(result.translated);
        didCopy = true;
      }
    } catch {
      didCopy = false;
    }
    if (!didCopy) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = result.translated;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        didCopy = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        didCopy = false;
      }
    }
    if (didCopy) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleBookmark = () => {
    if (!result?.translated) return;
    onSaveTranslation({
      id: `tr-${Date.now()}`,
      source: inputText.trim(),
      translated: result.translated,
      howItSounds: result.howItSounds,
      from: fromLang,
      to: toLang,
      savedAt: new Date().toISOString()
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleChooseAlternative = (alt: string) => {
    if (!result) return;
    setResult({ ...result, translated: alt });
  };

  const formatLangLabel = (code: string) => {
    if (code === 'EN') return 'English';
    if (code === 'OGBIA') return 'Ogbia (Agholo)';
    return 'Izon (Kolokuma)';
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
          Everyday Family Translator
        </h1>
        <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
          Translate everyday phrases between English and {activeLang === 'OGBIA' ? 'Ogbia' : 'Izon'} with simple word-order notes.
        </p>
      </div>

      {/* Starter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
          Try asking:
        </span>
        {STARTER_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => {
              setFromLang('EN');
              setToLang(activeLang);
              setInputText(phrase);
              runTranslate({ text: phrase, from: 'EN', to: activeLang });
            }}
            className="rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#112219] transition-colors hover:border-[#1B5E3A] hover:text-[#1B5E3A] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#EDF4EF] dark:hover:border-[#34D399]"
          >
            “{phrase}”
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Translator Card */}
        <div className="space-y-5 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 lg:col-span-8 dark:border-[#24382D] dark:bg-[#14221B]">
          {/* Direction Swap Header */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] px-4 py-2.5 dark:border-[#24382D] dark:bg-[#0D1612]">
            <span className="text-sm font-semibold text-[#112219] dark:text-[#EDF4EF]">
              {formatLangLabel(fromLang)}
            </span>
            <button
              type="button"
              onClick={handleSwap}
              aria-label="Swap languages"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1B5E3A] transition-colors hover:bg-[#EEF4F0] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#34D399]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Swap
            </button>
            <span className="text-sm font-semibold text-[#1B5E3A] dark:text-[#34D399]">
              {formatLangLabel(toLang)}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runTranslate();
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`Type a phrase in ${formatLangLabel(fromLang)}...`}
              className="w-full rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 text-base text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
            />
            <div className="flex items-center justify-between gap-3">
              {errorMsg ? (
                <p className="text-xs font-medium text-[#DC2626] dark:text-[#F87171]">{errorMsg}</p>
              ) : (
                <p className="text-xs text-[#52635A] dark:text-[#9BB0A3]">
                  Short everyday phrases work best.
                </p>
              )}
              <button
                type="submit"
                disabled={loading || !inputText.trim()}
                className="rounded-lg bg-[#1B5E3A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#154A2E] disabled:opacity-50"
              >
                {loading ? 'Translating...' : 'Translate'}
              </button>
            </div>
          </form>

          {/* Translation Output */}
          {result && (
            <div className="space-y-4 border-t border-[#DCE5DF] pt-5 dark:border-[#24382D]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-[#52635A] dark:text-[#9BB0A3]">
                    {formatLangLabel(toLang)} Translation
                  </p>
                  <p className="mt-1 font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    {result.translated}
                  </p>
                  {result.howItSounds && (
                    <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
                      How it sounds: <span className="font-medium text-[#1B5E3A] dark:text-[#34D399]">{result.howItSounds}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => speakPhrase(result.translated, result.howItSounds)}
                    aria-label="Listen to translation"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE5DF] px-3 text-xs font-medium text-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:text-[#34D399] dark:hover:bg-[#1B2D24]"
                  >
                    <Volume2 className="h-4 w-4" />
                    Listen
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE5DF] px-3 text-xs font-medium text-[#52635A] hover:text-[#112219] dark:border-[#24382D] dark:text-[#9BB0A3]"
                  >
                    {copied ? <Check className="h-4 w-4 text-[#1B5E3A]" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleBookmark}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE5DF] px-3 text-xs font-medium text-[#B45309] hover:bg-[#FEF9EE] dark:border-[#24382D] dark:text-[#FBBF24] dark:hover:bg-[#231B0E]"
                  >
                    <Bookmark className={`h-4 w-4 ${savedNotice ? 'fill-current' : ''}`} />
                    {savedNotice ? 'Saved' : 'Save'}
                  </button>
                </div>
              </div>

              {result.alternatives.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAlternatives((prev) => !prev)}
                    className="text-xs font-semibold text-[#1B5E3A] underline underline-offset-4 dark:text-[#34D399]"
                  >
                    {showAlternatives
                      ? 'Hide other ways to say this'
                      : `See ${result.alternatives.length} alternative phrasing`}
                  </button>
                  {showAlternatives && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {result.alternatives.map((alt) => (
                        <button
                          key={alt}
                          type="button"
                          onClick={() => handleChooseAlternative(alt)}
                          className="rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3 py-1.5 text-sm font-medium text-[#112219] hover:border-[#1B5E3A] dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                        >
                          {alt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {result.wordBreakdown.length > 0 && (
                <div className="rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 dark:border-[#24382D] dark:bg-[#0D1612]">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#52635A] dark:text-[#9BB0A3]">
                    Word-by-Word Meaning
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-3">
                    {result.wordBreakdown.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] px-3 py-2 text-xs dark:border-[#24382D] dark:bg-[#14221B]"
                      >
                        <p className="font-semibold text-[#112219] dark:text-[#EDF4EF]">
                          {item.source} → {item.target}
                        </p>
                        <p className="mt-0.5 text-[#52635A] dark:text-[#9BB0A3]">{item.note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.wordOrderTip && (
                <p className="text-sm text-[#52635A] dark:text-[#9BB0A3]">
                  <span className="font-semibold text-[#112219] dark:text-[#EDF4EF]">Helpful tip:</span>{' '}
                  {result.wordOrderTip}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Saved Phrases History */}
        <aside className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-5 lg:col-span-4 dark:border-[#24382D] dark:bg-[#14221B]">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#1B5E3A] dark:text-[#34D399]" />
            <h2 className="font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
              Saved Translations
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#52635A] dark:text-[#9BB0A3]">
            Tap any saved phrase to replay it immediately.
          </p>

          <div className="mt-4 space-y-2.5">
            {savedHistory.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#DCE5DF] p-4 text-xs text-[#52635A] dark:border-[#24382D] dark:text-[#9BB0A3]">
                Press “Save” on any translation to keep handy family phrases here.
              </p>
            ) : (
              savedHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFromLang(item.from);
                    setToLang(item.to);
                    setInputText(item.source);
                    runTranslate({ text: item.source, from: item.from, to: item.to });
                  }}
                  className="w-full rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-3 text-left transition-colors hover:border-[#1B5E3A] dark:border-[#24382D] dark:bg-[#0D1612] dark:hover:border-[#34D399]"
                >
                  <p className="text-xs text-[#52635A] dark:text-[#9BB0A3]">
                    {item.from} → {item.to}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    {item.source}
                  </p>
                  <p className="text-sm font-medium text-[#1B5E3A] dark:text-[#34D399]">
                    {item.translated}
                  </p>
                </button>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
