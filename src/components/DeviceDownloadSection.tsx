import React, { useState } from 'react';
import {
  Check,
  Download,
  FileDown,
  Laptop,
  Share,
  Smartphone,
  Tablet,
  X
} from 'lucide-react';
import { DevicePlatform, usePWAInstall } from '../hooks/usePWAInstall';
import { LanguageCode, PronunciationRule, ProverbItem, VocabItem } from '../types/lorek';
import { downloadOfflinePhrasebook } from '../utils/offlineDownload';

interface DeviceDownloadSectionProps {
  activeLang: LanguageCode;
  vocab: VocabItem[];
  proverbs: ProverbItem[];
  pronunciationRules?: PronunciationRule[];
}

export const DeviceDownloadSection: React.FC<DeviceDownloadSectionProps> = ({
  activeLang,
  vocab,
  proverbs,
  pronunciationRules = []
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [guidePlatform, setGuidePlatform] = useState<DevicePlatform | null>(null);
  const [downloadedOffline, setDownloadedOffline] = useState(false);

  const handleInstallAction = async (platform: DevicePlatform) => {
    if (platform !== 'ios' && isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') return;
    }
    setGuidePlatform(platform);
  };

  const handleOfflineFile = () => {
    downloadOfflinePhrasebook(activeLang, vocab, proverbs, pronunciationRules);
    setDownloadedOffline(true);
    setTimeout(() => setDownloadedOffline(false), 3000);
  };

  const recommendedLabel = isIOS
    ? 'Your device: iPhone / iPad'
    : isAndroid
      ? 'Your device: Android'
      : 'Your device: Desktop / Laptop';

  return (
    <section
      id="download-app"
      className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 sm:p-8 dark:border-[#24382D] dark:bg-[#14221B]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">
            Available on Every Device · {recommendedLabel}
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#112219] sm:text-3xl dark:text-[#EDF4EF]">
            Download &amp; Install Lorek
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#52635A] dark:text-[#9BB0A3]">
            Keep your lessons and phrasebook right on your home screen or desktop — ready even when internet signal is weak.
          </p>
        </div>

        {isInstalled && (
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1B5E3A] dark:text-[#34D399]">
            <Check className="h-4 w-4" />
            App installed on this device
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Android Phones & Tablets */}
        <div className="flex flex-col justify-between rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-5 dark:border-[#24382D] dark:bg-[#0D1612]">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF4F0] text-[#1B5E3A] dark:bg-[#1B2D24] dark:text-[#34D399]">
              <Smartphone className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-semibold text-[#112219] dark:text-[#EDF4EF]">
              Android Phone &amp; Tablet
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
              Install straight from Chrome onto your home screen with offline lesson support.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleInstallAction('android')}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1B5E3A] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#154A2E]"
          >
            <Download className="h-3.5 w-3.5" />
            {isInstallable && isAndroid ? 'Install Android App' : 'Get for Android'}
          </button>
        </div>

        {/* iPhone & iPad */}
        <div className="flex flex-col justify-between rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-5 dark:border-[#24382D] dark:bg-[#0D1612]">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF4F0] text-[#1B5E3A] dark:bg-[#1B2D24] dark:text-[#34D399]">
              <Tablet className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-semibold text-[#112219] dark:text-[#EDF4EF]">
              iPhone &amp; iPad (iOS)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
              Add Lorek to your iPhone or iPad Home Screen via Safari in two quick taps.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleInstallAction('ios')}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1B5E3A] bg-[#FFFFFF] px-3.5 py-2.5 text-xs font-semibold text-[#1B5E3A] transition-colors hover:bg-[#1B5E3A] hover:text-white dark:border-[#34D399] dark:bg-[#14221B] dark:text-[#34D399] dark:hover:bg-[#1B5E3A] dark:hover:text-white"
          >
            <Share className="h-3.5 w-3.5" />
            Get for iPhone &amp; iPad
          </button>
        </div>

        {/* Windows, Mac & Linux */}
        <div className="flex flex-col justify-between rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-5 dark:border-[#24382D] dark:bg-[#0D1612]">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF4F0] text-[#1B5E3A] dark:bg-[#1B2D24] dark:text-[#34D399]">
              <Laptop className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-semibold text-[#112219] dark:text-[#EDF4EF]">
              Windows, Mac &amp; Linux
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
              Run Lorek as a dedicated desktop app window via Chrome, Edge, or Mac Safari.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleInstallAction('desktop')}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1B5E3A] bg-[#FFFFFF] px-3.5 py-2.5 text-xs font-semibold text-[#1B5E3A] transition-colors hover:bg-[#1B5E3A] hover:text-white dark:border-[#34D399] dark:bg-[#14221B] dark:text-[#34D399] dark:hover:bg-[#1B5E3A] dark:hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            {isInstallable && !isAndroid && !isIOS ? 'Install Desktop App' : 'Get for Desktop'}
          </button>
        </div>

        {/* Universal Offline Pocket File */}
        <div className="flex flex-col justify-between rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-5 dark:border-[#24382D] dark:bg-[#0D1612]">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FEF9EE] text-[#B45309] dark:bg-[#231B0E] dark:text-[#FBBF24]">
              <FileDown className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-semibold text-[#112219] dark:text-[#EDF4EF]">
              Offline Pocket File
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
              Download a single {activeLang === 'OGBIA' ? 'Ogbia' : 'Izon'} phrasebook &amp; proverb guide for any device.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOfflineFile}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#B45309] bg-[#FFFFFF] px-3.5 py-2.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#B45309] hover:text-white dark:border-[#FBBF24] dark:bg-[#14221B] dark:text-[#FBBF24] dark:hover:bg-[#B45309] dark:hover:text-white"
          >
            {downloadedOffline ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Phrasebook Downloaded
              </>
            ) : (
              <>
                <FileDown className="h-3.5 w-3.5" />
                Download Offline Guide
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline Step-by-Step Install Instructions Drawer */}
      {guidePlatform && (
        <div className="mt-5 rounded-xl border border-[#1B5E3A]/30 bg-[#EEF4F0] p-5 dark:border-[#34D399]/30 dark:bg-[#1B2D24]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#112219] dark:text-[#EDF4EF]">
                {guidePlatform === 'ios'
                  ? 'How to Install Lorek on iPhone & iPad'
                  : guidePlatform === 'android'
                    ? 'How to Install Lorek on Android'
                    : 'How to Install Lorek on Windows, Mac & Chromebook'}
              </h3>

              {guidePlatform === 'ios' && (
                <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-[#112219] dark:text-[#EDF4EF]">
                  <li>Open this page in <strong>Safari</strong> on your iPhone or iPad.</li>
                  <li>Tap the <strong>Share</strong> icon (square with an upward arrow) in the toolbar.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>
                </ol>
              )}

              {guidePlatform === 'android' && (
                <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-[#112219] dark:text-[#EDF4EF]">
                  <li>Open this page in <strong>Google Chrome</strong> or <strong>Edge</strong> on Android.</li>
                  <li>Tap the <strong>⋮</strong> menu in the top-right corner of your browser.</li>
                  <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> to keep Lorek on your phone.</li>
                </ol>
              )}

              {guidePlatform === 'desktop' && (
                <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-[#112219] dark:text-[#EDF4EF]">
                  <li>In <strong>Chrome</strong> or <strong>Edge</strong>, click the <strong>Install icon</strong> on the right side of the address bar (or open Menu → Save and Share → Install Lorek).</li>
                  <li>On <strong>Mac Safari</strong>, choose <strong>File → Add to Dock…</strong> to launch Lorek like a native Mac app.</li>
                </ol>
              )}
            </div>

            <button
              type="button"
              onClick={() => setGuidePlatform(null)}
              aria-label="Close instructions"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] text-[#52635A] hover:text-[#112219] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#9BB0A3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
