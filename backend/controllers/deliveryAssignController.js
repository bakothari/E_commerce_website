// controllers/deliveryAssignController.js
//
// ADMIN / STORE STAFF
//   listDeliveries            GET  /delivery/admin/list?status=PENDING
//   nearbyPartners            GET  /delivery/:id/nearby-partners
//   assignManually            POST /delivery/assign
//   autoAssign                POST /delivery/:id/auto-assign
//   partnerUsers              GET  /delivery/partner-users
//   createPartner             POST /delivery/partners
//   setPartnerStatusByAdmin   POST /delivery/partners/:id/status
//
// THE DELIVERY PARTNER HIMSELF
//   setMyStatus               POST /delivery/me/status
//   setMyLocation             POST /delivery/me/location

const Delivery = require("../models/Delivery");
const DeliveryPartner = require("../models/DeliveryPartner");
const Store = require("../models/Store");
const Order = require("../models/Order");
const User = require("../models/User");
const Role = require("../models/Role");        // <-- change the path if your role model has another name

const {
    RADIUS_KM,
    OPEN_STATUSES,
    getStorePoint,
    getPoint,
    distanceKm,
    getCandidates,
    createDeliveryForOrder,
    assignPendingDeliveries
} = require("../utills/Delivery");

const round = (n) => (n === null ? null : Math.round(n * 100) / 100);

// each store has its own serviceRadius (km); the .env value is the fallback
const getRadius = (store) => Number(store?.serviceRadius) || RADIUS_KM;


// =====================================================================
//  ADMIN: deliveries
// =====================================================================

// ---------- GET /delivery/admin/list?status=PENDING ----------
const listDeliveries = async (req, res) => {
    try {
        const filter = {};

        if (req.query.status) {
            filter.deliveryStatus = req.query.status;
        }

        const deliveries = await Delivery.find(filter)
            .sort({ createdAt: -1 })
            .limit(100)
            .populate("order", "orderNumber bill paymentMethod paymentStatus")
            .populate("store", "name")
            .populate({
                path: "deliveryPartner",
                select: "vehicleType vehicleNumber user",
                populate: { path: "user", select: "name mobile phone" }
            })
            .lean();

        return res.status(200).json({ deliveries });
    }
    catch (err) {
        console.log(err);
        return res.status(500).json({ message: "Could not load deliveries" });
    }
};

// ---------- GET /delivery/:id/nearby-partners ----------
const nearbyPartners = async (req, res) => {
    try {
        const delivery = await Delivery.findById(req.params.id);

        if (!delivery) {
            return res.status(404).json({ message: "Delivery not found" });
        }

        const store = await Store.findById(delivery.store);
        const storePoint = getStorePoint(store);
        const radius = getRadius(store);

        const candidates = await getCandidates(store);

        const partners = candidates
            .map((c) => ({
                partnerId: c.partner._id,
                name: c.partner.user?.name || "",
                phone: c.partner.user?.mobile || c.partner.user?.phone || "",
                vehicle: `${c.partner.vehicleType} ${c.partner.vehicleNumber}`,
                openDeliveries: c.openDeliveries,
                hasLocation: c.hasLocation,
                distanceKm: round(c.distanceKm),
                withinRadius: c.distanceKm !== null && c.distanceKm <= radius
            }))
            .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

        return res.status(200).json({
            radiusKm: radius,
            storeHasLocation: Boolean(storePoint),
            partners
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Delivery id is not valid" });
        }

        return res.status(500).json({ message: "Could not load partners" });
    }
};

// ---------- POST /delivery/assign   body: { deliveryId, partnerId, force } ----------
// force: true  -> allow a partner who is outside the radius
const assignManually = async (req, res) => {
    try {
        const { deliveryId, partnerId, force } = req.body;

        if (!deliveryId || !partnerId) {
            return res.status(400).json({ message: "deliveryId and partnerId are required" });
        }

        const delivery = await Delivery.findById(deliveryId);

        if (!delivery) {
            return res.status(404).json({ message: "Delivery not found" });
        }

        // once the order is picked up the partner can not be changed
        if (!["PENDING", "ASSIGNED"].includes(delivery.deliveryStatus)) {
            return res.status(400).json({
                message: `A delivery that is ${delivery.deliveryStatus} can not get a new partner`
            });
        }

        const partner = await DeliveryPartner.findById(partnerId);

        if (!partner) {
            return res.status(404).json({ message: "Delivery partner not found" });
        }

        if (partner.status !== "ACTIVE" || !partner.isOnline || !partner.isAvailable) {
            return res.status(400).json({ message: "This partner is not online and available" });
        }

        // radius check
        const store = await Store.findById(delivery.store);
        const storePoint = getStorePoint(store);
        const partnerPoint = getPoint(partner.currentLocation);
        const radius = getRadius(store);

        let km = null;

        if (storePoint && partnerPoint) {
            km = distanceKm(storePoint, partnerPoint);
        }

        if (storePoint && !force) {
            if (km === null) {
                return res.status(400).json({
                    message: "This partner has no location. Send force: true to assign anyway."
                });
            }

            if (km > radius) {
                return res.status(400).json({
                    message: `This partner is ${round(km)} km from the store. The limit is ${radius} km. Send force: true to assign anyway.`
                });
            }
        }

        delivery.deliveryPartner = partner._id;
        delivery.deliveryStatus = "ASSIGNED";
        delivery.pickupTime = new Date();
        await delivery.save();

        return res.status(200).json({
            message: "Delivery partner assigned",
            distanceKm: round(km),
            delivery
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "An id is not valid" });
        }

        return res.status(500).json({ message: "Could not assign the partner" });
    }
};

