import type { AirportChange, ReturnFlightSlice, RouteItinerary, RouteSegment } from '@/types';

/** Connections where the next leg leaves from a different airport than the previous leg landed at. */
export function findAirportChanges(legs: RouteSegment[] | undefined): AirportChange[] {
  if (!legs) return [];
  const changes: AirportChange[] = [];
  for (let i = 0; i < legs.length - 1; i++) {
    if (legs[i].destination !== legs[i + 1].origin) {
      changes.push({ arrive: legs[i].destination, depart: legs[i + 1].origin });
    }
  }
  return changes;
}

function markSlice<T extends Pick<ReturnFlightSlice, 'legs' | 'airportChanges'>>(slice: T): T {
  const changes = findAirportChanges(slice.legs);
  return changes.length > 0 ? { ...slice, airportChanges: changes } : slice;
}

/** Adds `airportChanges` to a flight, and to its return flight, when a connection changes airports. */
export function markAirportChanges(item: RouteItinerary): RouteItinerary {
  const marked = markSlice(item);
  return marked.returnSlice ? { ...marked, returnSlice: markSlice(marked.returnSlice) } : marked;
}
