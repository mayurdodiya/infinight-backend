const { distanceKm, timeAgo, compactNumber } = require('./helpers');

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const IST = 'Asia/Kolkata';

function fmtDistance(km) {
  if (km === null || km === undefined) return '';
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Plain-object view of a venue enriched with the aliases the Flutter app uses. */
function venueView(doc, { lat, lng, wishlisted } = {}) {
  const v = doc.toJSON ? doc.toJSON() : doc;
  let km = null;
  if (lat !== undefined && lng !== undefined && v.latitude != null && v.longitude != null) km = distanceKm(Number(lat), Number(lng), v.latitude, v.longitude);
  const priceLabel = v.priceLabel || (v.priceForTwo ? `${inr(v.priceForTwo)} for two` : '');
  return {
    ...v,
    image: v.imageUrls?.[0] || '',
    images: v.imageUrls || [],
    video: v.videoUrl || '',
    category: v.categories || [],
    price: priceLabel,
    priceLabel,
    distance: km !== null ? fmtDistance(km) : v.distanceLabel || '',
    distanceKm: km !== null ? Number(km.toFixed(2)) : null,
    rating: String(v.rating ?? 0),
    ratingValue: v.rating ?? 0,
    reviews: v.reviewsCount ? `${compactNumber(v.reviewsCount)} Reviews` : '',
    going: v.goingCount ? `${compactNumber(v.goingCount)} going` : '',
    status: v.statusLabel,
    slots: v.slotsLeft ? `Tables left · ${v.slotsLeft}` : '',
    ...(wishlisted !== undefined ? { wishlisted } : {}),
  };
}

function eventDates(e) {
  if (!e.startsAt) return { dateLabel: e.dateLabel || '', timingLabel: e.timingLabel || '', shortDate: '' };
  const d = new Date(e.startsAt);
  const part = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: IST, ...opts }).format(d);
  const wd = part({ weekday: 'short' }).toUpperCase();
  const day = part({ day: 'numeric' });
  const mon = part({ month: 'short' }).toUpperCase();
  const time = part({ hour: 'numeric', minute: '2-digit', hour12: true });
  const n = Number(day);
  const suffix = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  const monTitle = part({ month: 'short' });
  return {
    dateLabel: e.dateLabel || `${wd}, ${day} ${mon}`,
    shortDate: `${wd}, ${day} ${mon}`,
    dateTimeLabel: `${wd}, ${day} ${mon} • ${time}`,
    timingLabel: e.timingLabel || `${n}${suffix} ${monTitle}, ${time}`,
  };
}

function eventView(doc, { wishlisted } = {}) {
  const e = doc.toJSON ? doc.toJSON() : doc;
  const dates = eventDates(e);
  const priceLabel = e.priceLabel || (e.price ? `${inr(e.price)} onwards` : '');
  const mediaList = [
    ...(e.videoUrls || []).map((url) => ({ type: 'video', url })),
    ...(e.imageUrls || []).map((url) => ({ type: 'image', url })),
  ];
  return {
    ...e,
    ...dates,
    eventName: e.name,
    price: priceLabel,
    priceLabel,
    priceValue: e.price || 0,
    type: e.eventType,
    images: e.imageUrls || [],
    image: e.imageUrls?.[0] || '',
    mediaList,
    interested: e.interestedCount ? `${compactNumber(e.interestedCount).toLowerCase()} Interested` : '',
    ...(wishlisted !== undefined ? { wishlisted } : {}),
  };
}

function userMini(u) {
  if (!u) return null;
  const j = u.toJSON ? u.toJSON() : u;
  return {
    id: String(j._id || j.id),
    username: j.username || '',
    name: j.name || '',
    fullName: j.name || '',
    avatar: j.avatar || '',
    userAvatar: j.avatar || '',
    userType: j.tier && j.tier !== 'Member' ? `${j.tier} Member` : 'Member',
  };
}

function postView(doc, { likedByMe = false, wishlisted } = {}) {
  const p = doc.toJSON ? doc.toJSON() : doc;
  const author = userMini(p.author && p.author._id ? p.author : null);
  const media = p.media || [];
  return {
    id: p.id,
    _id: p.id,
    author,
    username: author?.username || '',
    userType: author?.userType || '',
    userAvatar: author?.avatar || '',
    captionHighlight: p.captionHighlight || '',
    caption: p.description || '',
    description: p.description || '',
    media,
    mediaList: media,
    imageUrls: media.filter((m) => m.type === 'image').map((m) => m.url),
    venue: p.venue && p.venue._id ? { id: String(p.venue._id), name: p.venue.name } : p.venue || null,
    venueName: p.venueName || '',
    likes: p.likesCount || 0,
    likesCount: p.likesCount || 0,
    comments: p.commentsCount || 0,
    commentsCount: p.commentsCount || 0,
    views: p.viewsCount || 0,
    viewsCount: p.viewsCount || 0,
    timeAgo: timeAgo(p.createdAt),
    createdAt: p.createdAt,
    likedByMe,
    isVideo: media.some((m) => m.type === 'video'),
    isCarousel: media.length > 1,
    ...(wishlisted !== undefined ? { wishlisted } : {}),
  };
}

/** Shape used by the Flutter profile grid (PostGridItem) and reels (ReelItem). */
function postGridItem(doc) {
  const v = postView(doc);
  const video = v.media.find((m) => m.type === 'video');
  return {
    id: v.id,
    mediaList: v.media,
    captionHighlight: v.captionHighlight,
    caption: v.caption,
    likes: v.likes,
    comments: String(v.comments),
    timeAgo: v.timeAgo.toUpperCase(),
    isVideo: !!video,
    isCarousel: v.media.length > 1,
    videoThumbnail: video?.thumbnail || null,
  };
}
function reelItem(doc) {
  const v = postView(doc);
  const video = v.media.find((m) => m.type === 'video');
  if (!video) return null;
  return {
    id: v.id,
    videoUrl: video.url,
    thumbnailUrl: video.thumbnail || v.media.find((m) => m.type === 'image')?.url || '',
    views: compactNumber(v.views),
    caption: v.caption,
    likes: v.likes,
    musicTitle: '',
  };
}

module.exports = { venueView, eventView, postView, postGridItem, reelItem, userMini, eventDates, inr };
