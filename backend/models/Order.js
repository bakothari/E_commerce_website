const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    orderNumber: String,                 // "ORD-20261117-483920"

    // the products as they were when the order was placed
    items: [
        {
            product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
            name: String,
            image: String,
            price: Number,
            quantity: Number
        }
    ],

    // a copy of the address, so the order stays the same even if the address is edited later
    address: {
        name: String,
        phone: String,
        line1: String,
        city: String,
        state: String,
        pincode: String,
        type: { 
            type:String 
        }
    },

    paymentMethod: {
        type: String,
        enum: ["cod", "upi", "card", "netbanking"]
    },
    paymentStatus: {
        type: String,
        enum: ["pending", "paid", "failed"],
        default: "pending"
    },
    orderStatus: {
        type: String,
        enum: ["placed", "confirmed", "packed", "shipped", "delivered", "cancelled"],
        default: "placed"
    },

    bill: {
        subtotal: Number,
        deliveryFee: Number,
        tax: Number,
        total: Number
    },

    source: {
        type: String,
        enum: ["cart", "buynow"]
    },
    cancel: {
        reason: String,
        comment: String,
        at: Date,
        by: String
    },
    refund: {
        status: String,
        amount: Number,
        razorpayRefundId: String,
        processedAt: Date,
        error: String
    },
    returnRequest: {
        status: String,
        reason: String,
        comment: String,
        requestedAt: Date,
        resolvedAt: Date,
        adminNote: String
    },
}, {
    timestamps: true
});

module.exports = mongoose.model("Order", orderSchema);