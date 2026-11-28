import { mapCoordinate } from '../game/geography';
import { knownResponse } from '../game/intake';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FeatureCollection, LineString } from 'geojson';
import type { GeoJSONSource, Map as MapLibre, Marker as LibreMarker } from 'maplibre-gl';
import { isClosed, scenarioFor, unitNames, type Shift } from '../game/shift';
import type { UnitType } from '../game/types';
import { dispatchMapStyle } from './dispatch-map-style';
import { facilityNames, ServiceIcon } from './service-icon';
import { roadAnchor, roadView, type Coordinate } from './road-display';

const singapore: [[number, number], [number, number]] = [[103.67, 1.25], [104.01, 1.44]];
const routesSource = 'dispatch-routes';
const routeColors: Record<UnitType, string> = { police: '#78b6ff', fire: '#ff635f', ambulance: '#59e7bb' };
type Station = { name: string; type: UnitType; position: Coordinate; available: number; total: number };

function mapStations(units: Shift['units']) {
  const stations = new Map<string, Station>();
  for (const unit of units) {
    const id = `${unit.type}:${unit.home.x}:${unit.home.y}`;
    const station = stations.get(id) ?? { name: unit.base, type: unit.type, position: roadAnchor(unit.id, unit.home), available: 0, total: 0 };
    station.total += 1;
    if (unit.status === 'available') station.available += 1;
    stations.set(id, station);
  }
  return stations;
}

type MapHandle = { map: MapLibre; Marker: typeof LibreMarker };

function resetCamera(map: MapLibre) {
  map.fitBounds(singapore, { padding: 28, animate: false });
}

function IncidentSymbol({ type }: { type: UnitType }) {
  const paths: Record<UnitType, string> = {
    fire: 'M13 2c1 5 5 6 5 12a6 6 0 0 1-12 0c0-3 2-5 4-7 0 3 1 4 2 4 2-3 2-6 1-9Z',
    ambulance: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
    police: 'M12 3c3 2 6 2 8 3v5c0 5-3 8-8 11-5-3-8-6-8-11V6c2-1 5-1 8-3Z',
  };
  return <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path fill="currentColor" d={paths[type]} /></svg>;
}

function GameMarker({ handle, position, kind, children }: {
  handle: MapHandle;
  position: Coordinate;
  kind?: 'facility' | 'incident';
  children: ReactNode;
}) {
  const [longitude, latitude] = position;
  const [marker, setMarker] = useState<LibreMarker>();
  const markerRef = useRef<LibreMarker>(null);
  useEffect(() => {
    const element = document.createElement('div');
    element.className = kind ? `game-marker game-${kind}` : 'game-marker';
    element.setAttribute('role', 'presentation');
    const next = new handle.Marker({ element, anchor: kind === 'facility' ? 'bottom' : 'center' });
    markerRef.current = next;
    setMarker(next);
    return () => {
      next.remove();
      markerRef.current = null;
    };
  }, [handle, kind]);

  useEffect(() => {
    const next = markerRef.current;
    if (!next) return;
    next.setLngLat([longitude, latitude]);
    if (!next.getElement().isConnected) next.addTo(handle.map);
  }, [handle, longitude, latitude]);

  return marker ? createPortal(children, marker.getElement()) : null;
}

