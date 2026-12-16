import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenDownloadHub?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ onOpenDownloadHub }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'accepted') return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    if (onOpenDownloadHub) {
      onOpenDownloadHub();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] px-2.5 py-1 text-xs font-semibold text-[#1B5E3A] transition-colors hover:border-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#34D399] dark:hover:bg-[#1B2D24]"
      >
        <Download className="h-3.5 w-3.5" />
        {isIOS ? 'Install on iPhone' : 'Get App'}
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 dark:border-[#24382D] dark:bg-[#14221B]">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-lg font-semibold text-[#112219] dark:text-[#EDF4EF]">
                Install Lorek on iPhone &amp; iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close instructions"
                className="text-[#52635A] hover:text-[#112219] dark:text-[#9BB0A3]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-3 list-inside list-decimal space-y-1.5 text-sm text-[#52635A] dark:text-[#9BB0A3]">
              <li>Tap the <strong>Share</strong> button in your Safari toolbar.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#1B5E3A] py-2 text-sm font-semibold text-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
