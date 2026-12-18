// ================= PAYMENT CONTROLLER (Razorpay) =================
//
//   1. createPayment   the customer chose UPI / card / net banking. We create a Razorpay
//                      payment for the order's total and give the browser what it needs
//                      to open the payment window.
//   2. verifyPayment   the window finished. We check the signature, then mark the order paid.
//   3. razorpayWebhook Razorpay tells us itself (even if the customer closed the browser
//                      right after paying). It does the same "mark paid" step.
//
// The amount ALWAYS comes from the order saved in our database, never from the browser.

const Order = require("../models/Order");
const Payment = require("../models/Payment");
const { createDeliveryForOrder } = require("../utills/Delivery");
const {
    getClient,
    toPaise,
    isValidPaymentSignature,
    isValidWebhookSignature
} = require("../utills/Razorpay");


// The customer cancelled the order while the payment window was still open and then paid.
// The money is here but there is no order to deliver, so it is paid back right away.
const refundCancelledOrder = async (order, razorpayPaymentId) => {

    if (order.refund && order.refund.status === "PROCESSED") {
        return;
    }

    try {
        const refund = await getClient().payments.refund(razorpayPaymentId, {
            amount: toPaise(order.bill.total),
            notes: {
                orderNumber: order.orderNumber,
                reason: "Paid after the order was cancelled"
            }
        });

        order.refund = {
            status: "PROCESSED",
            amount: order.bill.total,
            razorpayRefundId: refund.id,
            processedAt: new Date()
        };
    }
    catch (err) {
        const reason = err?.error?.description || err.message || "Refund failed";
        console.log("Refund of a cancelled order failed:", reason);

        order.refund = {
            status: "FAILED",
            amount: order.bill.total,
            error: reason
        };
    }

    await order.save();
};


// Marks a payment + its order as paid and creates the delivery.
// It is safe to call twice (the browser AND the webhook both call it).
const markPaid = async (payment, razorpayPaymentId, extra = {}) => {

    if (payment.status !== "SUCCESS") {
        payment.status = "SUCCESS";
        payment.transactionId = razorpayPaymentId;
        payment.paidAt = new Date();

        if (extra.method) {
            payment.method = extra.method;
        }

        payment.gatewayResponse = { ...(payment.gatewayResponse || {}), ...extra };
        payment.markModified("gatewayResponse");

        await payment.save();
    }

    let order = await Order.findById(payment.order);

    if (order && order.paymentStatus !== "paid") {
        order.paymentStatus = "paid";

        if (order.orderStatus === "placed") {
            order.orderStatus = "confirmed";
        }

        await order.save();
    }

    // a cancelled order gets no delivery, and the customer gets his money back
    if (order && order.orderStatus === "cancelled") {
        await refundCancelledOrder(order, payment.transactionId || razorpayPaymentId);
        return order;
    }

    // every paid order gets a delivery and a delivery partner
    try {
        await createDeliveryForOrder(order);
    }
    catch (err) {
        console.log("Delivery was not created:", err.message);
    }

    return order;
};


// ---------- 1. CREATE THE RAZORPAY PAYMENT ----------
const createPayment = async (req, res) => {
    try {

        let { orderId } = req.body;

        if (!orderId) {
            return res.status(400).json({ message: "Order id is required" });
        }

        // an order of the logged in customer
        let order = await Order.findOne({ _id: orderId, user: req.user.id });

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        if (order.paymentMethod === "cod") {
            return res.status(400).json({ message: "This order is Cash on Delivery. There is nothing to pay online." });
        }

        if (order.paymentStatus === "paid") {
            return res.status(400).json({ message: "This order is already paid" });
        }

        if (order.orderStatus === "cancelled") {
            return res.status(400).json({ message: "This order was cancelled" });
        }

        let keyId = process.env.RAZORPAY_KEY_ID;

        // the customer closed the window and clicked Pay again: use the same Razorpay payment
        let existing = await Payment.findOne({
            order: order._id,
            status: { $in: ["PENDING", "FAILED"] },
            gatewayOrderId: { $ne: null }
        });

        if (existing && existing.amount === order.bill.total) {
            return res.status(200).json({
                keyId,
                razorpayOrderId: existing.gatewayOrderId,
                amount: toPaise(existing.amount),
                currency: existing.currency,
                orderNumber: order.orderNumber
            });
        }

        let razorpayOrder = await getClient().orders.create({
            amount: toPaise(order.bill.total),
            currency: "INR",
            receipt: order.orderNumber,
            notes: { orderId: String(order._id) }
        });

        await Payment.create({
            order: order._id,
            user: req.user.id,
            paymentGateway: "razorpay",
            gatewayOrderId: razorpayOrder.id,
            amount: order.bill.total,
            currency: "INR",
            method: order.paymentMethod,
            status: "PENDING",
            gatewayResponse: { razorpayOrder }
        });

        return res.status(201).json({
            keyId,
            razorpayOrderId: razorpayOrder.id,
            amount: razorpayOrder.amount,
            currency: razorpayOrder.currency,
            orderNumber: order.orderNumber
        });

    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Order id is not valid" });
        }

        return res.status(500).json({ message: "Could not start the payment" });
    }
};


