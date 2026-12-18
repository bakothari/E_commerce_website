// controllers/myOrderController.js
//
// CUSTOMER
//   getMyOrders      GET  /order/my
//   getMyOrderById   GET  /order/:id
//   cancelMyOrder    POST /order/:id/cancel    body: { reason, comment }
//   requestReturn    POST /order/:id/return    body: { reason, comment }
//
// ADMIN
//   listReturns      GET  /order/admin/returns?status=REQUESTED
//   decideReturn     POST /order/admin/returns/:id/decide   body: { decision: "approve" | "reject", note }
//
// Only safe fields are sent to the customer (partner name, phone, vehicle). Never the licence.

const Order = require("../models/Order");
const Delivery = require("../models/Delivery");
const Payment = require("../models/Payment");
const { getClient, toPaise } = require("../utills/Razorpay");

// how many days after delivery a customer can still ask for a return (.env: RETURN_WINDOW_DAYS)
const RETURN_WINDOW_DAYS = Number(process.env.RETURN_WINDOW_DAYS) || 7;

// the delivery code is shown only while the order is still on its way
const SHOW_OTP = ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY"];

// an order can be cancelled only until the partner picks it up
const CANCEL_OK = ["PENDING", "ASSIGNED"];

const DAY = 24 * 60 * 60 * 1000;


// ---------- shaping what the customer sees ----------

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

// can this order be cancelled / returned right now?
const getFlags = (order, delivery) => {
    const cancelled = order.orderStatus === "cancelled";
    const hasReturn = Boolean(order.returnRequest && order.returnRequest.status);
    const dStatus = delivery ? delivery.deliveryStatus : null;

    const canCancel =
        !cancelled &&
        !hasReturn &&
        order.orderStatus !== "delivered" &&
        (!delivery || CANCEL_OK.includes(dStatus));

    let canReturn = false;
    let returnDeadline = null;

    if (!cancelled && !hasReturn && dStatus === "DELIVERED") {
        const deliveredAt = new Date(delivery.deliveredAt || delivery.updatedAt);
        returnDeadline = new Date(deliveredAt.getTime() + RETURN_WINDOW_DAYS * DAY);
        canReturn = Date.now() <= returnDeadline.getTime();
    }

    return { canCancel, canReturn, returnDeadline };
};

const shapeOrder = (order, delivery) => ({
    ...order,
    delivery: shapeDelivery(delivery),
    ...getFlags(order, delivery)
});

const loadDeliveries = (orderIds) =>
    Delivery.find({ order: { $in: orderIds } })
        .populate({
            path: "deliveryPartner",
            select: "vehicleType vehicleNumber user",
            populate: { path: "user", select: "name mobile phone" }
        })
        .lean();


// ---------- refunds ----------

// pays the money back through Razorpay (only for orders that were paid online)
const refundOnline = async (order) => {
    const amount = order.bill.total;

    const payment = await Payment.findOne({ order: order._id, status: "SUCCESS" });

    if (!payment || !payment.transactionId) {
        return { status: "FAILED", amount, error: "The payment record was not found" };
    }

    try {
        const refund = await getClient().payments.refund(payment.transactionId, {
            amount: toPaise(amount),
            notes: { orderNumber: order.orderNumber }
        });

        return {
            status: "PROCESSED",
            amount,
            razorpayRefundId: refund.id,
            processedAt: new Date()
        };
    }
    catch (err) {
        const reason = err?.error?.description || err.message || "Refund failed";
        console.log("Refund failed:", reason);
        return { status: "FAILED", amount, error: reason };
    }
};

const paidOnline = (order) =>
    order.paymentMethod !== "cod" && order.paymentStatus === "paid";


// =====================================================================
//  CUSTOMER
// =====================================================================

// ---------- all orders of the logged in customer ----------
const getMyOrders = async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .lean();

        const deliveries = await loadDeliveries(orders.map((o) => o._id));
        const byOrder = new Map(deliveries.map((d) => [String(d.order), d]));

        return res.status(200).json({
            returnWindowDays: RETURN_WINDOW_DAYS,
            orders: orders.map((o) => shapeOrder(o, byOrder.get(String(o._id))))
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

        return res.status(200).json({ order: shapeOrder(order, delivery) });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Order id is not valid" });
        }

        return res.status(500).json({ message: "Could not load the order" });
    }
};

