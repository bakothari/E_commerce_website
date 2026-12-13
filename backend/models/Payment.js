const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema({
    order: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Order",
        required: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    paymentGateway: {
        type: String,
        required: true
    },
    transactionId: {
        type: String,
        default: null
    },
    amount: {
        type: Number,
        required: true,
        min: 0
    },
    currency: {
        type: String,
        default: "INR"
    },
    method: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ["PENDING", "SUCCESS", "FAILED", "REFUNDED"],
        default: "PENDING"
    },
    gatewayResponse: {
        type: mongoose.Schema.Types.Mixed
    },
    paidAt: Date
}, {
    timestamps: true
});

module.exports = mongoose.model("Payment", paymentSchema);