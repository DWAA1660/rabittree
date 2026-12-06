import React from 'react';
import { useLocation } from 'react-router-dom';
import { HelpCircle, Info, X } from 'lucide-react';
import { getHelpGuideForPath } from '@rabbittree/shared';

interface PageHelpBannerProps {
  visible: boolean;
  onHide: () => void;
  onOpenHelp: () => void;
}

export function PageHelpBanner({ visible, onHide, onOpenHelp }: PageHelpBannerProps) {
  const { pathname } = useLocation();
  if (!visible) return null;

  const guide = getHelpGuideForPath(pathname);

  return (
    <div className="no-print mb-5 rounded-2xl bg-[#EDF6F0] border border-[#B7E4C7] px-4 py-3 flex items-start justify-between gap-3">
      <div className="flex items-start gap-2.5 text-xs text-[#1B4332] min-w-0">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#2D6A4F]" />
        <div className="min-w-0">
          <span className="font-bold">{guide.title}: </span>
          <span className="text-[#2D6A4F]">{guide.shortDescription}</span>
          <button
            onClick={onOpenHelp}
            className="ml-2 inline-flex items-center gap-1 font-bold underline hover:text-[#143326] cursor-pointer"
          >
            <HelpCircle className="w-3 h-3" /> Step-by-step guide
          </button>
        </div>
      </div>
      <button
        onClick={onHide}
        title="Hide page tips (re-enable anytime from the Help button)"
        className="text-[#2D6A4F] hover:text-[#1B4332] p-0.5 rounded cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