// ---------- CANCEL ----------
const cancelMyOrder = async (req, res) => {
    try {
        const reason = String(req.body.reason || "").trim();
        const comment = String(req.body.comment || "").trim().slice(0, 300);

        if (!reason) {
            return res.status(400).json({ message: "Please choose a reason" });
        }

        const order = await Order.findOne({ _id: req.params.id, user: req.user.id });

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        if (order.orderStatus === "cancelled") {
            return res.status(400).json({ message: "This order is already cancelled" });
        }

        const delivery = await Delivery.findOne({ order: order._id });

        const { canCancel } = getFlags(order.toObject(), delivery);

        if (!canCancel) {
            return res.status(400).json({
                message: delivery && !CANCEL_OK.includes(delivery.deliveryStatus)
                    ? "This order is already on its way, so it can not be cancelled. You can return it after it is delivered."
                    : "This order can not be cancelled any more"
            });
        }

        order.orderStatus = "cancelled";
        order.cancel = { reason, comment, at: new Date(), by: "customer" };

        // the delivery stops too
        if (delivery) {
            delivery.deliveryStatus = "CANCELLED";
            await delivery.save();
        }

        // money back, only if it was paid online
        if (paidOnline(order) && !(order.refund && order.refund.status === "PROCESSED")) {
            order.refund = await refundOnline(order);
        }

        await order.save();

        return res.status(200).json({
            message: "Your order is cancelled",
            order
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Order id is not valid" });
        }

        return res.status(500).json({ message: "Could not cancel the order" });
    }
};

// ---------- RETURN REQUEST ----------
const requestReturn = async (req, res) => {
    try {
        const reason = String(req.body.reason || "").trim();
        const comment = String(req.body.comment || "").trim().slice(0, 300);

        if (!reason) {
            return res.status(400).json({ message: "Please choose a reason" });
        }

        const order = await Order.findOne({ _id: req.params.id, user: req.user.id });

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        if (order.returnRequest && order.returnRequest.status) {
            return res.status(400).json({ message: "A return was already requested for this order" });
        }

        const delivery = await Delivery.findOne({ order: order._id });

        if (!delivery || delivery.deliveryStatus !== "DELIVERED") {
            return res.status(400).json({ message: "You can return an order only after it is delivered" });
        }

        const { canReturn } = getFlags(order.toObject(), delivery);

        if (!canReturn) {
            return res.status(400).json({
                message: `The ${RETURN_WINDOW_DAYS} day return period for this order is over`
            });
        }

        order.returnRequest = {
            status: "REQUESTED",
            reason,
            comment,
            requestedAt: new Date()
        };

        await order.save();

        return res.status(200).json({
            message: "Your return request is sent. We will update you soon.",
            order
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Order id is not valid" });
        }

        return res.status(500).json({ message: "Could not send the return request" });
    }
};


// =====================================================================
//  ADMIN: returns
// =====================================================================

// ---------- GET /order/admin/returns?status=REQUESTED ----------
const listReturns = async (req, res) => {
    try {
        const filter = req.query.status
            ? { "returnRequest.status": req.query.status }
            : { "returnRequest.status": { $exists: true } };

        const orders = await Order.find(filter)
            .sort({ "returnRequest.requestedAt": -1 })
            .limit(100)
            .populate("user", "name email mobile phone")
            .lean();

        return res.status(200).json({ orders });
    }
    catch (err) {
        console.log(err);
        return res.status(500).json({ message: "Could not load return requests" });
    }
};

// ---------- POST /order/admin/returns/:id/decide ----------
// body: { decision: "approve" | "reject", note }
const decideReturn = async (req, res) => {
    try {
        const { decision } = req.body;
        const note = String(req.body.note || "").trim().slice(0, 300);

        if (!["approve", "reject"].includes(decision)) {
            return res.status(400).json({ message: "Decision must be approve or reject" });
        }

        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        if (!order.returnRequest || order.returnRequest.status !== "REQUESTED") {
            return res.status(400).json({ message: "There is no open return request for this order" });
        }

        if (decision === "reject") {
            if (!note) {
                return res.status(400).json({ message: "Please write why the return is rejected" });
            }

            order.returnRequest.status = "REJECTED";
            order.returnRequest.resolvedAt = new Date();
            order.returnRequest.adminNote = note;
            await order.save();

            return res.status(200).json({ message: "Return rejected", order });
        }

        // approve
        order.returnRequest.status = "APPROVED";
        order.returnRequest.resolvedAt = new Date();
        order.returnRequest.adminNote = note;

        if (paidOnline(order)) {
            // paid online: pay it back through Razorpay
            if (!(order.refund && order.refund.status === "PROCESSED")) {
                order.refund = await refundOnline(order);
            }
        }
        else {
            // cash on delivery: the money was given in cash, so it is returned by hand
            order.refund = { status: "MANUAL_REQUIRED", amount: order.bill.total };
        }

        await order.save();

        return res.status(200).json({
            message: order.refund.status === "PROCESSED"
                ? "Return approved and the refund is started"
                : order.refund.status === "FAILED"
                    ? "Return approved, but the refund could not be started: " + order.refund.error
                    : "Return approved. Give the refund to the customer by hand.",
            order
        });
    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Order id is not valid" });
        }

        return res.status(500).json({ message: "Could not save the decision" });
    }
};


module.exports = {
    getMyOrders,
    getMyOrderById,
    cancelMyOrder,
    requestReturn,
    listReturns,
    decideReturn
};