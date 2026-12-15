import { useEffect, useState } from 'react';
import { getServer, type ServerConfig } from '../lib/api';

export function useServer(): ServerConfig | null {
  const [cfg, setCfg] = useState(getServer);
  useEffect(() => {
    const on = () => setCfg(getServer());
    window.addEventListener('lifeos-server', on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('lifeos-server', on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return cfg;
}
