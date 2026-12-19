import React, { createContext, useContext, useEffect, useState } from 'react';
import { subscribeServiceLogos } from '../services/firebaseService';
import type { ServiceLogoRecord } from '../types/design';

interface ServiceLogosContextValue {
  serviceLogosById: Record<string, ServiceLogoRecord>;
  ready: boolean;
}

const ServiceLogosContext = createContext<ServiceLogosContextValue>({
  serviceLogosById: {},
  ready: false,
});

export const ServiceLogosProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [serviceLogosById, setServiceLogosById] = useState<Record<string, ServiceLogoRecord>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeServiceLogos(
      (logos) => {
        setServiceLogosById(logos);
        setReady(true);
      },
      () => {
        setReady(true);
      }
    );
    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <ServiceLogosContext.Provider value={{ serviceLogosById, ready }}>
      {children}
    </ServiceLogosContext.Provider>
  );
};

export function useServiceLogos(): ServiceLogosContextValue {
  return useContext(ServiceLogosContext);
}
