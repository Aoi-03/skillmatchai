'use client';
import React from 'react';
import { AllocationProvider } from '@/lib/AllocationContext';

export default function Providers({ children }: { children: React.ReactNode }) {
  return <AllocationProvider>{children}</AllocationProvider>;
}