// ---------- 2. VERIFY (called by the browser after the payment window succeeds) ----------

const verifyPayment = async (req, res) => {
    try {
        let {
            orderId,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({
                message: "Payment details are missing"
            });
        }

        let payment = await Payment.findOne({
            order: orderId,
            user: req.user.id,
            gatewayOrderId: razorpay_order_id
        });

        if (!payment) {
            return res.status(404).json({
                message: "Payment not found"
            });
        }

        if (!isValidPaymentSignature(
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        )) {
            return res.status(400).json({
                message: "Invalid payment signature"
            });
        }

        // Fetch actual payment details from Razorpay
        let razorpay = getClient();

        let razorpayPayment = await razorpay.payments.fetch(
            razorpay_payment_id
        );

        if (
            razorpayPayment.order_id !== razorpay_order_id ||
            razorpayPayment.amount !== toPaise(payment.amount) ||
            razorpayPayment.currency !== "INR"
        ) {
            return res.status(400).json({
                message: "Payment details do not match"
            });
        }

        if (razorpayPayment.status !== "captured") {
            return res.status(200).json({
                message: "Payment is not captured yet",
                paymentStatus: razorpayPayment.status
            });
        }

        let order = await markPaid(payment, razorpay_payment_id, {
            verifiedByBrowser: true,
            method: razorpayPayment.method
        });

        // the order was cancelled while the payment window was open
        if (order && order.orderStatus === "cancelled") {
            return res.status(409).json({
                message: "This order was cancelled, so your payment is being refunded."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Payment successful",
            order
        });

    } catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Payment verification failed"
        });
    }
};


// ---------- 3. WEBHOOK (called by Razorpay, not by the browser) ----------
// server.js must give this route the RAW body (express.raw) BEFORE express.json().
const razorpayWebhook = async (req, res) => {
    try {

        if (!Buffer.isBuffer(req.body)) {
            console.log("Webhook body is not raw. Mount this route before express.json() in server.js.");
            return res.status(500).json({ message: "Webhook is not set up correctly" });
        }

        if (!isValidWebhookSignature(req.body, req.headers["x-razorpay-signature"])) {
            return res.status(400).json({ message: "Invalid signature" });
        }

        let event = JSON.parse(req.body.toString("utf8"));
        let entity = event.payload?.payment?.entity;

        // events we do not use are just acknowledged
        if (!entity || !entity.order_id) {
            return res.status(200).json({ received: true });
        }

        let payment = await Payment.findOne({ gatewayOrderId: entity.order_id });

        if (!payment) {
            return res.status(200).json({ received: true });
        }

        if (event.event === "payment.captured" || event.event === "order.paid") {

            // the money Razorpay received must be the amount we asked for
            if (entity.amount !== toPaise(payment.amount)) {
                console.log("Webhook amount does not match:", entity.amount, toPaise(payment.amount));
                return res.status(200).json({ received: true });
            }

            await markPaid(payment, entity.id, { method: entity.method, webhookEvent: event.event });
        }
        else if (event.event === "payment.failed" && payment.status !== "SUCCESS") {
            payment.status = "FAILED";
            payment.gatewayResponse = {
                ...(payment.gatewayResponse || {}),
                lastFailure: entity.error_description || entity.error_reason || "Payment failed"
            };
            payment.markModified("gatewayResponse");
            await payment.save();
        }

        return res.status(200).json({ received: true });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Webhook failed" });
    }
};


module.exports = {
    createPayment,
    verifyPayment,
    razorpayWebhook
};