// ---------- POST /delivery/:id/auto-assign ----------
const autoAssign = async (req, res) => {
    try {
        const delivery = await Delivery.findById(req.params.id);

        if (!delivery) {
            return res.status(404).json({ message: "Delivery not found" });
        }

        const order = await Order.findById(delivery.order);

        const result = await createDeliveryForOrder(order);

        return res.status(200).json({
            message: result.deliveryPartner
                ? "Delivery partner assigned"
                : "No online partner is inside the radius right now",
            delivery: result
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Delivery id is not valid" });
        }

        return res.status(500).json({ message: "Could not assign the partner" });
    }
};


// =====================================================================
//  ADMIN: delivery partners
// =====================================================================

// users who have a delivery partner role (works whether user.role is a reference or text)
const findDeliveryRoleUsers = async () => {
    const roles = await Role.find({ name: /delivery/i }).select("_id");
    const roleIds = roles.map((r) => r._id);

    const rolePath = User.schema.path("role");
    const isReference = rolePath && /objectid/i.test(rolePath.instance);

    const filter = isReference ? { role: { $in: roleIds } } : { role: /delivery/i };

    return User.find(filter).select("name email mobile phone").lean();
};

// ---------- GET /delivery/partner-users ----------
// users with the delivery role, and whether they already have a partner profile
// ---------- GET /delivery/partner-users ----------
const partnerUsers = async (req, res) => {
    try {
        const users = await findDeliveryRoleUsers();

        const profiles = await DeliveryPartner.find({
            user: { $in: users.map((u) => u._id) }
        }).lean();

        const byUser = new Map(profiles.map((p) => [String(p.user), p]));

        // how many open deliveries each partner has
        const busy = await Delivery.aggregate([
            {
                $match: {
                    deliveryPartner: { $in: profiles.map((p) => p._id) },
                    deliveryStatus: { $in: OPEN_STATUSES }
                }
            },
            { $group: { _id: "$deliveryPartner", count: { $sum: 1 } } }
        ]);
        const load = new Map(busy.map((b) => [String(b._id), b.count]));

        // the store the distance is measured from
        const store = await Store.findOne().sort({ createdAt: 1 });
        const storePoint = getStorePoint(store);
        const radius = getRadius(store);

        return res.status(200).json({
            store: {
                hasCoordinates: Boolean(storePoint),
                radiusKm: radius
            },
            users: users.map((u) => {
                const p = byUser.get(String(u._id));
                const point = p ? getPoint(p.currentLocation) : null;
                const km = storePoint && point ? distanceKm(storePoint, point) : null;

                return {
                    userId: u._id,
                    partnerId: p ? p._id : null,
                    name: u.name || "",
                    email: u.email || "",
                    phone: u.mobile || u.phone || "",
                    hasProfile: Boolean(p),
                    isOnline: p ? p.isOnline : false,
                    isAvailable: p ? p.isAvailable : false,
                    status: p ? p.status : null,
                    vehicle: p ? `${p.vehicleType} ${p.vehicleNumber}` : "",
                    location: point,
                    lastLocationAt: p ? p.lastLocationAt : null,
                    distanceKm: round(km),
                    withinRadius: km !== null && km <= radius,
                    openDeliveries: p ? load.get(String(p._id)) || 0 : 0,
                    totalDeliveries: p ? p.totalDeliveries : 0
                };
            })
        });
    }
    catch (err) {
        console.log(err);
        return res.status(500).json({ message: "Could not load delivery users" });
    }
};
// ---------- POST /delivery/partners ----------
// body: { userId, vehicleType, vehicleNumber, drivingLicenseNumber }
const createPartner = async (req, res) => {
    try {
        const { userId, vehicleType, vehicleNumber, drivingLicenseNumber } = req.body;

        if (!userId || !vehicleType || !vehicleNumber || !drivingLicenseNumber) {
            return res.status(400).json({
                message: "User, vehicle type, vehicle number and licence number are required"
            });
        }

        // the user must really have the delivery role
        const users = await findDeliveryRoleUsers();

        if (!users.some((u) => String(u._id) === String(userId))) {
            return res.status(400).json({ message: "This user does not have the delivery partner role" });
        }

        if (await DeliveryPartner.findOne({ user: userId })) {
            return res.status(400).json({ message: "This user is already a delivery partner" });
        }

        const partner = await DeliveryPartner.create({
            user: userId,
            vehicleType,
            vehicleNumber,
            drivingLicenseNumber,
            isOnline: false,        // the partner goes online from his own app
            isAvailable: true,
            status: "ACTIVE"
        });

        return res.status(201).json({ message: "Delivery partner created", partner });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "User id is not valid" });
        }

        return res.status(500).json({ message: "Could not create the partner" });
    }
};


