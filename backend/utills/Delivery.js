// utills/Delivery.js
// Creates the delivery for an order and assigns a delivery partner to it.
//
//   createDeliveryForOrder(order)  -> safe to call many times for the same order
//                                     (paid by browser + webhook, or COD at placing time)
//   assignPendingDeliveries()      -> gives a partner to deliveries still waiting for one
//                                     (call it when a partner goes online / becomes available)

const Delivery = require("../models/Delivery");
const DeliveryPartner = require("../models/DeliveryPartner");
const Store = require("../models/Store");

// deliveries that still keep a partner busy
const OPEN_STATUSES = ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY"];

// 4 digit code. The customer tells it to the partner when the order arrives.
const makeOtp = () => String(Math.floor(1000 + Math.random() * 9000));

// Which store sends this order?
// Your Delivery needs a store. If your Order already saves one, it is used.
// Otherwise the first store is used. CHANGE THIS to your own rule
// (for example: the store that has the stock in StoreInventory).
const findStoreId = async (order) => {
    if (order.store) return order.store;

    const store = await Store.findOne().sort({ createdAt: 1 });
    return store ? store._id : null;
};

// the ready partner who has the fewest open deliveries right now
const pickPartner = async () => {
    const partners = await DeliveryPartner.find({
        status: "ACTIVE",
        isOnline: true,
        isAvailable: true
    });

    if (partners.length === 0) return null;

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

    let best = partners[0];

    for (const partner of partners) {
        if ((load.get(String(partner._id)) || 0) < (load.get(String(best._id)) || 0)) {
            best = partner;
        }
    }

    return best;
};

const assignPartner = async (delivery) => {
    const partner = await pickPartner();

    if (!partner) {
        return delivery;       // stays PENDING until a partner is free
    }

    delivery.deliveryPartner = partner._id;
    delivery.deliveryStatus = "ASSIGNED";
    delivery.pickupTime = new Date();
    await delivery.save();

    return delivery;
};

const createDeliveryForOrder = async (order) => {
    if (!order) return null;

    // one delivery per order
    let existing = await Delivery.findOne({ order: order._id });

    if (existing) {
        if (!existing.deliveryPartner && existing.deliveryStatus === "PENDING") {
            await assignPartner(existing);
        }
        return existing;
    }

    const storeId = await findStoreId(order);

    if (!storeId) {
        throw new Error("No store found for this order");
    }

    const delivery = await Delivery.create({
        order: order._id,
        store: storeId,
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
    createDeliveryForOrder,
    assignPendingDeliveries
};