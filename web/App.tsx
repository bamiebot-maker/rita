import React, { useCallback, useEffect, useState } from 'react';
import type { AirlockHealth, PrAudit } from '../shared/types.js';
import { StripeLanding } from './components/StripeLanding.js';
import { AirlockWorkspace } from './components/AirlockWorkspace.js';

export default function App() {
  const [view, setView] = useState<'landing' | 'airlock'>('landing');
  const [prefillPrUrl, setPrefillPrUrl] = useState<string | undefined>(undefined);
  const [health, setHealth] = useState<AirlockHealth | null>(null);
  const [audits, setAudits] = useState<PrAudit[]>([]);

  const fetchData = useCallback(async () => {
    try {
      const [hRes, aRes] = await Promise.all([fetch('/api/health'), fetch('/api/audits')]);
      if (hRes.ok) setHealth((await hRes.json()) as AirlockHealth);
      if (aRes.ok) {
        const data = (await aRes.json()) as { audits: PrAudit[] };
        setAudits(data.audits);
      }
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleOpenAirlock = (prUrl?: string) => {
    setPrefillPrUrl(prUrl);
    setView('airlock');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (view === 'landing') {
    return <StripeLanding onOpenAirlock={handleOpenAirlock} health={health} />;
  }

  return (
    <AirlockWorkspace
      onBackToLanding={() => setView('landing')}
      health={health}
      audits={audits}
      setAudits={setAudits}
      onRefresh={fetchData}
      initialPrUrl={prefillPrUrl}
    />
  );
}
