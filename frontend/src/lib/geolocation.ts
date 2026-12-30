export interface Coordinates {
  latitude: number
  longitude: number
}

export class LocationPermissionError extends Error {
  constructor() {
    super('Location permission denied')
    this.name = 'LocationPermissionError'
  }
}

const TIMEOUT_MS = 10_000
const MAX_AGE_MS = 5 * 60_000

// Two decimals is about 1 km: enough to find a city, not a home.
const round = (degrees: number) => Math.round(degrees * 100) / 100

/** Asks the browser for the user's position, rounded for privacy. */
export function getApproximatePosition(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          latitude: round(coords.latitude),
          longitude: round(coords.longitude),
        }),
      (error) =>
        reject(
          error.code === error.PERMISSION_DENIED
            ? new LocationPermissionError()
            : new Error(`Geolocation failed: ${error.message}`),
        ),
      { timeout: TIMEOUT_MS, maximumAge: MAX_AGE_MS },
    )
  })
}
