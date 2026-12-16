import React, { useState } from 'react';
import { Menu, Moon, Play, Sun, X } from 'lucide-react';
import { LanguageCode, LearnerGoal, NavTab } from '../types/lorek';
import { PWAInstallButton } from './PWAInstallButton';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onStartPractice: () => void;
  onOpenDownloadHub: () => void;
  activeLang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  goal: LearnerGoal;
  onChangeGoal: (goal: LearnerGoal) => void;
  isDark: boolean;
  onToggleDark: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'lessons', label: 'Lessons' },
  { id: 'phrasebook', label: 'Phrasebook' },
  { id: 'translator', label: 'Translator' },
  { id: 'culture', label: 'Culture' }
];

const GOALS: Array<{ id: LearnerGoal; label: string }> = [
  { id: 'elders', label: 'Speak with elders & family' },
  { id: 'everyday', label: 'Everyday conversation' },
  { id: 'proverbs', label: 'Understand proverbs' }
];

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onStartPractice,
  onOpenDownloadHub,
  activeLang,
  onChangeLang,
  goal,
  onChangeGoal,
  isDark,
  onToggleDark
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <div className="sticky top-0 z-40 border-b border-[#DCE5DF] bg-[#FFFFFF]/95 backdrop-blur-sm dark:border-[#24382D] dark:bg-[#14221B]/95">
      {/* Primary 3-Zone Navigation Header */}
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('today')}
          className="flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1B5E3A] font-display text-lg font-semibold text-white">
            L
          </span>
          <span className="font-display text-xl font-semibold tracking-tight text-[#112219] dark:text-[#EDF4EF]">
            Lorek
          </span>
        </button>

        {/* Zone 2: Single-Line Navigation Links */}
        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-[#1B5E3A] text-[#1B5E3A] dark:border-[#34D399] dark:text-[#34D399]'
                    : 'border-transparent text-[#52635A] hover:text-[#112219] dark:text-[#9BB0A3] dark:hover:text-[#EDF4EF]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary CTA + Mobile Toggle */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onStartPractice}
            className="hidden items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#1B5E3A] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#154A2E] sm:inline-flex"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Start 5-Min Practice
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DCE5DF] text-[#112219] md:hidden dark:border-[#24382D] dark:text-[#EDF4EF]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#DCE5DF] bg-[#FFFFFF] px-4 py-3 md:hidden dark:border-[#24382D] dark:bg-[#14221B]">
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                    active
                      ? 'bg-[#EEF4F0] text-[#1B5E3A] dark:bg-[#1B2D24] dark:text-[#34D399]'
                      : 'text-[#52635A] dark:text-[#9BB0A3]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onStartPractice();
              }}
              className="mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1B5E3A] px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Start 5-Min Practice
            </button>
          </div>
        </div>
      )}

      {/* Workspace Dialect & Comfort Toolbar */}
      <div className="border-t border-[#EDF2EE] bg-[#F7F9F7] dark:border-[#1E3026] dark:bg-[#0D1612]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
              Language:
            </span>
            <div className="inline-flex rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] p-0.5 dark:border-[#24382D] dark:bg-[#14221B]">
              <button
                type="button"
                onClick={() => onChangeLang('IZON')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  activeLang === 'IZON'
                    ? 'bg-[#1B5E3A] text-white'
                    : 'text-[#52635A] hover:text-[#112219] dark:text-[#9BB0A3] dark:hover:text-[#EDF4EF]'
                }`}
              >
                Izon · Kolokuma
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('OGBIA')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  activeLang === 'OGBIA'
                    ? 'bg-[#1B5E3A] text-white'
                    : 'text-[#52635A] hover:text-[#112219] dark:text-[#9BB0A3] dark:hover:text-[#EDF4EF]'
                }`}
              >
                Ogbia · Agholo
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="hidden items-center gap-2 text-xs text-[#52635A] sm:inline-flex dark:text-[#9BB0A3]">
              <span>Goal:</span>
              <select
                value={goal}
                onChange={(e) => onChangeGoal(e.target.value as LearnerGoal)}
                className="rounded-md border border-[#DCE5DF] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#EDF4EF]"
              >
                {GOALS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>

            <PWAInstallButton onOpenDownloadHub={onOpenDownloadHub} />

            <button
              type="button"
              onClick={onToggleDark}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] text-[#52635A] transition-colors hover:text-[#112219] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#9BB0A3] dark:hover:text-[#EDF4EF]"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
