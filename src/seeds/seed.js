/**
 * Seeds demo data taken from the Flutter app's built-in dataset (venues, menus, offers, plans, events, members, posts).
 * Images/videos are read from SEED_ASSETS_DIR (the Flutter assets folder) and pushed to the configured storage
 * (R2 when reachable, otherwise ./uploads). Usage:  npm run seed   |   npm run seed:reset  (wipes collections first)
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { connectDb, mongoose } = require('../config/db');
const storage = require('../services/storage');
const settings = require('../services/settings');
const { ensureAdmin } = require('../controllers/auth.controller');

const M = (n) => require(`../models/${n}`);
const [Venue, Event, Offer, OfferPackage, SubscriptionPlan, User, Post, Like, Comment, Follow, UserSubscription, Setting] =
  ['Venue', 'Event', 'Offer', 'OfferPackage', 'SubscriptionPlan', 'User', 'Post', 'Like', 'Comment', 'Follow', 'UserSubscription', 'Setting'].map(M);

const ASSETS = path.resolve(__dirname, '../..', env.seedAssetsDir);
const cache = new Map();
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.webp': 'image/webp' };

async function up(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const file = path.join(ASSETS, rel);
  if (!fs.existsSync(file)) { console.warn(`  ! missing asset ${rel}`); return ''; }
  const key = `seed/${rel.replace(/\\/g, '/')}`;
  const r = await storage.save({ buffer: fs.readFileSync(file), mimetype: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', originalname: path.basename(file), key });
  cache.set(rel, r.url);
  return r.url;
}
const upAll = (list) => Promise.all(list.map(up));

const daysFromNow = (d, hour = 20, min = 0) => { const x = new Date(Date.now() + d * 86400000); x.setUTCHours(hour - 5, min - 30 < 0 ? min + 30 : min - 30, 0, 0); return x; };

async function seedPlans() {
  const plans = [
    { name: 'Silver', amount: 999, tone: 'silver', popular: false, blurb: 'Your entry into the club', perks: ['Skip the line at 20+ clubs', '10% off at partner venues', 'Community events access', '1 complimentary drink monthly'], sortOrder: 1 },
    { name: 'Gold', amount: 2499, tone: 'gold', popular: true, blurb: 'Most chosen by members', perks: ['Free entry at every partner club', '25% off bookings & bottle service', 'Members-only guest list', 'Meet & greet with resident DJs'], sortOrder: 2 },
    { name: 'Diamond', amount: 5999, tone: 'platinum', popular: false, blurb: 'The 1% of the 1%', perks: ['Everything in Gold, uncapped', 'Guaranteed VIP table on request', 'Private event hosting credits', 'Concierge on call, 24 × 7'], sortOrder: 3 },
  ];
  const out = [];
  for (const p of plans) out.push(await SubscriptionPlan.findOneAndUpdate({ name: p.name }, { $set: { ...p, duration: 'month', durationDays: 30, isActive: true } }, { upsert: true, returnDocument: 'after' }));
  console.log(`  plans: ${out.length}`);
  return out;
}

const V = 'newVenueImages';
const MN = 'newMenuImages';
const VENUES = [
  {
    name: 'Juliet', tagline: '2026 · Afro House / Commercial · Till Late', location: '1 MG Mall, Trinity Circle, MG Road', address: '1 MG Mall, Trinity Circle, MG Road, Bengaluru',
    latitude: 12.9738, longitude: 77.6119, rating: 4.5, reviewsCount: 2400, goingCount: 1400, priceForTwo: 3000, distanceLabel: '1.2 km', venueType: 'Night Club', music: 'Afro House • Commercial • Hip Hop', timing: '8:00 PM - 3:30 AM', ageLimit: '21+',
    statusLabel: 'OPEN NOW', slotsLeft: 6, categories: ['All', 'Trending', 'Rooftop'], isFeatured: true, sortOrder: 1,
    images: [`${V}/juliet.jpg`, `${V}/juliet2.jpg`, `${V}/juliet3.jpg`], video: 'newImages/clip_1.mp4',
    description: 'The rooftop bar at the centre of the city nightlife — Afro house and commercial beats on the 5th floor of 1 MG Mall, with the grid glowing underneath.',
    amenities: ['Rooftop', 'Live DJ', 'Valet', 'AC'], offers: ['Free Entry Before 10 PM', 'Juliet Sundays: flat 40% off on tables before 11 PM'],
    menus: [
      { title: 'Cocktails & Bar', chipTitle: 'Cocktails', image: `${MN}/juliet-menu1.png`, tag: 'BEVERAGES', description: 'Signature cocktails, crafted spirits & curated mixes', priceRange: '₹595 - ₹695' },
      { title: 'Small Plates & Snacks', chipTitle: 'Small Plates', image: `${MN}/juliet-menu2.png`, tag: 'APPETIZERS', description: 'Crispy bites, fries & bar snacks to share', priceRange: '₹345 - ₹525' },
    ],
  },
  {
    name: 'Pangeo', tagline: '2026 · Global Dining / Cocktails · Till 1 AM', location: 'Forum Rex Walk, Brigade Road', address: 'Forum Rex Walk, Brigade Road, Bengaluru',
    latitude: 12.9716, longitude: 77.6082, rating: 4.2, reviewsCount: 1100, goingCount: 980, priceForTwo: 4000, distanceLabel: '1.8 km', venueType: 'Global Dining', music: 'Electric Soul • House', timing: '12:00 PM - 1:00 AM', ageLimit: '21+',
    statusLabel: 'FILLING FAST', slotsLeft: 2, categories: ['All', 'Popular', 'Rooftop'], isFeatured: true, sortOrder: 2,
    images: [`${V}/pangeo.jpg`, `${V}/pangeo1.jpg`, `${V}/pangeo2.jpg`, `${V}/pangeo3.jpg`], video: 'newImages/clip_2.mp4',
    description: 'Electric Soul on the 4th floor of Forum Rex Walk — global gastronomics, a hand-picked cellar and cocktails built on rare spirits and house-made tinctures.',
    amenities: ['Rooftop', 'Fine Dining', 'Live Music'], offers: ['Free entry for the first 100 members'],
    menus: [
      { title: 'Wood-Fired Pizza', chipTitle: 'Pizza', image: `${MN}/pangeo-menu1.png`, tag: 'SPECIALS', description: 'Thin-crust pizzas straight from the wood-fired oven', priceRange: '₹425 - ₹725' },
      { title: 'Global Starters', chipTitle: 'Starters', image: `${MN}/pangeo-menu2.png`, tag: 'APPETIZERS', description: 'Flatbreads, small plates & continental starters', priceRange: '₹495 - ₹895' },
      { title: 'Mains & Desserts', chipTitle: 'Mains', image: `${MN}/pangeo-menu3.png`, tag: 'MAINS', description: 'Slow-cooked mains and a dessert list to finish', priceRange: '₹595 - ₹1,150' },
    ],
  },
  {
    name: 'Bastian Garden City', tagline: '2026 · Asian / Chinese / Seafood · Live Music', location: "St Mark's Road, Ashok Nagar", address: "St Mark's Road, Ashok Nagar, Bengaluru",
    latitude: 12.9719, longitude: 77.6003, rating: 4.4, reviewsCount: 1800, goingCount: 760, priceForTwo: 3000, distanceLabel: '2.0 km', venueType: 'Restaurant & Bar', music: 'Live Music', timing: '12:00 PM - 12:30 AM', ageLimit: '21+',
    statusLabel: 'OPEN NOW', slotsLeft: 9, categories: ['All', 'Popular'], isFeatured: false, sortOrder: 3,
    images: [`${V}/Bastian-Garden-City.jpg`, `${V}/Bastian-Garden-City1.jpg`, `${V}/Bastian-Garden-City3.jpg`, `${V}/Bastian-Garden-City4.jpg`], video: 'newImages/clip_3.mp4',
    description: 'The Garden City outpost of Bastian — Asian, Chinese and seafood plates with live music most nights and a kitchen worth booking ahead for.',
    amenities: ['Live Music', 'Seafood', 'Valet'], offers: ['Complimentary dessert on birthdays'],
    menus: [
      { title: 'European Classics', chipTitle: 'European', image: `${MN}/Bastian-Garden-City-menu1.png`, tag: 'MAINS', description: 'Wood-fired grills, pasta & continental mains', priceRange: '₹650 - ₹1,400' },
      { title: 'Bar & Cocktails', chipTitle: 'Bar', image: `${MN}/Bastian-Garden-City-menu2.png`, tag: 'BEVERAGES', description: 'Garden bar classics, cocktails & mocktails', priceRange: '₹495 - ₹795' },
    ],
  },
  {
    name: 'Cavore by Sourberry', tagline: '2026 · Luxury Dining / Nightlife · Till 12:30 AM', location: 'Field Marshal Cariappa Rd, Ashok Nagar', address: 'Field Marshal Cariappa Road, Ashok Nagar, Bengaluru',
    latitude: 12.9689, longitude: 77.6045, rating: 4.6, reviewsCount: 1500, goingCount: 1100, priceForTwo: 5500, distanceLabel: '2.3 km', venueType: 'Luxury Dining', music: 'Lounge • Deep House', timing: '12:00 PM - 12:30 AM', ageLimit: '21+',
    statusLabel: 'OPENS 12 PM', slotsLeft: 14, categories: ['All', 'Trending', 'Lounge'], isFeatured: true, sortOrder: 4,
    images: [`${V}/Cavore.jpg`, `${V}/Cavore1.jpg`, `${V}/Cavore2.jpg`, `${V}/Cavore5.jpg`], video: 'newImages/clip_4.mp4',
    description: 'Seventeen thousand square feet of fine dining that blurs into nightlife — a Michelin-star-inspired tasting menu, open skies and cocktails that run late. Closed Mondays.',
    amenities: ['Open Skies', 'Tasting Menu', 'Valet', 'VIP Booths'], offers: ['1 + 1 on every signature cocktail (Thu)'],
    menus: [
      { title: 'Continental & Italian', chipTitle: 'Continental', image: `${MN}/Cavore-menu1.png`, tag: 'MAINS', description: 'Wood-fired pizzas, pasta & continental mains', priceRange: '₹700 - ₹1,600' },
      { title: 'Rooftop Bar Menu', chipTitle: 'Bar', image: `${MN}/Cavore-menu2.png`, tag: 'BEVERAGES', description: 'Signature cocktails, beers & rooftop snacks', priceRange: '₹595 - ₹995' },
    ],
  },
  {
    name: 'Sunburn Union', tagline: '2026 · Electronic / Open Air · Till Late', location: 'Mantri Avenue, Koramangala', address: 'Mantri Avenue, Koramangala, Bengaluru',
    latitude: 12.9352, longitude: 77.6245, rating: 4.3, reviewsCount: 2300, goingCount: 2300, priceForTwo: 3500, distanceLabel: '4.6 km', venueType: 'Night Club', music: 'Electronic • Open Air', timing: '6:00 PM - 1:00 AM', ageLimit: '21+',
    statusLabel: 'OPEN NOW', slotsLeft: 11, categories: ['All', 'Trending', 'Techno'], isFeatured: false, sortOrder: 5,
    images: [`${V}/Sunburn-Union.jpg`, `${V}/Sunburn-Union1.jpg`, `${V}/Sunburn-Union3.jpg`, `${V}/Sunburn-Union5.jpg`], video: 'newImages/clip_1.mp4',
    description: 'Sunburn Union off Mantri Avenue — the Koramangala address for open-air electronic sets, minutes from Passport Office and busiest when the city wakes up.',
    amenities: ['Open Air', 'Live DJ', 'Parking'], offers: ['Buy 2 passes, get the third free (Sun)'],
    menus: [
      { title: 'Asian & Continental', chipTitle: 'Asian', image: `${MN}/Sunburn-Union-menu1.png`, tag: 'MAINS', description: 'Small plates, Asian curries & continental mains', priceRange: '₹525 - ₹1,250' },
      { title: 'Bar Snacks', chipTitle: 'Snacks', image: `${MN}/Sunburn-Union-menu2.png`, tag: 'APPETIZERS', description: 'Chilli wings, sliders & sharing plates', priceRange: '₹345 - ₹695' },
      { title: 'Cocktails & Mocktails', chipTitle: 'Cocktails', image: `${MN}/Sunburn-Union-menu3.png`, tag: 'BEVERAGES', description: 'Rooftop cocktails, mocktails & fine spirits', priceRange: '₹495 - ₹895' },
    ],
  },
];

async function seedVenues() {
  const out = {};
  for (const v of VENUES) {
    const { images, video, menus, ...rest } = v;
    const doc = await Venue.findOneAndUpdate(
      { name: v.name },
      { $set: { ...rest, imageUrls: await upAll(images), videoUrl: await up(video), menus: await Promise.all(menus.map(async (m) => ({ ...m, image: await up(m.image) }))), isActive: true } },
      { upsert: true, returnDocument: 'after' },
    );
    out[v.name] = doc;
  }
  console.log(`  venues: ${Object.keys(out).length}`);
  return out;
}

async function seedOffers(venues) {
  const banners = [
    { title: 'Juliet Sundays', subtitle: 'Flat 40% off on tables before 11 PM', code: 'JUL40', venueLabel: 'Juliet · 1 MG Mall, MG Road', dateLabel: 'SUN, 11 OCT', image: `${V}/juliet.jpg`, tag: 'LIMITED', v: 'Juliet' },
    { title: 'Pangeo · Global Dining', subtitle: 'Free entry for the first 100 members', code: 'PANG100', venueLabel: 'Pangeo · Forum Rex Walk', dateLabel: 'FRI, 09 OCT', image: `${V}/pangeo.jpg`, tag: 'TONIGHT', v: 'Pangeo' },
    { title: 'Gold Member Hour', subtitle: '1 + 1 on every signature cocktail', code: 'GOLDHR', venueLabel: 'All partner venues', dateLabel: 'EVERY THU', image: `${V}/Cavore.jpg`, tag: 'MEMBERS' },
    { title: 'Sunburn Union Sundays', subtitle: 'Buy 2 passes, get the third free', code: 'SUNB3', venueLabel: 'Sunburn Union · Koramangala', dateLabel: 'SUN, 11 OCT', image: `${V}/Sunburn-Union.jpg`, tag: 'HOT', v: 'Sunburn Union' },
  ];
  for (const [i, b] of banners.entries()) {
    const { v, ...rest } = b;
    await Offer.findOneAndUpdate({ code: b.code }, { $set: { ...rest, image: await up(b.image), venue: v ? venues[v]?._id : undefined, sortOrder: i + 1, isActive: true } }, { upsert: true });
  }
  const packages = [
    { tabTitle: 'Corporate', cardTitle: 'Team offsites & client dinners', cardSubtitle: 'Semi-private mezzanine for 20–60 guests, curated set menus, AV & projector included.', image: 'offer/offer1.jpeg' },
    { tabTitle: 'Group', cardTitle: 'Group celebrations & VIP tables', cardSubtitle: 'Exclusive group deals for 10+ guests with custom beverage packages and dedicated VIP service.', image: 'offer/offer2.jpeg' },
    { tabTitle: 'Birthday', cardTitle: 'Birthday bashes & custom cakes', cardSubtitle: 'Celebrate your special day with a complimentary cake and decorations for groups of 8+.', image: 'offer/offer3.jpeg' },
  ];
  for (const [i, p] of packages.entries()) await OfferPackage.findOneAndUpdate({ tabTitle: p.tabTitle, venue: null }, { $set: { ...p, image: await up(p.image), sortOrder: i + 1, isActive: true } }, { upsert: true });
  console.log(`  offers: ${banners.length}, offer packages: ${packages.length}`);
}

async function seedEvents(venues) {
  const S = 'social';
  const events = [
    { name: 'Neon Nights Festival', organizer: 'Infinight Presents', v: 'Juliet', eventType: 'Music Festival', day: 7, hour: 20, price: 1500, priceLabel: '₹1,500 onwards', interested: 2500, description: 'Experience the ultimate neon glow party with top DJs and immersive visuals.', images: [`${S}/social1.jpeg`, `${S}/social2.jpeg`], videos: [`${S}/social5.mp4`], isFeatured: true },
    { name: 'Underground Techno', organizer: 'Bass Drop', v: 'Pangeo', eventType: 'Club Night', day: 14, hour: 22, price: 2000, priceLabel: '₹2,000 onwards', interested: 1200, description: 'Deep bass, laser shows, and non-stop techno till dawn.', images: [`${S}/social3.jpeg`, `${S}/social4.jpeg`], videos: [`${S}/social8.mp4`] },
    { name: 'Sunset Rooftop Party', organizer: 'SkyHigh Events', v: 'Sunburn Union', eventType: 'Rooftop Party', day: 10, hour: 17, price: 3000, priceLabel: '₹3,000 for two', interested: 800, description: 'Chill vibes, cocktails, and sunset views with acoustic live music.', images: [`${S}/social6.jpeg`, `${S}/social7.jpeg`], videos: [`${S}/social13.mp4`], isFeatured: true },
    { name: 'Midnight Masquerade', organizer: 'Elite Ent.', v: 'Cavore by Sourberry', eventType: 'Themed Night', day: 21, hour: 21, price: 5000, priceLabel: '₹5,000 per couple', interested: 3100, description: 'A mysterious night of elegance, masks, and premium champagne.', images: [`${S}/social9.jpeg`, `${S}/social10.jpeg`] },
    { name: 'Sunday Sundowner', organizer: 'Beachside Vibes', v: 'Bastian Garden City', eventType: 'Day Party', day: 28, hour: 16, price: 2500, priceLabel: '₹2,500 onwards', interested: 1800, description: 'End the weekend right with tropical house music and ocean views.', images: [`${S}/social11.jpeg`, `${S}/social12.jpeg`] },
    { name: 'Bollywood Retro Night', organizer: 'Desi Swag', v: 'Juliet', eventType: 'Club Night', day: 35, hour: 20, price: 1000, priceLabel: '₹1,000 entry', interested: 4500, description: 'Dance to the iconic hits of the 80s and 90s Bollywood.', images: [`${S}/social14.jpeg`, `${S}/social15.jpeg`, `${S}/social17.jpeg`] },
  ];
  for (const e of events) {
    const venue = venues[e.v];
    const startsAt = daysFromNow(e.day, e.hour, 0);
    await Event.findOneAndUpdate(
      { name: e.name },
      { $set: {
        name: e.name, organizer: e.organizer, venue: venue?._id, venueName: venue?.name, location: `${venue.name} · ${venue.location}`, address: venue.address, latitude: venue.latitude, longitude: venue.longitude,
        description: e.description, eventType: e.eventType, startsAt, endsAt: new Date(startsAt.getTime() + 6 * 3600000), price: e.price, priceLabel: e.priceLabel, interestedCount: e.interested,
        imageUrls: await upAll(e.images), videoUrls: await upAll(e.videos || []), amenities: venue.amenities, offers: ['Early bird discount'], isFeatured: !!e.isFeatured, isActive: true } },
      { upsert: true },
    );
  }
  console.log(`  events: ${events.length}`);
}

async function seedSocial(plans) {
  const members = [
    { phone: '9000000001', username: 'bianca.arora', name: 'Bianca Arora', tier: 'Gold', dir: 'bianca', avatar: 'bianca/p1.jpg', bio: 'Weekend glow ✨ | Bengaluru nights' },
    { phone: '9000000002', username: 'daman.raj', name: 'Daman Raj', tier: 'Diamond', dir: 'daman', avatar: 'daman/p1.jpg', bio: 'Bass, beats & good company 🔥' },
    { phone: '9000000003', username: 'nehreet.kaur', name: 'Nehreet Kaur', tier: 'Gold', dir: 'nehreet', avatar: 'nehreet/profile.jpg', bio: 'Dance floor regular 💃' },
    { phone: '9000000004', username: 'sahej.garewall', name: 'Sahej Garewall', tier: 'Silver', dir: 'sahej', avatar: 'sahej/p1.jpg', bio: 'Rooftops and late nights 🌇' },
    { phone: '9000000005', username: 'sparya', name: 'Sparya', tier: 'Silver', dir: 'sparya', avatar: 'sparya/p1.jpg', bio: 'Chasing the next drop 🎧' },
  ];
  const created = [];
  for (const m of members) {
    const user = await User.findOneAndUpdate(
      { countryCode: '+91', phone: m.phone },
      { $set: { name: m.name, username: m.username, email: `${m.username.replace(/\./g, '')}@example.com`, dob: '1995-06-15', avatar: await up(`social/${m.avatar}`), bio: m.bio, isVerified: true, status: 'active',
        stats: { nightsCount: 40 + created.length * 7, monthlyNights: 6, monthlyVenues: 3, favouriteDj: 'Kyra', weeklyActivity: [0.35, 0.55, 0.4, 0.7, 0.6, 0.95, 1.0] } } },
      { upsert: true, returnDocument: 'after' },
    );
    const plan = plans.find((p) => p.name === m.tier);
    if (plan && !(await UserSubscription.exists({ user: user._id, status: 'active' }))) {
      const sub = await UserSubscription.create({ user: user._id, plan: plan._id, planName: plan.name, amount: plan.amount, endsAt: new Date(Date.now() + 25 * 86400000) });
      user.tier = plan.name; user.activeSubscription = sub._id; await user.save();
    }
    created.push({ ...m, user });
  }

  if (await Post.countDocuments()) { console.log('  posts: already present, skipped'); return; }

  const captions = [
    ['Weekend glow', 'Best nights are the ones we never planned. ✨'], ['After hours', 'When the DJ plays your song at 2 AM. 🎧'], ['Floor was insane', 'Nothing but bass and good company tonight. 🔥'],
    ['Golden hour', 'Best rooftop skyline in the city. 🌆🍹'], ['Squad goals', 'Same squad, different city, same energy. 🔥'],
  ];
  let n = 0;
  const posts = [];
  for (const m of created) {
    const dir = path.join(ASSETS, 'social', m.dir);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const imgs = files.filter((f) => /^p([2-9]|1\d)\.jpg$/.test(f)).slice(0, 6);
    const vids = files.filter((f) => f.endsWith('.mp4'));
    const chunks = [imgs.slice(0, 3), imgs.slice(3, 4), imgs.slice(4, 6)].filter((c) => c.length);
    for (const c of chunks) {
      const [h, t] = captions[n % captions.length];
      posts.push({ author: m.user._id, captionHighlight: h, description: t, media: (await upAll(c.map((f) => `social/${m.dir}/${f}`))).map((url) => ({ type: 'image', url })), createdAt: new Date(Date.now() - (n + 1) * 3.2 * 3600000) });
      n += 1;
    }
    if (vids[0]) {
      const [h, t] = captions[n % captions.length];
      posts.push({ author: m.user._id, captionHighlight: h, description: t, media: [{ type: 'video', url: await up(`social/${m.dir}/${vids[0]}`) }], createdAt: new Date(Date.now() - (n + 1) * 3.2 * 3600000) });
      n += 1;
    }
  }
  const docs = await Post.insertMany(posts, { timestamps: false });

  // likes, comments, follows
  const users = created.map((c) => c.user);
  const sampleComments = ['The bass drop in this club was unbelievable! 🔥🔊', 'Totally agree! Unforgettable night 🎉', 'Track ID at 0:15 was insane 🎛️', 'Take me with you next time 😍', 'Vibes!!! 🙌'];
  for (const [i, p] of docs.entries()) {
    const likers = users.filter((u) => String(u._id) !== String(p.author)).slice(0, 1 + (i % 4));
    await Like.insertMany(likers.map((u) => ({ post: p._id, user: u._id })));
    const commenters = likers.slice(0, 2);
    let cc = 0;
    for (const [j, u] of commenters.entries()) { await Comment.create({ post: p._id, user: u._id, description: sampleComments[(i + j) % sampleComments.length] }); cc += 1; }
    await Post.updateOne({ _id: p._id }, { likesCount: likers.length, commentsCount: cc, viewsCount: 200 + i * 87 }, { timestamps: false });
  }
  for (const a of users) for (const b of users) if (String(a._id) !== String(b._id) && (a.phone.slice(-1) + b.phone.slice(-1)) % 2 === 0) await Follow.updateOne({ follower: a._id, following: b._id }, {}, { upsert: true });
  console.log(`  members: ${created.length}, posts: ${docs.length}`);
}

async function main() {
  await connectDb();
  const st = await storage.init();
  console.log(`[seed] storage=${st.active}${st.lastError ? ` (${st.lastError})` : ''}  assets=${ASSETS}`);
  if (!fs.existsSync(ASSETS)) console.warn(`[seed] SEED_ASSETS_DIR not found: records will be created without images`);
  if (process.argv.includes('--reset')) {
    console.log('[seed] --reset: clearing collections');
    await Promise.all([Venue, Event, Offer, OfferPackage, SubscriptionPlan, Post, Like, Comment, Follow, UserSubscription, Setting].map((m) => m.deleteMany({})));
    await User.deleteMany({ phone: /^90000000/ });
  }
  await ensureAdmin();
  const plans = await seedPlans();
  const venues = await seedVenues();
  await seedOffers(venues);
  await seedEvents(venues);
  await seedSocial(plans);
  for (const [k, v] of Object.entries(settings.DEFAULTS)) await Setting.updateOne({ key: k }, { $setOnInsert: { value: v } }, { upsert: true });
  console.log('[seed] done');
  await mongoose.disconnect();
}

main().catch((e) => { console.error('[seed] failed:', e); process.exit(1); });
