// controllers/deliveryAssignController.js
//
// ADMIN / STORE STAFF
//   listDeliveries            GET    /delivery/admin/list?status=PENDING
//   nearbyPartners            GET    /delivery/:id/nearby-partners
//   assignManually            POST   /delivery/assign
//   autoAssign                POST   /delivery/:id/auto-assign
//   partnerUsers              GET    /delivery/partner-users
//   createPartner             POST   /delivery/partners
//   updatePartner             PUT    /delivery/partners/:id
//   deletePartner             DELETE /delivery/partners/:id
//   setPartnerStatusByAdmin   POST   /delivery/partners/:id/status
//
// THE DELIVERY PARTNER HIMSELF
//   setMyStatus               POST   /delivery/me/status
//   setMyLocation             POST   /delivery/me/location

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

const round = (n) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);

// each store has its own serviceRadius (km); the .env value is the fallback
const getRadius = (store) => Number(store?.serviceRadius) || RADIUS_KM;

const PARTNER_STATUSES = ["ACTIVE", "INACTIVE", "SUSPENDED"];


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
//  ADMIN: delivery partners (list, add, edit, delete)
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
// every user with the delivery role, with the partner profile, status, location and,
// for EVERY store, the distance and whether he is inside THAT store's own radius
const partnerUsers = async (req, res) => {
    try {
        const users = await findDeliveryRoleUsers();

        const profiles = await DeliveryPartner.find({
            user: { $in: users.map((u) => u._id) }
        }).lean();

        const byUser = new Map(profiles.map((p) => [String(p.user), p]));

        // open deliveries per partner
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

        // all stores, each with its own point and radius
        const stores = (await Store.find().sort({ createdAt: 1 }).lean()).map((s) => ({
            id: s._id,
            name: s.name,
            point: getStorePoint(s),
            radius: getRadius(s)
        }));

        return res.status(200).json({
            stores: stores.map((s) => ({
                _id: s.id,
                name: s.name,
                radiusKm: s.radius,
                hasCoordinates: Boolean(s.point)
            })),
            users: users.map((u) => {
                const p = byUser.get(String(u._id));
                const point = p ? getPoint(p.currentLocation) : null;

                const storeDistances = stores.map((s) => {
                    const km = s.point && point ? distanceKm(s.point, point) : null;

                    return {
                        storeId: s.id,
                        name: s.name,
                        radiusKm: s.radius,
                        distanceKm: round(km),
                        withinRadius: km !== null && km <= s.radius
                    };
                });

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
                    vehicleType: p ? p.vehicleType : "",
                    vehicleNumber: p ? p.vehicleNumber : "",
                    drivingLicenseNumber: p ? p.drivingLicenseNumber : "",
                    vehicle: p ? `${p.vehicleType} ${p.vehicleNumber}` : "",
                    location: point,
                    lastLocationAt: p ? p.lastLocationAt || null : null,
                    stores: storeDistances,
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
            vehicleType: String(vehicleType).trim(),
            vehicleNumber: String(vehicleNumber).trim(),
            drivingLicenseNumber: String(drivingLicenseNumber).trim(),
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

// ---------- PUT /delivery/partners/:id ----------
// body: { vehicleType, vehicleNumber, drivingLicenseNumber, status }  (send only what changes)
const updatePartner = async (req, res) => {
    try {
        const partner = await DeliveryPartner.findById(req.params.id);

        if (!partner) {
            return res.status(404).json({ message: "Delivery partner not found" });
        }

        const { vehicleType, vehicleNumber, drivingLicenseNumber, status } = req.body;

        if (vehicleType !== undefined) {
            if (!String(vehicleType).trim()) {
                return res.status(400).json({ message: "Vehicle type can not be empty" });
            }
            partner.vehicleType = String(vehicleType).trim();
        }

        if (vehicleNumber !== undefined) {
            if (!String(vehicleNumber).trim()) {
                return res.status(400).json({ message: "Vehicle number can not be empty" });
            }
            partner.vehicleNumber = String(vehicleNumber).trim();
        }

        if (drivingLicenseNumber !== undefined) {
            if (!String(drivingLicenseNumber).trim()) {
                return res.status(400).json({ message: "Licence number can not be empty" });
            }
            partner.drivingLicenseNumber = String(drivingLicenseNumber).trim();
        }

        if (status !== undefined) {
            if (!PARTNER_STATUSES.includes(status)) {
                return res.status(400).json({ message: "Status must be ACTIVE, INACTIVE or SUSPENDED" });
            }

            if (status !== "ACTIVE") {
                const open = await Delivery.countDocuments({
                    deliveryPartner: partner._id,
                    deliveryStatus: { $in: OPEN_STATUSES }
                });

                if (open > 0) {
                    return res.status(400).json({
                        message: `This partner still has ${open} open delivery. Assign it to someone else first.`
                    });
                }

                partner.isOnline = false;        // a partner who is not active can not be online
            }

            partner.status = status;
        }

        await partner.save();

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

// ---------- DELETE /delivery/partners/:id ----------
// Removes the partner PROFILE only. The user and the role stay.
// A partner who has any delivery history is not deleted: set him INACTIVE instead,
// so old orders still show who delivered them.
const deletePartner = async (req, res) => {
    try {
        const partner = await DeliveryPartner.findById(req.params.id);

        if (!partner) {
            return res.status(404).json({ message: "Delivery partner not found" });
        }

        const deliveries = await Delivery.countDocuments({ deliveryPartner: partner._id });

        if (deliveries > 0) {
            return res.status(400).json({
                message: "This partner has delivery history, so he can not be deleted. Set his status to INACTIVE instead."
            });
        }

        await DeliveryPartner.findByIdAndDelete(partner._id);

        return res.status(200).json({ message: "Delivery partner deleted" });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Partner id is not valid" });
        }

        return res.status(500).json({ message: "Could not delete the partner" });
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

        if (partner.status !== "ACTIVE") {
            return res.status(403).json({ message: "Your delivery account is not active" });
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
            partner.lastLocationAt = new Date();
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
            { $set: { currentLocation: point, lastLocationAt: new Date() } },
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
// If the partner has no location yet, the first store's location is used so he can be assigned.
const setPartnerStatusByAdmin = async (req, res) => {
    try {
        const partner = await DeliveryPartner.findById(req.params.id);

        if (!partner) {
            return res.status(404).json({ message: "Delivery partner not found" });
        }

        const { isOnline, isAvailable } = req.body;

        if (isOnline === true && partner.status !== "ACTIVE") {
            return res.status(400).json({ message: "Only an ACTIVE partner can go online" });
        }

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
            partner.lastLocationAt = new Date();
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
    updatePartner,
    deletePartner,
    setMyStatus,
    setMyLocation,
    setPartnerStatusByAdmin
};