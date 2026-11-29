// Photography from Unsplash (free license, hotlinked as Unsplash requires).
const u = (id, w = 1600) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`

export const IMAGES = {
  hero: u('photo-1770230901556-4e1c0bacfb09', 2000),
  auth: u('photo-1767128890439-1af9ca2ff1ac', 1400),
  rackets: u('photo-1658723826297-fe4d1b1e6600', 1200),
  detail: u('photo-1657704358775-ed705c7388d2', 1200),
  action: u('photo-1759355456246-6937354a395d', 1400),
  court: u('photo-1646649853703-7645147474ba', 1200),
}

const COURT_FALLBACKS = [IMAGES.rackets, IMAGES.court, IMAGES.detail]

export function courtImage(court, index = 0) {
  return court?.image_url || COURT_FALLBACKS[index % COURT_FALLBACKS.length]
}
