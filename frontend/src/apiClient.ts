export const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'

export async function api<T = any>(path: string, options?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API}${path}`, options)
  } catch {
    throw new Error('Cannot reach the InfraMend API. Start the backend or configure VITE_API_URL.')
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      message = body.detail || body.message || message
    } catch {
      // Keep the HTTP status message when the response is not JSON.
    }
    throw new Error(message)
  }

  return response.json() as Promise<T>
}