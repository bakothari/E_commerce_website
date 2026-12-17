// utills/Delivery.js
// Creates the delivery for an order and assigns a delivery partner to it.
//
// A partner is chosen only if he is: ACTIVE, online, available AND inside the radius around
// the store. Among those, the one with the fewest open deliveries wins (nearest breaks a tie).
//
//   createDeliveryForOrder(order)  -> safe to call many times for the same order
//   assignPendingDeliveries()      -> gives a partner to deliveries still waiting for one
//                                     (call it when a partner goes online / becomes available)
//
// Radius: set DELIVERY_RADIUS_KM in .env / Render (default 5 km).

const Delivery = require("../models/Delivery");
const DeliveryPartner = require("../models/DeliveryPartner");
const Store = require("../models/Store");

const RADIUS_KM = Number(process.env.DELIVERY_RADIUS_KM) || 5;
// each store has its own serviceRadius (km); the .env value is the fallback
const getRadiusKm = (store) => Number(store?.serviceRadius) || RADIUS_KM;
// deliveries that still keep a partner busy
const OPEN_STATUSES = ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY"];

// 4 digit code. The customer tells it to the partner when the order arrives.
const makeOtp = () => String(Math.floor(1000 + Math.random() * 9000));


// ---------- LOCATION HELPERS ----------

// Reads a point from the shapes people usually save:
//   { lat: 26.9, lng: 75.8 }   { latitude: 26.9, longitude: 75.8 }
//   { coordinates: [75.8, 26.9] }   (GeoJSON: longitude first)
const getPoint = (loc) => {
    if (!loc || typeof loc !== "object") return null;

    let lat;
    let lng;

    if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
        lng = loc.coordinates[0];
        lat = loc.coordinates[1];
    }
    else {
        lat = loc.lat ?? loc.latitude;
        lng = loc.lng ?? loc.lon ?? loc.long ?? loc.longitude;
    }

    if (lat === undefined || lat === null || lat === "" ||
        lng === undefined || lng === null || lng === "") {
        return null;
    }

    lat = Number(lat);
    lng = Number(lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

    return { lat, lng };
};

// WHERE IS THE STORE? If your Store model saves its location under another name, add it here.
const getStorePoint = (store) =>
    getPoint(store?.location) ||
    getPoint(store?.coordinates) ||
    getPoint(store?.geo) ||
    getPoint(store?.address?.location) ||
    getPoint(store);

// straight line distance in km (haversine)
const distanceKm = (a, b) => {
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);

    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;

    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};


// ---------- PICKING THE PARTNER ----------

// Which store sends this order?
// If your Order already saves a store it is used. Otherwise the first store.
// CHANGE THIS to your own rule (for example: the store that has the stock in StoreInventory).
const findStore = async (order) => {
    if (order.store) return Store.findById(order.store);

    return Store.findOne().sort({ createdAt: 1 });
};

// partners who can take a delivery now, each with the distance to the store and the open deliveries
const getCandidates = async (store) => {
    const storePoint = getStorePoint(store);

    const partners = await DeliveryPartner.find({
        status: "ACTIVE",
        isOnline: true,
        isAvailable: true
    }).populate("user", "name mobile phone");

    if (partners.length === 0) return [];

    const busy = await Delivery.aggregate([
        {
            $match: {
                deliveryPartner: { $in: partners.map((p) => p._id) },
                deliveryStatus: { $in: OPEN_STATUSES }
            }
        },
        { $group: { _id: "$deliveryPartner", count: { $sum: 1 } } }
    ]);

    const load = new Map(busy.map((b) => [String(b._id), b.count]));

    return partners.map((partner) => {
        const point = getPoint(partner.currentLocation);

        return {
            partner,
            openDeliveries: load.get(String(partner._id)) || 0,
            distanceKm: storePoint && point ? distanceKm(storePoint, point) : null,
            hasLocation: Boolean(point)
        };
    });
};

// the best partner for this store, or null
const pickPartner = async (store) => {
    const storePoint = getStorePoint(store);
    let candidates = await getCandidates(store);

    if (storePoint) {
        const radius = getRadiusKm(store);
        candidates = candidates.filter(
            (c) => c.distanceKm !== null && c.distanceKm <= radius
        );
    }
    else {
        console.log("Store has no location, so the radius check was skipped:", store?._id);
    }

    if (candidates.length === 0) return null;

    candidates.sort(
        (a, b) =>
            a.openDeliveries - b.openDeliveries ||
            (a.distanceKm ?? 0) - (b.distanceKm ?? 0)
    );

    return candidates[0];
};

const assignPartner = async (delivery) => {
    const store = await Store.findById(delivery.store);

    if (!store) return delivery;

    const best = await pickPartner(store);

    if (!best) {
        return delivery;       // stays PENDING until a partner is free and near
    }

    delivery.deliveryPartner = best.partner._id;
    delivery.deliveryStatus = "ASSIGNED";
    delivery.pickupTime = new Date();
    await delivery.save();

    return delivery;
};


// ---------- PUBLIC FUNCTIONS ----------

const createDeliveryForOrder = async (order) => {
    if (!order) return null;

    // one delivery per order
    const existing = await Delivery.findOne({ order: order._id });

    if (existing) {
        if (!existing.deliveryPartner && existing.deliveryStatus === "PENDING") {
            await assignPartner(existing);
        }
        return existing;
    }

    const store = await findStore(order);

    if (!store) {
        throw new Error("No store found for this order");
    }

    const delivery = await Delivery.create({
        order: order._id,
        store: store._id,
        deliveryStatus: "PENDING",
        deliveryOtp: makeOtp(),
        deliveryAddress: {
            name: order.address?.name,
            phone: order.address?.phone,
            line1: order.address?.line1,
            city: order.address?.city,
            state: order.address?.state,
            pincode: order.address?.pincode,
            type: order.address?.type
        }
    });

    return assignPartner(delivery);
};

const assignPendingDeliveries = async () => {
    const waiting = await Delivery.find({
        deliveryStatus: "PENDING",
        deliveryPartner: null
    }).sort({ createdAt: 1 });

    for (const delivery of waiting) {
        await assignPartner(delivery);
    }

    return waiting.length;
};

module.exports = {
    RADIUS_KM,
    OPEN_STATUSES,
    getPoint,
    getStorePoint,
    distanceKm,
    getCandidates,
    createDeliveryForOrder,
    assignPendingDeliveries
};