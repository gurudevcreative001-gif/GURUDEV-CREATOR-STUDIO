import React, { useMemo } from 'react';
import type { CustomFontSettings } from '../types/design';
import { buildCustomFontFaceCss } from '../utils/customFontUtils';

interface CustomFontStyleInjectorProps {
  fontSettings?: CustomFontSettings;
  includeAllForPreview?: boolean;
}

/**
 * Injects sanitized @font-face rules for Admin-uploaded custom fonts (.ttf/.otf/.woff/.woff2).
 * Renders nothing when no custom fonts are configured.
 */
export const CustomFontStyleInjector: React.FC<CustomFontStyleInjectorProps> = ({
  fontSettings,
  includeAllForPreview = false,
}) => {
  const cssText = useMemo(
    () => buildCustomFontFaceCss(fontSettings, { includeAllForPreview }),
    [fontSettings, includeAllForPreview]
  );

  if (!cssText) return null;

  return <style id="gd-custom-fonts-style">{cssText}</style>;
};
