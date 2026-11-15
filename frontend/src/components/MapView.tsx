import { useEffect, useMemo, useState } from 'react'
import { AdvancedMarker, Map, useMap } from '@vis.gl/react-google-maps'
import { GoogleMapsOverlay } from '@deck.gl/google-maps'
import { HeatmapLayer } from '@deck.gl/aggregation-layers'
import { BitmapLayer, PolygonLayer, ScatterplotLayer } from '@deck.gl/layers'
import { TileLayer } from '@deck.gl/geo-layers'
import { FlyToInterpolator, type Layer, type MapViewState } from '@deck.gl/core'
import DeckGL from '@deck.gl/react'
import type { HeatPoint } from '../lib/api'

export const HAS_GOOGLE = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAP_ID as string) || 'DEMO_MAP_ID'

const WATER: [number, number, number][] = [[198, 224, 250], [142, 193, 240], [84, 157, 229], [30, 111, 217], [17, 80, 170], [11, 61, 122]]
const FIRE: [number, number, number][] = [[253, 222, 196], [249, 184, 136], [240, 138, 84], [226, 98, 43], [188, 62, 26], [128, 36, 14]]

export interface Focus { lat: number; lng: number; zoom: number; key: number; offsetY?: number }

export interface MapProps {
  flood: HeatPoint[]
  fire: HeatPoint[]
  show: { flood: boolean; fire: boolean }
  selected: { lat: number; lng: number } | null
  focus: Focus
  onPick: (lat: number, lng: number) => void
}

// Heat radius follows real-world size, so radar cells (~150 m apart) blend at every zoom.
const metersPerPixel = (zoom: number, lat = 53.4) => (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom
const radiusFor = (zoom: number, meters: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(max, meters / metersPerPixel(zoom))))

function buildLayers({ flood, fire, show, selected }: MapProps, zoom: number): Layer[] {
  const layers: Layer[] = []
  if (show.flood && flood.length) {
    if (zoom >= 13.5) {
      // Close up: draw each ~150 m radar cell, so people see exactly which ground was wet.
      const maxW = flood.reduce((m, d) => Math.max(m, d.w), 1)
      // Each radar cell is ~150 m x 150 m (0.00135 deg lat x 0.0022 deg lng); a hairline gap keeps the pixel look.
      const hLat = 0.00064, hLng = 0.00105
      layers.push(new PolygonLayer<HeatPoint>({
        id: 'flood-cells', data: flood, stroked: false, filled: true,
        getPolygon: (d) => [[d.lng - hLng, d.lat - hLat], [d.lng + hLng, d.lat - hLat], [d.lng + hLng, d.lat + hLat], [d.lng - hLng, d.lat + hLat]],
        getFillColor: (d) => {
          const t = maxW > 1 ? d.w / maxW : 0.75
          const c = WATER[Math.min(WATER.length - 1, 1 + Math.round(t * (WATER.length - 2)))]
          return [c[0], c[1], c[2], Math.round(120 + 110 * t)]
        },
        updateTriggers: { getFillColor: [flood.length, maxW] },
      }))
    } else {
      layers.push(new HeatmapLayer<HeatPoint>({
        id: 'flood-heat', data: flood, getPosition: (d) => [d.lng, d.lat], getWeight: (d) => d.w,
        radiusPixels: radiusFor(zoom, 230, 26, 120), intensity: 1.3, threshold: 0.04, colorRange: WATER, aggregation: 'SUM', opacity: 0.85,
        updateTriggers: { getWeight: flood.length },
      }))
    }
  }
  if (show.fire && fire.length)
    layers.push(new HeatmapLayer<HeatPoint>({
      id: 'fire-heat', data: fire, getPosition: (d) => [d.lng, d.lat], getWeight: (d) => d.w,
      radiusPixels: radiusFor(zoom, 1200, 40, 120), intensity: 1.6, threshold: 0.03, colorRange: FIRE, opacity: 0.85,
    }))
  if (selected) {
    const rings = [
      { r: 150, c: [19, 35, 31] as [number, number, number] },
      ...(show.fire ? [{ r: 5000, c: [226, 98, 43] as [number, number, number] }] : []),
    ]
    layers.push(new ScatterplotLayer({
      id: 'rings', data: rings, getPosition: () => [selected.lng, selected.lat], getRadius: (d: { r: number }) => d.r,
      radiusUnits: 'meters', stroked: true, filled: true, getFillColor: (d: { c: number[] }) => [...d.c, 10] as [number, number, number, number],
      getLineColor: (d: { c: number[] }) => [...d.c, 200] as [number, number, number, number], lineWidthMinPixels: 1.5,
      updateTriggers: { getPosition: `${selected.lat},${selected.lng}` },
    }))
  }
  return layers
}

/* ---------------- Google Maps + deck.gl overlay ---------------- */

