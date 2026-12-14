'use client';
import React from 'react';
import AppLayout from '@/components/AppLayout';
import DashboardHeader from './components/DashboardHeader';
import UploadSection from './components/UploadSection';
import KPIBentoGrid from './components/KPIBentoGrid';
import CallingAgentPanel from './components/CallingAgentPanel';
import ResultsSection from './components/ResultsSection';

export default function DashboardPage() {
  return (
    <AppLayout>
      <div className="min-h-screen px-6 py-6 xl:px-8 2xl:px-10 max-w-screen-2xl">
        <DashboardHeader />
        <UploadSection />
        <KPIBentoGrid />
        <CallingAgentPanel compact />
        <ResultsSection />
      </div>
    </AppLayout>
  );
}
