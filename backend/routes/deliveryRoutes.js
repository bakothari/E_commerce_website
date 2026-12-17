// ================= DELIVERY ROUTES =================
// Needs two new permissions in permissions.js: "delivery.read" and "delivery.assign".

const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const authorize = require("../middleware/authorize");

const {
    getAllDeliveries,
    getSuggestions,
    assignDelivery
} = require("../controllers/deliveryController");

const { nearbyPartners, assignManually, autoAssign ,listDeliveries} = require("../controllers/deliveryAssignController");
const { partnerUsers, createPartner } = require("../controllers/deliveryAssignController");

router.get("/partner-users", auth, authorize("delivery.assign"), partnerUsers);
router.post("/partners", auth, authorize("delivery.assign"), createPartner);
router.get("/getall", auth, authorize("delivery.read"), getAllDeliveries);

router.get("/suggest/:id", auth, authorize("delivery.assign"), getSuggestions);

router.put("/assign/:id", auth, authorize("delivery.assign"), assignDelivery);
router.get("/:id/nearby-partners", auth, authorize("delivery.assign"), nearbyPartners);
router.post("/assign", auth, authorize("delivery.assign"), assignManually);
router.post("/:id/auto-assign", auth, authorize("delivery.assign"), autoAssign);
router.get("/admin/list", auth, authorize("delivery.assign"), listDeliveries);
module.exports = router;