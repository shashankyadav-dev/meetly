import type { CircleMarker, Map } from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import type { Coordinates } from '../../lib/geolocation'

const WORLD_VIEW = { center: [20, 10], zoom: 1 } as const
const PLACE_ZOOM = 10

interface PlaceMapProps {
  /** Shows the whole world when null. */
  position: Coordinates | null
}

/**
 * Shows a position; it cannot be dragged, so it never traps page scrolling.
 * OpenStreetMap's tile server is for light use: change it before launch.
 */
export function PlaceMap({ position }: PlaceMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const markerRef = useRef<CircleMarker | null>(null)
  const [map, setMap] = useState<Map | null>(null)

  useEffect(() => {
    let isDisposed = false
    let createdMap: Map | undefined

    // Loaded on demand: only screens with a map need the library.
    const createMap = async () => {
      try {
        const [leaflet] = await Promise.all([
          import('leaflet'),
          import('leaflet/dist/leaflet.css'),
        ])
        if (isDisposed || !containerRef.current) return

        createdMap = leaflet.map(containerRef.current, {
          ...WORLD_VIEW,
          center: [...WORLD_VIEW.center],
          zoomControl: false,
          dragging: false,
          keyboard: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          boxZoom: false,
          touchZoom: false,
        })
        // Keeps only the credit that the map licence requires.
        createdMap.attributionControl.setPrefix(false)
        leaflet
          .tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution:
              '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
          })
          .addTo(createdMap)
        markerRef.current = leaflet.circleMarker([0, 0], {
          radius: 10,
          className: 'fill-accent-strong stroke-surface',
          fillOpacity: 1,
          weight: 3,
        })
        setMap(createdMap)
      } catch (error) {
        // The picker works without its map, so this is not shown to the user.
        console.error('Could not load the map', error)
      }
    }
    void createMap()

    return () => {
      isDisposed = true
      createdMap?.remove()
    }
  }, [])

  const latitude = position?.latitude
  const longitude = position?.longitude
  useEffect(() => {
    const marker = markerRef.current
    if (!map || !marker) return

    if (latitude === undefined || longitude === undefined) {
      marker.remove()
      map.setView([...WORLD_VIEW.center], WORLD_VIEW.zoom, { animate: false })
    } else {
      marker.setLatLng([latitude, longitude]).addTo(map)
      map.setView([latitude, longitude], PLACE_ZOOM, { animate: false })
    }
  }, [map, latitude, longitude])

  // Isolated, so Leaflet's high z-index values stay inside the map.
  return <div ref={containerRef} className="isolate size-full bg-line" />
}