function DeckOverlay({ layers }: { layers: Layer[] }) {
  const map = useMap()
  const overlay = useMemo(() => new GoogleMapsOverlay({ interleaved: false }), [])
  useEffect(() => {
    overlay.setMap(map ?? null)
    return () => overlay.setMap(null)
  }, [map, overlay])
  useEffect(() => { overlay.setProps({ layers }) }, [layers, overlay])
  return null
}

function FocusController({ focus }: { focus: Focus }) {
  const map = useMap()
  useEffect(() => {
    if (!map) return
    map.setZoom(focus.zoom)
    map.panTo({ lat: focus.lat, lng: focus.lng })
    if (focus.offsetY) map.panBy(0, focus.offsetY)
  }, [map, focus.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function GoogleMapView(p: MapProps) {
  const [zoom, setZoom] = useState(p.focus.zoom)
  // Programmatic moves (search, sample, my location) don't always fire zoom_changed, so sync here too.
  useEffect(() => { setZoom(p.focus.zoom) }, [p.focus.key]) // eslint-disable-line react-hooks/exhaustive-deps
  const z = Math.round(zoom * 2) / 2
  const layers = useMemo(() => buildLayers(p, z), [p.flood, p.fire, p.show, p.selected, z]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Map
      onZoomChanged={(e) => setZoom(e.detail.zoom)}
      mapId={MAP_ID}
      colorScheme="LIGHT"
      defaultCenter={{ lat: p.focus.lat, lng: p.focus.lng }}
      defaultZoom={p.focus.zoom}
      gestureHandling="greedy"
      disableDefaultUI
      clickableIcons={false}
      onClick={(e) => e.detail.latLng && p.onPick(e.detail.latLng.lat, e.detail.latLng.lng)}
      style={{ width: '100%', height: '100%' }}
    >
      <DeckOverlay layers={layers} />
      <FocusController focus={p.focus} />
      {p.selected && (
        <AdvancedMarker position={p.selected}>
          <SelectedPin />
        </AdvancedMarker>
      )}
    </Map>
  )
}

/* ---------------- Fallback: deck.gl on open tiles (no Google key) ---------------- */

function FallbackMapView(p: MapProps) {
  const [view, setView] = useState<MapViewState>({ longitude: p.focus.lng, latitude: p.focus.lat, zoom: p.focus.zoom })
  useEffect(() => {
    // deck.gl zoom uses 512 px tiles, Google's uses 256 px, so deck zoom z = Google zoom z + 1
    const shiftLat = ((p.focus.offsetY ?? 0) * metersPerPixel(p.focus.zoom + 1, p.focus.lat)) / 111_320
    setView((v) => ({ ...v, longitude: p.focus.lng, latitude: p.focus.lat - shiftLat, zoom: p.focus.zoom,
      transitionDuration: 900, transitionInterpolator: new FlyToInterpolator() }))
  }, [p.focus.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const base = useMemo(() => new TileLayer({
    id: 'basemap', data: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    minZoom: 0, maxZoom: 19, tileSize: 256,
    renderSubLayers: (props) => {
      const { boundingBox } = props.tile
      return new BitmapLayer(props, {
        data: undefined, image: props.data, desaturate: 0.75,
        bounds: [boundingBox[0][0], boundingBox[0][1], boundingBox[1][0], boundingBox[1][1]],
      })
    },
  }), [])
  const pin = useMemo(() => p.selected ? [new ScatterplotLayer({
    id: 'pin', data: [p.selected], getPosition: (d: { lat: number; lng: number }) => [d.lng, d.lat],
    getRadius: 7, radiusUnits: 'pixels', getFillColor: [19, 35, 31], getLineColor: [255, 255, 255],
    stroked: true, lineWidthMinPixels: 3,
  })] : [], [p.selected])
  const z = Math.round((view.zoom + 1) * 2) / 2
  const layers = useMemo(() => [base, ...buildLayers(p, z), ...pin], [base, pin, p.flood, p.fire, p.show, p.selected, z]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="absolute inset-0 bg-[#eef1ee]">
      <DeckGL
        viewState={view}
        onViewStateChange={({ viewState }) => setView(viewState as MapViewState)}
        controller
        layers={layers}
        onClick={(info) => info.coordinate && p.onPick(info.coordinate[1], info.coordinate[0])}
        getCursor={({ isDragging }) => (isDragging ? 'grabbing' : 'crosshair')}
      />
      <div className="pointer-events-none absolute bottom-1 right-2 text-[10px] text-ink-3">© OpenStreetMap contributors</div>
    </div>
  )
}

export function SelectedPin() {
  return (
    <div className="relative grid place-items-center">
      <span className="ping-soft absolute h-7 w-7 rounded-full bg-ink/30" />
      <span className="relative h-4 w-4 rounded-full border-[3px] border-white bg-ink shadow-[0_2px_8px_rgba(19,35,31,.45)]" />
    </div>
  )
}

export default function MapView(p: MapProps) {
  return HAS_GOOGLE ? <GoogleMapView {...p} /> : <FallbackMapView {...p} />
}
