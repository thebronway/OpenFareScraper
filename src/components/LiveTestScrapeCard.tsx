'use client';

import type { RefObject } from 'react';
import { Plane } from 'lucide-react';
import ScrapeProgressToast from '@/components/dashboard/ScrapeProgressToast';
import TestScrapeForm from '@/components/dashboard/TestScrapeForm';
import TestScrapeResults from '@/components/dashboard/TestScrapeResults';
import { useLiveTestScrape, type LiveTestScrapePreset } from '@/components/dashboard/useLiveTestScrape';

interface LiveTestScrapeCardProps {
  globalPaused: boolean;
  onScrapeCompleted: () => Promise<void>;
  preset?: { id: number; data: LiveTestScrapePreset } | null;
  sectionRef?: RefObject<HTMLElement>;
}

export function LiveTestScrapeCard({
  globalPaused,
  onScrapeCompleted,
  preset = null,
  sectionRef,
}: LiveTestScrapeCardProps) {
  const state = useLiveTestScrape(onScrapeCompleted, preset);

  return (
    <section
      ref={sectionRef}
      className="scroll-mt-20 bg-gunmetal-card border border-gunmetal-border rounded-lg shadow-sm p-4 sm:p-5 transition-colors"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <Plane className="h-4 w-4 text-slate-300" />
          <h2 className="text-sm font-bold text-slate-200">
            Live Test Scrape
          </h2>
        </div>
        <span className="text-xs text-gunmetal-muted">
          Dual-Engine Headless Chromium Verification
        </span>
      </div>

      <TestScrapeForm
        globalPaused={globalPaused}
        running={state.running}
        tripType={state.tripType}
        onTripTypeChange={state.setTripType}
        origin={state.origin}
        onOriginChange={state.setOrigin}
        destination={state.destination}
        onDestinationChange={state.setDestination}
        departureDate={state.departureDate}
        onDepartureDateChange={state.setDepartureDate}
        dateFlexibility={state.dateFlexibility}
        onDateFlexibilityChange={state.setDateFlexibility}
        resolvedDepartureDates={state.resolvedDepartureDates}
        returnDate={state.returnDate}
        onReturnDateChange={state.setReturnDate}
        returnOrigin={state.returnOrigin}
        onReturnOriginChange={state.setReturnOrigin}
        returnDestination={state.returnDestination}
        onReturnDestinationChange={state.setReturnDestination}
        cabinClass={state.cabinClass}
        onCabinClassChange={state.setCabinClass}
        fareTier={state.fareTier}
        onFareTierChange={state.setFareTier}
        currency={state.currency}
        onCurrencyChange={state.setCurrency}
        provider={state.provider}
        onProviderChange={state.setProvider}
        passengers={state.passengers}
        onPassengersChange={state.setPassengers}
        carryOnBags={state.carryOnBags}
        onCarryOnBagsChange={state.setCarryOnBags}
        checkedBags={state.checkedBags}
        onCheckedBagsChange={state.setCheckedBags}
        maxStops={state.maxStops}
        onMaxStopsChange={state.setMaxStops}
        airline={state.airline}
        onAirlineChange={state.setAirline}
        flightNumber={state.flightNumber}
        onFlightNumberChange={state.setFlightNumber}
        returnAirline={state.returnAirline}
        onReturnAirlineChange={state.setReturnAirline}
        returnFlightNumber={state.returnFlightNumber}
        onReturnFlightNumberChange={state.setReturnFlightNumber}
        includeRaw={state.includeRaw}
        onIncludeRawChange={state.setIncludeRaw}
        googleFlightsUrl={state.googleFlightsUrl}
        kayakUrl={state.kayakUrl}
        onSubmit={state.handleRunTest}
        canCancel={state.canCancel}
        cancelling={state.cancelling}
        onCancel={state.handleCancelTest}
      />

      {state.error && (
        <div className="mt-4 text-xs text-rose-200 bg-rose-950/45 border border-rose-700/70 rounded-md px-3 py-2">
          {state.error}
        </div>
      )}

      {state.result && (
        <TestScrapeResults
          result={state.result}
          lastRequestIncludedRaw={state.lastRequestIncludedRaw}
          partialItineraries={state.partialItineraries}
        />
      )}

      <ScrapeProgressToast
        state={state.progressToast}
        onDismiss={() => state.setProgressToast(null)}
        onCancel={state.handleCancelTest}
        canCancel={state.canCancel}
      />
    </section>
  );
}