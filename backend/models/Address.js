const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    name: String,           // who receives the order
    phone: String,
    line1: String,          // house no, street, area
    city: String,
    state: String,
    pincode: String,
    type: String,           // "home" | "work" | "other"
    isDefault: Boolean
}, {
    timestamps: true
});

module.exports = mongoose.model("Address", addressSchema);