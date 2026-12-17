const mongoose = require("mongoose");

const deliverySchema = new mongoose.Schema({
    order: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Order",
        required: true
    },
    deliveryPartner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "DeliveryPartner",
        default: null
    },
    store: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Store",
        required: true
    },
    pickupTime: Date,
    pickedUpAt: Date,
    outForDeliveryAt: Date,
    deliveredAt: Date,
    deliveryStatus: {
        type: String,
        enum: [
            "PENDING",
            "ASSIGNED",
            "PICKED_UP",
            "OUT_FOR_DELIVERY",
            "DELIVERED",
            "FAILED",
            "CANCELLED"
        ],
        default: "PENDING"
    },
    deliveryOtp: {
        type: String,
        default: null
    },
    deliveryAddress: {
        name: String,
        phone: String,
        line1: String,
        city: String,
        state: String,
        pincode: String,
        type: { type: String }      // <-- was: type: String
    },
    customerLocation: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    notes: {
        type: String,
        default: ""
    }
}, {
    timestamps: true
});

module.exports = mongoose.model("Delivery", deliverySchema);