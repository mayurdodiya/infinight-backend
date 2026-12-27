const ApiError = require('../utils/ApiError');
const { asyncHandler, paginate, listResponse, assertObjectId, pick, toBool } = require('../utils/helpers');
const Offer = require('../models/Offer');
const OfferPackage = require('../models/OfferPackage');
const Enquiry = require('../models/Enquiry');
const Venue = require('../models/Venue');

// Generic CRUD factory for the two simple admin-managed collections.
function crud(Model, fields, label, sort = { sortOrder: 1, createdAt: 1 }) {
  const clean = (b) => {
    const d = pick(b, fields);
    if (d.isActive !== undefined) d.isActive = toBool(d.isActive);
    if (d.sortOrder !== undefined) d.sortOrder = Number(d.sortOrder) || 0;
    // An empty venue means "not linked to a venue": clear it (previously the empty value was ignored, so a link could never be removed).
    if (d.venue === '' || d.venue === null) d.venue = null;
    return d;
  };
  return {
    list: asyncHandler(async (req, res) => {
      const filter = { isActive: true };
      if (req.query.venueId) filter.$or = [{ venue: req.query.venueId }, { venue: null }, { venue: { $exists: false } }];
      res.json({ success: true, data: await Model.find(filter).sort(sort) });
    }),
    adminList: asyncHandler(async (req, res) => {
      const p = paginate(req);
      const [rows, total] = await Promise.all([Model.find().sort(sort).skip(p.skip).limit(p.limit), Model.countDocuments()]);
      res.json(listResponse(rows, total, p));
    }),
    create: asyncHandler(async (req, res) => res.status(201).json({ success: true, message: `${label} created`, data: await Model.create(clean(req.body)) })),
    update: asyncHandler(async (req, res) => {
      assertObjectId(req.params.id);
      const row = await Model.findByIdAndUpdate(req.params.id, { $set: clean(req.body) }, { returnDocument: 'after', runValidators: true });
      if (!row) throw ApiError.notFound(`${label} not found`);
      res.json({ success: true, message: `${label} updated`, data: row });
    }),
    remove: asyncHandler(async (req, res) => {
      assertObjectId(req.params.id);
      const row = await Model.findByIdAndDelete(req.params.id);
      if (!row) throw ApiError.notFound(`${label} not found`);
      res.json({ success: true, message: `${label} deleted` });
    }),
  };
}

exports.offers = crud(Offer, ['title', 'subtitle', 'code', 'venueLabel', 'venue', 'dateLabel', 'image', 'tag', 'isActive', 'sortOrder'], 'Offer');
exports.packages = crud(OfferPackage, ['tabTitle', 'cardTitle', 'cardSubtitle', 'image', 'venue', 'isActive', 'sortOrder'], 'Offer package');

// POST /offer/enquiry   (user submits the venue "book / enquire" form)
exports.createEnquiry = asyncHandler(async (req, res) => {
  const { name, guests, date, contact, requirements, offerType, venueId, venueName } = req.body;
  if (!name || !String(name).trim()) throw ApiError.badRequest('Name is required');
  let venue;
  if (venueId) { assertObjectId(venueId, 'venueId'); venue = await Venue.findById(venueId).lean(); }
  const row = await Enquiry.create({
    user: req.user._id, venue: venue?._id, venueName: venue?.name || venueName, offerType, name: String(name).trim(),
    guests: guests === '' || guests === undefined ? undefined : Number(guests), date, contact, requirements,
  });
  res.status(201).json({ success: true, message: 'Your request has been submitted. Our team will contact you shortly.', data: row });
});

// GET /offer/enquiry/admin/list
exports.adminEnquiries = asyncHandler(async (req, res) => {
  const p = paginate(req);
  const filter = req.query.status ? { status: req.query.status } : {};
  const [rows, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('user', 'name phone countryCode email'),
    Enquiry.countDocuments(filter),
  ]);
  res.json(listResponse(rows, total, p));
});

exports.updateEnquiryStatus = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  if (!['new', 'contacted', 'confirmed', 'cancelled'].includes(req.body.status)) throw ApiError.badRequest('Invalid status');
  const row = await Enquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' });
  if (!row) throw ApiError.notFound('Enquiry not found');
  res.json({ success: true, data: row });
});
