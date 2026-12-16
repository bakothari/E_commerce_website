// controllers/myOrderController.js
// What a CUSTOMER sees about his own orders: the order, and the delivery with the partner.
// Only safe fields are sent (partner name, phone, vehicle). Never the licence or the user id.

const Order = require("../models/Order");
const Delivery = require("../models/Delivery");

// the delivery code is shown only while the order is still on its way
const SHOW_OTP = ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY"];

const shapeDelivery = (d) => {
    if (!d) return null;

    const partner = d.deliveryPartner;
    const user = partner?.user;

    return {
        status: d.deliveryStatus,
        otp: SHOW_OTP.includes(d.deliveryStatus) ? d.deliveryOtp : null,
        pickedUpAt: d.pickedUpAt || null,
        outForDeliveryAt: d.outForDeliveryAt || null,
        deliveredAt: d.deliveredAt || null,
        partner: partner
            ? {
                name: user?.name || "",
                phone: user?.mobile || user?.phone || "",
                vehicleType: partner.vehicleType || "",
                vehicleNumber: partner.vehicleNumber || ""
            }
            : null
    };
};

const loadDeliveries = (orderIds) =>
    Delivery.find({ order: { $in: orderIds } })
        .populate({
            path: "deliveryPartner",
            select: "vehicleType vehicleNumber user",
            populate: { path: "user", select: "name mobile phone" }
        })
        .lean();

// ---------- all orders of the logged in customer ----------
const getMyOrders = async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .lean();

        const deliveries = await loadDeliveries(orders.map((o) => o._id));
        const byOrder = new Map(deliveries.map((d) => [String(d.order), d]));

        return res.status(200).json({
            orders: orders.map((o) => ({
                ...o,
                delivery: shapeDelivery(byOrder.get(String(o._id)))
            }))
        });
    }
    catch (err) {
        console.log(err);
        return res.status(500).json({ message: "Could not load your orders" });
    }
};

// ---------- one order of the logged in customer ----------
const getMyOrderById = async (req, res) => {
    try {
        const order = await Order.findOne({ _id: req.params.id, user: req.user.id }).lean();

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        const [delivery] = await loadDeliveries([order._id]);

        return res.status(200).json({
            order: { ...order, delivery: shapeDelivery(delivery) }
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Order id is not valid" });
        }

        return res.status(500).json({ message: "Could not load the order" });
    }
};

module.exports = {
    getMyOrders,
    getMyOrderById
};