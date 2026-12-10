export const openStreetMapEmbedUrl = (lat: number, lng: number): string => {
  const delta = 0.006;
  const url = new URL('https://www.openstreetmap.org/export/embed.html');
  url.searchParams.set('bbox', `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`);
  url.searchParams.set('layer', 'mapnik');
  url.searchParams.set('marker', `${lat},${lng}`);
  return url.toString();
};

export const googleMapsDirectionsUrl = (lat: number, lng: number): string =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

export const escapePopupText = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character] || character);

export const locationPopupHtml = (
  lat: number,
  lng: number,
  address?: string,
  landmark?: string
): string => {
  const label = escapePopupText(address?.trim() || 'العنوان غير متاح');
  const landmarkLabel = landmark?.trim() ? `<p>${escapePopupText(landmark.trim())}</p>` : '';
  const mapUrl = escapePopupText(openStreetMapEmbedUrl(lat, lng));
  const directionsUrl = escapePopupText(googleMapsDirectionsUrl(lat, lng));
  return `<div style="width:220px"><strong>${label}</strong>${landmarkLabel}<iframe title="خريطة الموقع" src="${mapUrl}" width="220" height="120" loading="lazy" style="border:1px solid #cbd5e1;border-radius:8px"></iframe><a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;padding:8px 12px;background:#4f46e5;color:white;border-radius:8px;text-decoration:none">وديني هناك</a></div>`;
};
