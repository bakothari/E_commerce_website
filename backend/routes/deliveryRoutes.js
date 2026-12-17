// ================= DELIVERY ROUTES =================
// Permissions (permissions.js): "delivery.read" and "delivery.assign".

const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const authorize = require("../middleware/authorize");

// your existing controller
const {
    getAllDeliveries,
    getSuggestions,
    assignDelivery
} = require("../controllers/deliveryController");

// the new one
const {
    nearbyPartners,
    assignManually,
    autoAssign,
    listDeliveries,
    partnerUsers,
    createPartner,
    setMyStatus,
    setMyLocation,
    setPartnerStatusByAdmin
} = require("../controllers/deliveryAssignController");


// ---------- existing ----------
router.get("/getall", auth, authorize("delivery.read"), getAllDeliveries);
router.get("/suggest/:id", auth, authorize("delivery.assign"), getSuggestions);
router.put("/assign/:id", auth, authorize("delivery.assign"), assignDelivery);

// ---------- admin: deliveries ----------
router.get("/admin/list", auth, authorize("delivery.assign"), listDeliveries);
router.post("/assign", auth, authorize("delivery.assign"), assignManually);
router.get("/:id/nearby-partners", auth, authorize("delivery.assign"), nearbyPartners);
router.post("/:id/auto-assign", auth, authorize("delivery.assign"), autoAssign);

// ---------- admin: partners ----------
router.get("/partner-users", auth, authorize("delivery.assign"), partnerUsers);
router.post("/partners", auth, authorize("delivery.assign"), createPartner);
router.post("/partners/:id/status", auth, authorize("delivery.assign"), setPartnerStatusByAdmin);   // was missing

// ---------- the delivery partner himself ----------
router.post("/me/status", auth, setMyStatus);        // was missing
router.post("/me/location", auth, setMyLocation);    // was missing

module.exports = router;