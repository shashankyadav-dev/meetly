export interface Profile {
  id: string
  name: string
  age: number
  location: string
  photoUrl: string
}

const sampleProfiles: Profile[] = [
  {
    id: 'sample-aanya',
    name: 'Aanya Sharma',
    age: 27,
    location: 'Mumbai, India',
    photoUrl: '/sample-profiles/aanya.svg',
  },
  {
    id: 'sample-rohan',
    name: 'Rohan Mehta',
    age: 29,
    location: 'Bengaluru, India',
    photoUrl: '/sample-profiles/rohan.svg',
  },
]

/**
 * Stand-in for the profiles endpoint. Once the backend exists, replace the body
 * with an apiRequest call; callers already handle waiting and failure.
 */
export async function fetchProfiles(signal: AbortSignal): Promise<Profile[]> {
  signal.throwIfAborted()
  return sampleProfiles
}
