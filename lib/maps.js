// Opens the tagged position in Google Maps (works in the phone's Maps app too).
export const mapUrl = (lat, lng) => `https://www.google.com/maps?q=${Number(lat)},${Number(lng)}`;
export const coordText = (lat, lng) => `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