export function SectorMap({ shift, selectedCase, selectedUnit, selectCase, selectUnit, dispatchTo }: {
  shift: Shift;
  selectedCase?: string;
  selectedUnit?: string;
  selectCase: (id: string) => void;
  selectUnit: (id: string) => void;
  dispatchTo?: (id: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [handle, setHandle] = useState<MapHandle>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [selectedStationId, setSelectedStationId] = useState<string>();
  const stations = mapStations(shift.units);
  const roadUnits = useMemo(() => (
    shift.units.map(unit => ({ unit, view: roadView(unit, shift.time) }))
  ), [shift.units, shift.time]);
  const selectedStation = selectedStationId ? stations.get(selectedStationId) : undefined;
  const activeIncidents = shift.incidents.filter(incident => !isClosed(incident) && (incident.located || incident.answers.includes('area')));

  useEffect(() => {
    const container = viewport.current;
    if (!container) return;
    let active = true;
    let map: MapLibre | undefined;
    const timer = window.setTimeout(() => setStatus('unavailable'), 16000);

    import('maplibre-gl').then(({ Map, Marker, setWorkerUrl }) => {
      if (!active) return;
      setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
      map = new Map({
        container, style: dispatchMapStyle, bounds: singapore, fitBoundsOptions: { padding: 28 },
        minZoom: 9, maxZoom: 15, pitchWithRotate: false, dragRotate: false,
        touchPitch: false, renderWorldCopies: false,
        maxBounds: [[103.60, 1.205], [104.10, 1.495]],
        attributionControl: { compact: false },
      });
      map.touchZoomRotate.disableRotation();
      map.getCanvas().setAttribute('aria-label', 'Singapore street map. Use arrow keys to pan and plus or minus to zoom.');
      map.on('style.load', () => {
        if (!map) return;
        map.addSource(routesSource, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: `${routesSource}-glow`, type: 'line', source: routesSource,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': 7, 'line-opacity': .24 } });
        map.addLayer({ id: routesSource, type: 'line', source: routesSource,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.4 } });
        setHandle({ map, Marker });
      });
      const confirmRoads = () => {
        if (!map?.getLayer('arterials') || !map.queryRenderedFeatures({ layers: ['arterials'] }).length) return;
        window.clearTimeout(timer);
        setStatus('ready');
        map.off('idle', confirmRoads);
      };
      map.on('idle', confirmRoads);
      map.on('webglcontextlost', () => setStatus('unavailable'));
      map.on('webglcontextrestored', () => setStatus('ready'));
    }).catch(() => {
      window.clearTimeout(timer);
      if (active) setStatus('unavailable');
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      map?.remove();
    };
  }, [attempt]);

  useEffect(() => {
    const routes: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features: roadUnits.flatMap(({ unit, view }) => view.route.length >= 2 ? [{
        type: 'Feature', properties: { color: routeColors[unit.type] },
        geometry: { type: 'LineString', coordinates: view.route },
      }] : []),
    };
    handle?.map.getSource<GeoJSONSource>(routesSource)?.setData(routes);
  }, [handle, roadUnits]);

  function retry() {
    setHandle(undefined);
    setStatus('loading');
    setAttempt(current => current + 1);
  }

  return (
    <section className="map-panel" aria-label="Operations map" data-map-status={status}>
      <div className="sector-map" ref={viewport} />
      {handle && Array.from(stations, ([id, station]) => (
        <GameMarker key={id} handle={handle} position={station.position} kind="facility">
          <button type="button" className={`map-pin facility-pin ${station.type}`}
            aria-label={`${facilityNames[station.type]}: ${station.name}`} aria-expanded={id === selectedStationId}
            title={`${facilityNames[station.type]} · ${station.name}`}
            aria-controls={id === selectedStationId ? 'map-station-detail' : undefined}
            onClick={() => setSelectedStationId(current => current === id ? undefined : id)}>
            <ServiceIcon type={station.type} variant="facility" />
          </button>
        </GameMarker>
      ))}
      {handle && roadUnits.filter(({ unit }) => unit.status !== 'on_scene').map(({ unit, view }) => (
        <GameMarker key={unit.id} handle={handle} position={view.position}>
          <button type="button" className={`map-pin unit-pin ${unit.type}`}
            aria-label={`Select ${unitNames[unit.type]} ${unit.id} on map`} aria-pressed={unit.id === selectedUnit}
            onClick={() => selectUnit(unit.id)}>
            <ServiceIcon type={unit.type} />
            <small aria-hidden="true">{unit.id}</small>
          </button>
        </GameMarker>
      ))}
      {handle && activeIncidents.map(incident => {
        const scenario = scenarioFor(incident.id);
        const services = knownResponse(scenario, incident.answers);
        const position = incident.located ? roadAnchor(incident.id, scenario.location.position)
          : mapCoordinate(scenario.searchArea.position);
        const label = incident.located ? `Point ${scenario.point}` : scenario.searchArea.label;
        return (
          <GameMarker key={incident.id} handle={handle} position={position} kind="incident">
            <button type="button" className="map-pin incident-pin"
              data-approximate={!incident.located} data-response={services.length > 1 ? 'combined' : services[0]}
              aria-label={`Select incident ${incident.id} on map: ${label}${services.length ? `, ${services.join(' and ')} needed` : ''}`}
              aria-pressed={incident.id === selectedCase} onClick={() => selectCase(incident.id)}
              onContextMenu={event => {
                if (!dispatchTo || !incident.located) return;
                event.preventDefault();
                dispatchTo(incident.id);
              }}>
              <span className="marker-badge" aria-hidden="true">
                {services.length ? services.map(type => <IncidentSymbol key={type} type={type} />) : incident.located ? '!' : '?'}
              </span>
              <small aria-hidden="true">{incident.located ? label : 'Approx. area'}</small>
            </button>
          </GameMarker>
        );
      })}
      {handle && status === 'ready' && selectedStation && (
        <div id="map-station-detail" className="map-notice station-detail" role="status">
          <span className={`station-detail-icon ${selectedStation.type}`}>
            <ServiceIcon type={selectedStation.type} variant="facility" />
          </span>
          <div>
            <strong>{selectedStation.name}</strong>
            <small>{facilityNames[selectedStation.type]} · {selectedStation.available}/{selectedStation.total} available</small>
          </div>
          <button className="button" type="button" onClick={() => setSelectedStationId(undefined)} aria-label="Close facility details">×</button>
        </div>
      )}
      {status !== 'ready' && (
        <div className="map-notice" role="status">
          {status === 'loading' ? 'Loading Singapore street map…' : <>
            <span>Street map unavailable. Use Calls and Dispatch to continue.</span>
            <button className="button" type="button" onClick={retry}>Retry map</button>
          </>}
        </div>
      )}
      {handle && (
        <div className="map-tools" role="group" aria-label="Map controls">
          <button className="button" type="button" onClick={() => handle.map.zoomIn()} aria-label="Zoom in">+</button>
          <button className="button" type="button" onClick={() => handle.map.zoomOut()} aria-label="Zoom out">−</button>
          <button className="button map-reset" type="button" onClick={() => resetCamera(handle.map)} aria-label="Reset map view">⌖</button>
        </div>
      )}
    </section>
  );
}
