// ================= DELIVERY CONTROLLER (for the admin / store manager) =================

const Delivery = require("../models/Delivery");
const DeliveryPartner = require("../models/DeliveryPartner");
const {
    suggestPartners,
    autoAssign,
    releasePartner,
    findStoreById
} = require("../utills/Delivery");


// ---------- ALL DELIVERIES ----------
const getAllDeliveries = async (req, res) => {
    try {

        let deliveries = await Delivery.find()
            .populate("order", "orderNumber bill paymentMethod paymentStatus")
            .populate({ path: "deliveryPartner", populate: { path: "user", select: "name mobile" } })
            .sort({ createdAt: -1 });

        return res.status(200).json({ deliveries });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Deliveries not found" });
    }
};


// ---------- THE BEST PARTNERS FOR ONE DELIVERY ----------
const getSuggestions = async (req, res) => {
    try {

        let delivery = await Delivery.findById(req.params.id);

        if (!delivery) {
            return res.status(404).json({ message: "Delivery not found" });
        }

        let store = await findStoreById(delivery.store);
        let suggestions = await suggestPartners(store, 5);

        return res.status(200).json({
            suggestions: suggestions.map(({ partner, distanceKm, reason }) => ({
                partnerId: partner._id,
                name: partner.user?.name,
                mobile: partner.user?.mobile,
                vehicleType: partner.vehicleType,
                vehicleNumber: partner.vehicleNumber,
                totalDeliveries: partner.totalDeliveries,
                distanceKm: distanceKm === null ? null : Math.round(distanceKm * 10) / 10,
                reason
            }))
        });

    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Delivery id is not valid" });
        }

        return res.status(500).json({ message: "Could not find partners" });
    }
};


// ---------- GIVE THE DELIVERY TO A PARTNER ----------
// body { partnerId }  -> that partner        no body -> the best free partner
const assignDelivery = async (req, res) => {
    try {

        let delivery = await Delivery.findById(req.params.id);

        if (!delivery) {
            return res.status(404).json({ message: "Delivery not found" });
        }

        if (!["PENDING", "ASSIGNED"].includes(delivery.deliveryStatus)) {
            return res.status(400).json({ message: "This delivery has already been picked up, so the partner cannot be changed" });
        }

        let { partnerId } = req.body;

        if (!partnerId) {
            let store = await findStoreById(delivery.store);

            // an assigned delivery keeps its partner unless one is chosen on purpose
            if (delivery.deliveryPartner) {
                return res.status(400).json({ message: "This delivery already has a partner. Choose another partner to change it." });
            }

            await autoAssign(delivery, store);

            if (!delivery.deliveryPartner) {
                return res.status(409).json({ message: "No delivery partner is free right now" });
            }

            return res.status(200).json({ message: "Delivery partner assigned", delivery });
        }

        // a partner was chosen: claim them in one step
        let claimed = await DeliveryPartner.findOneAndUpdate(
            { _id: partnerId, status: "ACTIVE", isOnline: true, isAvailable: true },
            { $set: { isAvailable: false } },
            { new: true }
        );

        if (!claimed) {
            return res.status(409).json({ message: "That partner is not available right now" });
        }

        // the partner who had it before is free again
        await releasePartner(delivery.deliveryPartner);

        delivery.deliveryPartner = claimed._id;
        delivery.deliveryStatus = "ASSIGNED";
        await delivery.save();

        return res.status(200).json({ message: "Delivery partner assigned", delivery });

    }
    catch (err) {
        console.log(err);

        if (err.name === "CastError") {
            return res.status(400).json({ message: "Delivery or partner id is not valid" });
        }

        return res.status(500).json({ message: "Could not assign the delivery" });
    }
};


module.exports = {
    getAllDeliveries,
    getSuggestions,
    assignDelivery
};