// =====================================================================
//  ONLINE / OFFLINE and LOCATION
// =====================================================================

// when a partner becomes ready, give him the deliveries that were waiting
const afterPartnerReady = async (partner) => {
    if (partner.isOnline && partner.isAvailable && partner.status === "ACTIVE") {
        try {
            await assignPendingDeliveries();
        }
        catch (err) {
            console.log("Could not assign waiting deliveries:", err.message);
        }
    }
};

// ---------- POST /delivery/me/status  (the PARTNER himself) ----------
// body: { isOnline: true, lat: 19.17, lng: 72.85 }   (lat/lng are needed to go online)
const setMyStatus = async (req, res) => {
    try {
        const partner = await DeliveryPartner.findOne({ user: req.user.id });

        if (!partner) {
            return res.status(404).json({ message: "You do not have a delivery partner profile" });
        }

        const { isOnline, lat, lng } = req.body;

        if (typeof isOnline !== "boolean") {
            return res.status(400).json({ message: "isOnline must be true or false" });
        }

        if (lat !== undefined || lng !== undefined) {
            const point = getPoint({ lat, lng });

            if (!point) {
                return res.status(400).json({ message: "Location is not valid" });
            }

            partner.currentLocation = point;
        }

        if (isOnline && !getPoint(partner.currentLocation)) {
            return res.status(400).json({ message: "Turn on your location to go online" });
        }

        partner.isOnline = isOnline;
        await partner.save();
        await afterPartnerReady(partner);

        return res.status(200).json({ message: isOnline ? "You are online" : "You are offline" });
    }
    catch (err) {
        console.log(err);
        return res.status(500).json({ message: "Could not change your status" });
    }
};

// ---------- POST /delivery/me/location  (the PARTNER keeps this updated) ----------
const setMyLocation = async (req, res) => {
    try {
        const point = getPoint({ lat: req.body.lat, lng: req.body.lng });

        if (!point) {
            return res.status(400).json({ message: "Location is not valid" });
        }

        const partner = await DeliveryPartner.findOneAndUpdate(
            { user: req.user.id },
            { $set: { currentLocation: point } },
            { new: true }
        );

        if (!partner) {
            return res.status(404).json({ message: "You do not have a delivery partner profile" });
        }

        return res.status(200).json({ message: "Location saved" });
    }
    catch (err) {
        console.log(err);
        return res.status(500).json({ message: "Could not save the location" });
    }
};

// ---------- POST /delivery/partners/:id/status  (ADMIN, for testing and support) ----------
// body: { isOnline: true }
// If the partner has no location yet, the store's location is used so he can be assigned.
const setPartnerStatusByAdmin = async (req, res) => {
    try {
        const partner = await DeliveryPartner.findById(req.params.id);

        if (!partner) {
            return res.status(404).json({ message: "Delivery partner not found" });
        }

        const { isOnline, isAvailable } = req.body;

        if (typeof isOnline === "boolean") partner.isOnline = isOnline;
        if (typeof isAvailable === "boolean") partner.isAvailable = isAvailable;

        if (partner.isOnline && !getPoint(partner.currentLocation)) {
            const store = await Store.findOne().sort({ createdAt: 1 });
            const storePoint = getStorePoint(store);

            if (!storePoint) {
                return res.status(400).json({
                    message: "The store has no coordinates, so there is no location to give this partner"
                });
            }

            partner.currentLocation = storePoint;
        }

        await partner.save();
        await afterPartnerReady(partner);

        return res.status(200).json({ message: "Partner updated", partner });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Partner id is not valid" });
        }

        return res.status(500).json({ message: "Could not update the partner" });
    }
};


module.exports = {
    listDeliveries,
    nearbyPartners,
    assignManually,
    autoAssign,
    partnerUsers,
    createPartner,
    setMyStatus,
    setMyLocation,
    setPartnerStatusByAdmin
};