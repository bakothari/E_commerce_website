const mongoose = require("mongoose");

const deliveryPartnerSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true
    },
    vehicleType: {
        type: String,
        required: true
    },
    vehicleNumber: {
        type: String,
        required: true
    },
    drivingLicenseNumber: {
        type: String,
        required: true
    },
    currentLocation: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    isOnline: {
        type: Boolean,
        default: false
    },
    isAvailable: {
        type: Boolean,
        default: true
    },
    status: {
        type: String,
        enum: ["ACTIVE", "INACTIVE", "SUSPENDED"],
        default: "ACTIVE"
    },
    totalDeliveries: {
        type: Number,
        default: 0
    },
    totalEarnings: {
        type: Number,
        default: 0
    },
    lastLocationAt: {
        type: Date,
        default: null
    },
}, {
    timestamps: true
});

module.exports = mongoose.model("DeliveryPartner", deliveryPartnerSchema);