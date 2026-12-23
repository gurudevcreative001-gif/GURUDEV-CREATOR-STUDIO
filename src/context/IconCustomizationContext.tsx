import React, { createContext, useContext } from 'react';
import type { IconBackgroundSettings } from '../types/design';
import {
  createDefaultIconBackgroundSettings,
  normalizeIconBackgroundSettings,
} from '../utils/iconBackgroundUtils';

const DEFAULT_VALUE = createDefaultIconBackgroundSettings();

const IconCustomizationContext = createContext<IconBackgroundSettings>(DEFAULT_VALUE);

export const IconCustomizationProvider: React.FC<{
  value?: IconBackgroundSettings | null;
  children: React.ReactNode;
}> = ({ value, children }) => {
  const normalized = value ? normalizeIconBackgroundSettings(value) : DEFAULT_VALUE;
  return (
    <IconCustomizationContext.Provider value={normalized}>
      {children}
    </IconCustomizationContext.Provider>
  );
};

export function useIconCustomization(): IconBackgroundSettings {
  return useContext(IconCustomizationContext);
}
