// controllers/deliveryAssignController.js
// For ADMIN / STORE staff:
//   1. nearbyPartners  -> which partners are online and how far each one is from the store
//   2. assignManually  -> choose a partner yourself for a delivery
//   3. autoAssign      -> try the automatic assignment again for one delivery

const Delivery = require("../models/Delivery");
const DeliveryPartner = require("../models/DeliveryPartner");
const Store = require("../models/Store");
const User = require("../models/User");
const Role = require("../models/Role");
const {
    RADIUS_KM,
    getStorePoint,
    getPoint,
    distanceKm,
    getCandidates,
    createDeliveryForOrder
} = require("../utills/Delivery");

const round = (n) => (n === null ? null : Math.round(n * 100) / 100);

// ---------- GET /delivery/:id/nearby-partners ----------
const nearbyPartners = async (req, res) => {
    try {
        const delivery = await Delivery.findById(req.params.id);

        if (!delivery) {
            return res.status(404).json({ message: "Delivery not found" });
        }

        const store = await Store.findById(delivery.store);
        const storePoint = getStorePoint(store);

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
                withinRadius: c.distanceKm !== null && c.distanceKm <= RADIUS_KM
            }))
            .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

        return res.status(200).json({
            radiusKm: RADIUS_KM,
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

            if (km > RADIUS_KM) {
                return res.status(400).json({
                    message: `This partner is ${round(km)} km from the store. The limit is ${RADIUS_KM} km. Send force: true to assign anyway.`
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

        const Order = require("../models/Order");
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
        return res.status(500).json({ message: "Could not assign the partner" });
    }
};
// GET /delivery/admin/list?status=PENDING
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
// users who have a delivery partner role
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
const partnerUsers = async (req, res) => {
    try {
        const users = await findDeliveryRoleUsers();

        const profiles = await DeliveryPartner.find({
            user: { $in: users.map((u) => u._id) }
        }).lean();

        const byUser = new Map(profiles.map((p) => [String(p.user), p]));

        return res.status(200).json({
            users: users.map((u) => {
                const p = byUser.get(String(u._id));
                return {
                    userId: u._id,
                    name: u.name || "",
                    email: u.email || "",
                    phone: u.mobile || u.phone || "",
                    hasProfile: Boolean(p),
                    isOnline: p ? p.isOnline : false,
                    isAvailable: p ? p.isAvailable : false,
                    status: p ? p.status : null,
                    vehicle: p ? `${p.vehicleType} ${p.vehicleNumber}` : ""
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
module.exports = {
    nearbyPartners,
    assignManually,
    autoAssign,
    listDeliveries
};